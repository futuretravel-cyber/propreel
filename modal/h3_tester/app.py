"""CPU-only Modal relay for the MiniMax H3 prompt lab.

The relay holds the MiniMax API key server-side and enforces the test settings:
5-second, 768P, image-to-video with a first-frame photo. It does not host the
MiniMax H3 weights, so there is no GPU cold start and no model-weight storage.
"""

from __future__ import annotations

import hmac
import os
import re
from typing import Any, Literal

import httpx
import modal
from fastapi import FastAPI, Header, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

APP_NAME = "minimax-h3-prompt-lab"
SECRET_NAME = "minimax-h3-api"
MINIMAX_BASE_URL = "https://api.minimax.io"

FIXED_DURATION_SECONDS = 5
FIXED_RESOLUTION = "768P"
MAX_PROMPT_CHARS = 7000
MAX_IMAGE_DATA_URL_CHARS = 16 * 1024 * 1024

MODEL_PRICING_PER_SECOND = {
    "MiniMax-H3": 0.08,
    "MiniMax-H3-Lite": 0.04,
}
TEST_MODEL = Literal["MiniMax-H3", "MiniMax-H3-Lite"]
IMAGE_DATA_URL_RE = re.compile(
    r"^data:image/(?:jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=\r\n]+$",
    re.IGNORECASE,
)
TASK_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,96}$")
PLACEHOLDER_KEYS = {
    "",
    "replace_me",
    "replace_with_minimax_api_key",
    "your_minimax_api_key",
    "changeme",
}

app = modal.App(APP_NAME)

relay_image = modal.Image.debian_slim(python_version="3.12").uv_pip_install(
    "fastapi[standard]",
    "httpx",
)

web_app = FastAPI(
    title="MiniMax H3 Prompt Lab Relay",
    version="1.0.0",
    docs_url=None,
    redoc_url=None,
)
web_app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


class GenerateRequest(BaseModel):
    prompt: str = Field(min_length=1, max_length=MAX_PROMPT_CHARS)
    image_data_url: str = Field(min_length=32, max_length=MAX_IMAGE_DATA_URL_CHARS)
    model: TEST_MODEL = "MiniMax-H3"
    generate_audio: bool = True


def _expected_access_key() -> str:
    return os.environ.get("H3_ACCESS_KEY", "").strip()


def _minimax_api_key() -> str:
    key = os.environ.get("MINIMAX_API_KEY", "").strip()
    if key.lower() in PLACEHOLDER_KEYS or not key.isascii() or " " in key:
        raise HTTPException(
            status_code=503,
            detail=(
                "MiniMax API key is not configured on the relay. "
                "Add MINIMAX_API_KEY to the minimax-h3-api Modal secret."
            ),
        )
    return key


def _api_key_configured() -> bool:
    try:
        _minimax_api_key()
    except HTTPException:
        return False
    return True


def _require_access_key(
    x_h3_key: str | None = None,
    key: str | None = None,
) -> None:
    expected = _expected_access_key()
    if not expected:
        raise HTTPException(
            status_code=503,
            detail="H3_ACCESS_KEY is not configured on the relay.",
        )
    supplied = (x_h3_key or key or "").strip()
    if not supplied or not hmac.compare_digest(supplied, expected):
        raise HTTPException(status_code=401, detail="Invalid or missing access key.")


def _validate_task_id(task_id: str) -> str:
    if not TASK_ID_RE.fullmatch(task_id):
        raise HTTPException(status_code=400, detail="Invalid task id.")
    return task_id


def _upstream_error(response: httpx.Response) -> str:
    try:
        body = response.json()
    except ValueError:
        body = None
    if isinstance(body, dict):
        error = body.get("error")
        if isinstance(error, dict):
            message = str(error.get("message") or "").strip()
            code = str(error.get("code") or "").strip()
            if message:
                suffix = f" (code {code})" if code else ""
                return f"MiniMax: {message}{suffix}"
        detail = body.get("base_resp")
        if isinstance(detail, dict) and detail.get("status_msg"):
            return f"MiniMax: {detail['status_msg']}"
    return f"MiniMax API error (HTTP {response.status_code})."


def _raise_for_upstream(response: httpx.Response) -> None:
    if response.status_code < 400:
        return
    message = _upstream_error(response)
    if response.status_code == 401:
        raise HTTPException(
            status_code=401,
            detail="MiniMax rejected the API key. Check MINIMAX_API_KEY in the minimax-h3-api Modal secret. " + message,
        )
    if response.status_code in (400, 402, 422, 429):
        raise HTTPException(status_code=response.status_code, detail=message)
    if response.status_code == 529:
        raise HTTPException(status_code=503, detail=message)
    raise HTTPException(status_code=502, detail=message)


async def _minimax_json(
    method: str,
    path: str,
    *,
    payload: dict[str, Any] | None = None,
) -> dict[str, Any]:
    headers = {
        "Authorization": f"Bearer {_minimax_api_key()}",
        "Content-Type": "application/json",
    }
    timeout = httpx.Timeout(connect=10.0, read=90.0, write=60.0, pool=10.0)
    try:
        async with httpx.AsyncClient(
            base_url=MINIMAX_BASE_URL,
            timeout=timeout,
            follow_redirects=True,
        ) as client:
            response = await client.request(method, path, headers=headers, json=payload)
    except httpx.TimeoutException as exc:
        raise HTTPException(
            status_code=504,
            detail="The MiniMax API timed out. Try again.",
        ) from exc
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Could not reach the MiniMax API ({type(exc).__name__}).",
        ) from exc

    _raise_for_upstream(response)
    try:
        data = response.json()
    except ValueError as exc:
        raise HTTPException(
            status_code=502,
            detail="The MiniMax API returned a non-JSON response.",
        ) from exc
    if not isinstance(data, dict):
        raise HTTPException(
            status_code=502,
            detail="The MiniMax API returned an unexpected response.",
        )
    return data


def _task_from_response(data: dict[str, Any]) -> dict[str, Any]:
    task = data.get("task")
    if isinstance(task, dict):
        return task
    if "status" in data:
        return data
    raise HTTPException(
        status_code=502,
        detail="The MiniMax API returned a task without a status.",
    )


def _public_task(task: dict[str, Any]) -> dict[str, Any]:
    usage = task.get("usage") if isinstance(task.get("usage"), dict) else {}
    error = task.get("error") if isinstance(task.get("error"), dict) else None
    content = task.get("content") if isinstance(task.get("content"), dict) else {}
    return {
        "task_id": str(task.get("id") or ""),
        "status": str(task.get("status") or "").lower(),
        "model": task.get("model"),
        "resolution": task.get("resolution"),
        "duration": task.get("duration"),
        "ratio": task.get("ratio"),
        "error": (
            {
                "code": error.get("code"),
                "message": error.get("message"),
            }
            if error
            else None
        ),
        "has_video": bool(str(content.get("url") or "").strip()),
        "usage": {
            "output_seconds": usage.get("output_seconds"),
            "total_seconds": usage.get("total_seconds"),
            "input_image_count": usage.get("input_image_count"),
        },
    }


def _estimated_cost_usd(model: str) -> float:
    return round(MODEL_PRICING_PER_SECOND[model] * FIXED_DURATION_SECONDS, 2)


@web_app.get("/health")
async def health() -> dict[str, Any]:
    return {
        "ok": True,
        "service": APP_NAME,
        "api_key_configured": _api_key_configured(),
        "models": list(MODEL_PRICING_PER_SECOND),
        "default_model": "MiniMax-H3",
        "duration_seconds": FIXED_DURATION_SECONDS,
        "resolution": FIXED_RESOLUTION,
        "pricing_usd_per_second": MODEL_PRICING_PER_SECOND,
        "note": "CPU-only relay. Video generation runs on the official MiniMax H3 API.",
    }


@web_app.post("/v1/warm")
async def warm(x_h3_key: str | None = Header(default=None)) -> dict[str, Any]:
    """Wake the tiny CPU relay and verify the browser's access key."""
    _require_access_key(x_h3_key=x_h3_key)
    return {
        "ok": True,
        "api_key_configured": _api_key_configured(),
        "gpu_cold_start": False,
    }


@web_app.post("/v1/generate")
async def generate(
    body: GenerateRequest,
    x_h3_key: str | None = Header(default=None),
) -> dict[str, Any]:
    _require_access_key(x_h3_key=x_h3_key)

    prompt = body.prompt.strip()
    if not prompt:
        raise HTTPException(status_code=422, detail="Enter a prompt.")
    if len(prompt) > MAX_PROMPT_CHARS:
        raise HTTPException(
            status_code=422,
            detail=f"Prompt is longer than {MAX_PROMPT_CHARS} characters.",
        )

    image_data_url = body.image_data_url.strip()
    if not IMAGE_DATA_URL_RE.fullmatch(image_data_url):
        raise HTTPException(
            status_code=422,
            detail="Upload a JPG, PNG or WEBP photo.",
        )

    payload = {
        "model": body.model,
        "content": [
            {"type": "text", "text": prompt},
            {
                "type": "image_url",
                "image_url": {"url": image_data_url},
                "role": "first_frame",
            },
        ],
        "duration": FIXED_DURATION_SECONDS,
        "resolution": FIXED_RESOLUTION,
        "ratio": "adaptive",
        "generate_audio": bool(body.generate_audio),
    }

    try:
        data = await _minimax_json("POST", "/v2/video_generation", payload=payload)
    except HTTPException as exc:
        print(f"[generate] model={body.model} failed: {exc.detail}", flush=True)
        raise

    task_id = str(data.get("task_id") or "").strip()
    if not task_id:
        raise HTTPException(
            status_code=502,
            detail="The MiniMax API did not return a task id.",
        )

    print(f"[generate] model={body.model} task_id={task_id} accepted", flush=True)
    return {
        "task_id": task_id,
        "model": body.model,
        "duration_seconds": FIXED_DURATION_SECONDS,
        "resolution": FIXED_RESOLUTION,
        "estimated_cost_usd": _estimated_cost_usd(body.model),
    }


@web_app.get("/v1/tasks/{task_id}")
async def task_status(
    task_id: str,
    x_h3_key: str | None = Header(default=None),
) -> dict[str, Any]:
    _require_access_key(x_h3_key=x_h3_key)
    _validate_task_id(task_id)
    data = await _minimax_json("GET", f"/v2/query/video_generation/{task_id}")
    task = _task_from_response(data)
    public = _public_task(task)
    if not public["task_id"]:
        public["task_id"] = task_id
    public["video_path"] = (
        f"/v1/tasks/{task_id}/video" if public["status"] == "succeeded" else None
    )
    return public


@web_app.get("/v1/tasks/{task_id}/video")
async def task_video(
    task_id: str,
    request: Request,
    key: str | None = Query(default=None),
    x_h3_key: str | None = Header(default=None),
) -> StreamingResponse:
    """Proxy the finished MP4 so the browser can play, seek and download it."""
    _require_access_key(x_h3_key=x_h3_key, key=key)
    _validate_task_id(task_id)

    data = await _minimax_json("GET", f"/v2/query/video_generation/{task_id}")
    task = _task_from_response(data)
    status = str(task.get("status") or "").lower()
    if status != "succeeded":
        raise HTTPException(
            status_code=409,
            detail=f"The video is not ready yet (status: {status or 'unknown'}).",
        )
    content = task.get("content") if isinstance(task.get("content"), dict) else {}
    video_url = str(content.get("url") or "").strip()
    if not video_url.lower().startswith("https://"):
        raise HTTPException(
            status_code=502,
            detail="The MiniMax API did not return a video URL.",
        )

    forwarded_headers: dict[str, str] = {}
    range_header = request.headers.get("range")
    if range_header:
        forwarded_headers["Range"] = range_header

    timeout = httpx.Timeout(connect=10.0, read=300.0, write=60.0, pool=10.0)
    client = httpx.AsyncClient(timeout=timeout)
    try:
        upstream_request = client.build_request(
            "GET",
            video_url,
            headers=forwarded_headers,
        )
        upstream = await client.send(
            upstream_request,
            stream=True,
            follow_redirects=True,
        )
    except httpx.HTTPError as exc:
        await client.aclose()
        raise HTTPException(
            status_code=502,
            detail="Could not download the finished video from MiniMax.",
        ) from exc

    if upstream.status_code not in (200, 206):
        status_code = upstream.status_code
        await upstream.aclose()
        await client.aclose()
        raise HTTPException(
            status_code=502,
            detail=f"MiniMax video download failed (HTTP {status_code}).",
        )

    response_headers = {
        "Cache-Control": "no-store",
        "Content-Disposition": f'inline; filename="minimax-h3-{task_id}.mp4"',
    }
    for name in ("content-length", "content-range", "accept-ranges"):
        value = upstream.headers.get(name)
        if value:
            response_headers[name] = value
    response_headers.setdefault("Accept-Ranges", "bytes")

    async def stream_body():
        try:
            async for chunk in upstream.aiter_bytes(256 * 1024):
                yield chunk
        finally:
            await upstream.aclose()
            await client.aclose()

    return StreamingResponse(
        stream_body(),
        status_code=upstream.status_code,
        media_type="video/mp4",
        headers=response_headers,
    )


@app.function(
    image=relay_image,
    secrets=[modal.Secret.from_name(SECRET_NAME)],
    region=["ap-south"],
    routing_region="ap-south",
    cpu=0.5,
    memory=512,
    timeout=900,
    min_containers=0,
    max_containers=3,
    scaledown_window=120,
)
@modal.asgi_app()
def web():
    return web_app
