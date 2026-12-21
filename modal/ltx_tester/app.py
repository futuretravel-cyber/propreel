"""LTX-2.5 image-to-video lab on Modal (CPU web relay + L40S GPU worker).

The web endpoint is CPU-only: it checks the access key, stores the prompt and
photo on a Modal Volume, spawns an L40S worker job, polls job status, and
streams the finished MP4. The L40S worker runs Lightricks' native LTX-2.5
DistilledPipeline (fp8-cast + CPU offload), writes the clip to the Volume, and
scales to zero after a short idle window so it uses little of the monthly
Modal credit.

Fixed output: 121 frames at 24 fps (5.04 seconds) with synchronized audio.
"""

from __future__ import annotations

import base64
import hmac
import json
import math
import os
import re
import secrets
import time
import traceback
from pathlib import Path
from typing import Any, Literal

import modal
from fastapi import FastAPI, Header, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

APP_NAME = "ltx25-prompt-lab"
SECRET_NAME = "ltx-tester-api"
MODEL_REPO = "Lightricks/LTX-2.5"
LTX_COMMIT = "c3a7efb18256cba2d76cc32f5b47811d7c9ad642"
GPU_TYPE = "L40S"

FIXED_DURATION_SECONDS = 5.0
FPS = 24
NUM_FRAMES = 121

MAX_PROMPT_CHARS = 4000
MAX_IMAGE_BYTES = 16 * 1024 * 1024
MAX_IMAGE_DATA_URL_CHARS = 24 * 1024 * 1024

MODEL_DIR = "/models"
JOBS_DIR = "/jobs"
MODEL_MARKER = "model-status.json"

# Relative path in Lightricks/LTX-2.5 -> exact file size in bytes.
MODEL_SIZES = {
    "diffusion_models/ltx-2.5-22b-distilled-transformer-bf16.safetensors": 42018190584,
    "text_encoders/gemma4-12b-with-proj-ltx-2.5-bf16.safetensors": 26263858182,
    "vae/ltx-2.5-video-vae-conv-bf16.safetensors": 1452269922,
    "vae/ltx-2.5-audio-vae-bf16.safetensors": 364866540,
    "latent_upscale_models/ltx-2.5-latent-spatial-upscaler-x2-bf16-1.0.safetensors": 995778752,
}
MODEL_TOTAL_GB = round(sum(MODEL_SIZES.values()) / 1e9, 1)

REL_TRANSFORMER = "diffusion_models/ltx-2.5-22b-distilled-transformer-bf16.safetensors"
REL_TEXT_ENCODER = "text_encoders/gemma4-12b-with-proj-ltx-2.5-bf16.safetensors"
REL_VIDEO_VAE = "vae/ltx-2.5-video-vae-conv-bf16.safetensors"
REL_AUDIO_VAE = "vae/ltx-2.5-audio-vae-bf16.safetensors"
REL_UPSAMPLER = "latent_upscale_models/ltx-2.5-latent-spatial-upscaler-x2-bf16-1.0.safetensors"

# Worker resources. OffloadMode.CPU streams weights from host RAM; the 22B
# transformer plus the 12B Gemma encoder need plenty of host RAM.
WORKER_CPU = 8
WORKER_MEMORY_GIB = 96
WORKER_TIMEOUT_SECONDS = 1800
WORKER_SCALEDOWN_SECONDS = 30

# Modal list prices used only for an approximate per-clip cost estimate.
L40S_USD_PER_SECOND = 0.000553
CPU_USD_PER_CORE_SECOND = 0.0000131
MEMORY_USD_PER_GIB_SECOND = 0.00000222

SHAPES = ("auto", "landscape", "portrait", "square")
ShapeName = Literal["auto", "landscape", "portrait", "square"]
EXPLICIT_SIZES: dict[str, tuple[int, int]] = {
    "landscape": (1280, 704),
    "portrait": (704, 1280),
    "square": (768, 768),
}
# Used by Auto: pick the supported shape closest to the photo's aspect ratio.
AUTO_SIZES: tuple[tuple[int, int], ...] = (
    (1280, 704),   # 16:9
    (1024, 768),   # 4:3
    (768, 768),    # 1:1
    (768, 1024),   # 3:4
    (704, 1280),   # 9:16
)

IMAGE_DATA_URL_RE = re.compile(
    r"^data:image/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\r\n]+)$",
    re.IGNORECASE,
)
JOB_ID_RE = re.compile(r"^[a-f0-9]{16}$")
IMAGE_FILE_RE = re.compile(r"^first_frame\.(?:jpg|png|webp)$")
PLACEHOLDER_VALUES = {
    "",
    "replace_me",
    "replace_with_hf_token",
    "your_hf_token",
    "hf_xxx",
    "changeme",
    "placeholder",
}

app = modal.App(APP_NAME)

model_volume = modal.Volume.from_name("ltx25-models", create_if_missing=True)
jobs_volume = modal.Volume.from_name("ltx25-jobs", create_if_missing=True)

SECRET = modal.Secret.from_name(SECRET_NAME)

relay_image = modal.Image.debian_slim(python_version="3.12").uv_pip_install(
    "fastapi[standard]",
    "pydantic",
)

# PyPI torch 2.9.1 wheels use CUDA 12.8 (cu12), which works on L40S hosts and
# avoids a CUDA 13.2 driver requirement. The conv video VAE needs no natten
# build. All other LTX dependencies come from the pinned Lightricks/LTX-2
# commit.
worker_image = (
    modal.Image.debian_slim(python_version="3.12")
    .apt_install("git", "ffmpeg", "libgl1", "libglib2.0-0", "libgomp1")
    .pip_install(
        "torch==2.9.1",
        "torchaudio==2.9.1",
        "torchvision==0.24.1",
        f"git+https://github.com/Lightricks/LTX-2.git@{LTX_COMMIT}#subdirectory=packages/ltx-core",
        f"git+https://github.com/Lightricks/LTX-2.git@{LTX_COMMIT}#subdirectory=packages/ltx-pipelines",
        "huggingface_hub[hf_xet]",
        "Pillow",
        # Modal's build-time package mirror can lag behind public PyPI;
        # pip can resolve torch 2.9.1 from public PyPI.
        extra_index_url="https://pypi.org/simple",
    )
    # The module imports FastAPI at top level, so every function image needs it.
    .pip_install("fastapi[standard]", "pydantic")
    .env(
        {
            "HF_HUB_DISABLE_TELEMETRY": "1",
            "PYTORCH_ALLOC_CONF": "expandable_segments:True",
        }
    )
)

web_app = FastAPI(
    title="LTX-2.5 Image-to-Video Lab",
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
    shape: ShapeName = "auto"


# ---------------------------------------------------------------------------
# Small helpers (standard library only; shared by web and worker)
# ---------------------------------------------------------------------------


def _read_json(path: str | Path) -> dict[str, Any] | None:
    try:
        with open(path, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        return data if isinstance(data, dict) else None
    except (OSError, ValueError):
        return None


def _write_json_atomic(path: Path, data: dict[str, Any]) -> None:
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8")
    os.replace(tmp, path)


def _redact(text: str, *secret_values: str | None) -> str:
    cleaned = text
    for value in secret_values:
        if value and len(value) >= 6:
            cleaned = cleaned.replace(value, "***")
    return cleaned


def _placeholder_check(value: str) -> bool:
    return value.strip().lower() in PLACEHOLDER_VALUES


def _hf_token_from_env() -> str:
    token = os.environ.get("HF_TOKEN", "").strip()
    if _placeholder_check(token) or not token.isascii() or " " in token:
        raise RuntimeError(
            "HF_TOKEN is not configured. Accept the Lightricks/LTX-2.5 license on Hugging Face, "
            f"add a Read token as HF_TOKEN to the {SECRET_NAME} Modal secret, then try again."
        )
    return token


def _hf_token_configured() -> bool:
    try:
        _hf_token_from_env()
    except RuntimeError:
        return False
    return True


def _expected_access_key() -> str:
    return os.environ.get("LTX_ACCESS_KEY", "").strip()


def _require_access_key(
    x_ltx_key: str | None = None,
    key: str | None = None,
) -> None:
    expected = _expected_access_key()
    if not expected:
        raise HTTPException(
            status_code=503,
            detail="LTX_ACCESS_KEY is not configured on the relay.",
        )
    supplied = (x_ltx_key or key or "").strip()
    if not supplied or not hmac.compare_digest(supplied, expected):
        raise HTTPException(status_code=401, detail="Invalid or missing access key.")


def _validate_job_id(job_id: str) -> str:
    if not JOB_ID_RE.fullmatch(job_id):
        raise HTTPException(status_code=400, detail="Invalid job id.")
    return job_id


def _missing_model_files() -> list[str]:
    missing: list[str] = []
    for rel, expected in MODEL_SIZES.items():
        path = Path(MODEL_DIR) / rel
        try:
            if path.is_file() and path.stat().st_size == expected:
                continue
        except OSError:
            pass
        missing.append(rel)
    return missing


def _estimate_cost(seconds: float) -> float:
    rate = (
        L40S_USD_PER_SECOND
        + WORKER_CPU * CPU_USD_PER_CORE_SECOND
        + WORKER_MEMORY_GIB * MEMORY_USD_PER_GIB_SECOND
    )
    return round(max(0.0, seconds) * rate, 4)


def _pick_size(shape: str, image_width: int, image_height: int) -> tuple[int, int]:
    if shape in EXPLICIT_SIZES:
        return EXPLICIT_SIZES[shape]
    aspect = image_width / image_height
    return min(AUTO_SIZES, key=lambda size: abs(math.log(aspect / (size[0] / size[1]))))


def _reload_jobs() -> None:
    try:
        jobs_volume.reload()
    except Exception:
        pass


def _weights_ready() -> bool:
    _reload_jobs()
    marker = _read_json(Path(JOBS_DIR) / MODEL_MARKER)
    return bool(marker and marker.get("ready"))


def _weights_present_locally() -> bool:
    _reload_jobs()
    return not _missing_model_files()


def _update_job_status(job_id: str, status: str, **fields: Any) -> dict[str, Any]:
    path = Path(JOBS_DIR) / job_id / "status.json"
    data = _read_json(path) or {"job_id": job_id}
    data.update(fields)
    data["job_id"] = job_id
    data["status"] = status
    data["updated_at"] = time.time()
    _write_json_atomic(path, data)
    jobs_volume.commit()
    return data


def _mark_weights_ready() -> None:
    _reload_jobs()
    marker_path = Path(JOBS_DIR) / MODEL_MARKER
    existing = _read_json(marker_path)
    if existing and existing.get("ready"):
        return
    marker_path.parent.mkdir(parents=True, exist_ok=True)
    _write_json_atomic(
        marker_path,
        {
            "ready": True,
            "model": MODEL_REPO,
            "total_bytes": sum(MODEL_SIZES.values()),
            "checked_at": time.time(),
        },
    )
    jobs_volume.commit()


def _public_job(job: dict[str, Any]) -> dict[str, Any]:
    job_id = str(job.get("job_id") or "")
    status = str(job.get("status") or "unknown")
    return {
        "job_id": job_id,
        "status": status,
        "model": "LTX-2.5",
        "gpu": GPU_TYPE,
        "duration_seconds": FIXED_DURATION_SECONDS,
        "fps": FPS,
        "num_frames": NUM_FRAMES,
        "has_audio": True,
        "shape": job.get("shape") or "auto",
        "width": job.get("width"),
        "height": job.get("height"),
        "seed": job.get("seed"),
        "render_seconds": job.get("render_seconds"),
        "total_seconds": job.get("total_seconds"),
        "estimated_cost_usd": job.get("estimated_cost_usd"),
        "message": job.get("message"),
        "error": job.get("error"),
        "created_at": job.get("created_at"),
        "updated_at": job.get("updated_at"),
        "video_path": f"/v1/jobs/{job_id}/video" if status == "done" else None,
    }


def _range_bounds(range_header: str | None, size: int) -> tuple[int, int, bool]:
    """Return (start, end, is_partial) for a single byte range request."""
    if not range_header or size <= 0:
        return 0, max(0, size - 1), False
    value = range_header.strip()
    if not value.lower().startswith("bytes="):
        return 0, size - 1, False
    spec = value[6:].split(",", 1)[0].strip()
    if "-" not in spec:
        return 0, size - 1, False
    first, last = spec.split("-", 1)
    try:
        if first == "":
            suffix = int(last)
            if suffix <= 0:
                return 0, size - 1, False
            start = max(0, size - suffix)
            end = size - 1
        else:
            start = int(first)
            end = int(last) if last else size - 1
    except ValueError:
        return 0, size - 1, False
    if start < 0 or start >= size or end < start:
        return 0, size - 1, False
    return start, min(end, size - 1), True


def _iter_file_range(path: Path, start: int, end: int):
    remaining = end - start + 1
    with open(path, "rb") as fh:
        fh.seek(start)
        while remaining > 0:
            chunk = fh.read(min(256 * 1024, remaining))
            if not chunk:
                break
            remaining -= len(chunk)
            yield chunk


# ---------------------------------------------------------------------------
# CPU-only web relay
# ---------------------------------------------------------------------------


@web_app.get("/health")
def health() -> dict[str, Any]:
    return {
        "ok": True,
        "service": APP_NAME,
        "model": "LTX-2.5",
        "model_repo": MODEL_REPO,
        "gpu": GPU_TYPE,
        "hf_token_configured": _hf_token_configured(),
        "weights_ready": _weights_ready(),
        "weights_total_gb": MODEL_TOTAL_GB,
        "duration_seconds": FIXED_DURATION_SECONDS,
        "fps": FPS,
        "num_frames": NUM_FRAMES,
        "has_audio": True,
        "shapes": list(SHAPES),
        "shape_sizes": {
            "landscape": "1280x704",
            "portrait": "704x1280",
            "square": "768x768",
            "auto": "closest of 1280x704, 1024x768, 768x768, 768x1024, 704x1280",
        },
        "max_prompt_chars": MAX_PROMPT_CHARS,
        "worker": {
            "cpu": WORKER_CPU,
            "memory_gib": WORKER_MEMORY_GIB,
            "timeout_seconds": WORKER_TIMEOUT_SECONDS,
            "scaledown_window_seconds": WORKER_SCALEDOWN_SECONDS,
        },
        "note": "CPU-only relay. Video generation runs on a Modal L40S GPU worker.",
    }


@web_app.post("/v1/warm")
def warm(x_ltx_key: str | None = Header(default=None)) -> dict[str, Any]:
    """Wake the tiny CPU relay and verify the browser's access key."""
    _require_access_key(x_ltx_key=x_ltx_key)
    return {
        "ok": True,
        "hf_token_configured": _hf_token_configured(),
        "weights_ready": _weights_ready(),
        "gpu_cold_start": True,
    }


@web_app.post("/v1/generate")
def generate(
    body: GenerateRequest,
    x_ltx_key: str | None = Header(default=None),
) -> dict[str, Any]:
    _require_access_key(x_ltx_key=x_ltx_key)

    if not _hf_token_configured():
        raise HTTPException(
            status_code=503,
            detail=(
                "HF_TOKEN is not configured on the relay. Accept the LTX-2.5 license on Hugging Face, "
                f"add a Read token to the {SECRET_NAME} Modal secret, then click Recheck."
            ),
        )

    prompt = body.prompt.strip()
    if not prompt:
        raise HTTPException(status_code=422, detail="Enter a prompt.")
    if len(prompt) > MAX_PROMPT_CHARS:
        raise HTTPException(
            status_code=422,
            detail=f"Prompt is longer than {MAX_PROMPT_CHARS} characters.",
        )

    image_data_url = body.image_data_url.strip()
    match = IMAGE_DATA_URL_RE.fullmatch(image_data_url)
    if not match:
        raise HTTPException(status_code=422, detail="Upload a JPG, PNG or WEBP photo.")
    mime = match.group(1).lower()
    ext = "jpg" if mime in ("jpeg", "jpg") else mime
    try:
        image_bytes = base64.b64decode(match.group(2), validate=True)
    except Exception as exc:
        raise HTTPException(status_code=422, detail="The uploaded photo data is not valid.") from exc
    if not image_bytes:
        raise HTTPException(status_code=422, detail="The uploaded photo is empty.")
    if len(image_bytes) > MAX_IMAGE_BYTES:
        raise HTTPException(
            status_code=422,
            detail="The prepared photo is too large. Use a smaller image.",
        )

    job_id = secrets.token_hex(8)
    job_dir = Path(JOBS_DIR) / job_id
    image_file = f"first_frame.{ext}"
    created_at = time.time()

    _reload_jobs()
    job_dir.mkdir(parents=True, exist_ok=True)
    (job_dir / image_file).write_bytes(image_bytes)
    _write_json_atomic(
        job_dir / "input.json",
        {
            "job_id": job_id,
            "prompt": prompt,
            "shape": body.shape,
            "image_file": image_file,
            "created_at": created_at,
        },
    )
    _write_json_atomic(
        job_dir / "status.json",
        {
            "job_id": job_id,
            "status": "queued",
            "message": "Queued for the L40S worker…",
            "shape": body.shape,
            "created_at": created_at,
            "updated_at": created_at,
        },
    )
    jobs_volume.commit()

    try:
        LTXWorker().generate.spawn(job_id)
    except Exception as exc:
        print(f"[generate] spawn failed for {job_id}: {type(exc).__name__}", flush=True)
        _update_job_status(
            job_id,
            "error",
            message="Could not start the L40S worker.",
            error="Could not start the L40S worker. Try again in a moment or check the Modal logs.",
        )
        raise HTTPException(
            status_code=503,
            detail="Could not start the L40S worker. Try again in a moment.",
        ) from exc

    print(f"[generate] job={job_id} shape={body.shape} accepted", flush=True)
    return {
        "job_id": job_id,
        "status": "queued",
        "model": "LTX-2.5",
        "gpu": GPU_TYPE,
        "shape": body.shape,
        "duration_seconds": FIXED_DURATION_SECONDS,
        "fps": FPS,
        "num_frames": NUM_FRAMES,
        "has_audio": True,
        "poll_url": f"/v1/jobs/{job_id}",
    }


@web_app.get("/v1/jobs/{job_id}")
def job_status(
    job_id: str,
    x_ltx_key: str | None = Header(default=None),
) -> dict[str, Any]:
    _require_access_key(x_ltx_key=x_ltx_key)
    _validate_job_id(job_id)
    _reload_jobs()
    job = _read_json(Path(JOBS_DIR) / job_id / "status.json")
    if job is None:
        raise HTTPException(status_code=404, detail="Job not found.")
    return _public_job(job)


@web_app.get("/v1/jobs/{job_id}/video")
def job_video(
    job_id: str,
    request: Request,
    key: str | None = Query(default=None),
    x_ltx_key: str | None = Header(default=None),
) -> StreamingResponse:
    """Stream the finished MP4 with byte-range support for the browser player."""
    _require_access_key(x_ltx_key=x_ltx_key, key=key)
    _validate_job_id(job_id)
    _reload_jobs()

    job = _read_json(Path(JOBS_DIR) / job_id / "status.json")
    if job is None:
        raise HTTPException(status_code=404, detail="Job not found.")
    status = str(job.get("status") or "unknown")
    if status != "done":
        raise HTTPException(
            status_code=409,
            detail=f"The video is not ready yet (status: {status}).",
        )
    video_path = Path(JOBS_DIR) / job_id / "output.mp4"
    if not video_path.is_file():
        raise HTTPException(status_code=404, detail="The video file is missing.")

    size = video_path.stat().st_size
    start, end, partial = _range_bounds(request.headers.get("range"), size)
    length = end - start + 1
    headers = {
        "Accept-Ranges": "bytes",
        "Content-Length": str(length),
        "Cache-Control": "no-store",
        "Content-Disposition": f'inline; filename="ltx-2.5-{job_id}.mp4"',
    }
    if partial:
        headers["Content-Range"] = f"bytes {start}-{end}/{size}"

    return StreamingResponse(
        _iter_file_range(video_path, start, end),
        status_code=206 if partial else 200,
        media_type="video/mp4",
        headers=headers,
    )


@app.function(
    image=relay_image,
    secrets=[SECRET],
    volumes={JOBS_DIR: jobs_volume},
    cpu=0.5,
    memory=512,
    timeout=900,
    min_containers=0,
    max_containers=3,
    scaledown_window=30,
)
@modal.asgi_app()
def web():
    return web_app


# ---------------------------------------------------------------------------
# L40S GPU worker
# ---------------------------------------------------------------------------


def _prepare_frame(image_path: str | Path, job_id: str):
    """Validate the photo, apply EXIF rotation, flatten alpha and save a clean JPEG."""
    from PIL import Image, ImageOps

    out = Path("/tmp") / f"ltx-{job_id}-frame.jpg"
    try:
        with Image.open(image_path) as im:
            im = ImageOps.exif_transpose(im)
            if im.mode in ("RGBA", "LA", "P"):
                rgba = im.convert("RGBA")
                flat = Image.new("RGB", rgba.size, (0, 0, 0))
                flat.paste(rgba, mask=rgba.split()[-1])
                rgb = flat
            else:
                rgb = im.convert("RGB")
            width, height = rgb.size
            if min(width, height) < 256:
                raise ValueError("The photo is too small. Use at least 256 px on the short side.")
            aspect = width / height
            if aspect < 0.4 or aspect > 2.5:
                raise ValueError(
                    "Use a photo with an aspect ratio between 2:5 and 5:2 (for example 4:3, 16:9 or 3:4)."
                )
            rgb.save(out, "JPEG", quality=95)
            rgb.close()
    except ValueError:
        raise
    except Exception:
        raise RuntimeError(
            "The uploaded photo could not be read. Upload a JPG, PNG or WEBP image."
        ) from None
    return out, width, height


def _ensure_models(token: str) -> list[str]:
    """Download missing LTX-2.5 files from Hugging Face into the models Volume."""
    model_volume.reload()
    missing = _missing_model_files()
    if not missing:
        return []
    try:
        from huggingface_hub import hf_hub_download
        from huggingface_hub.errors import GatedRepoError, HfHubHTTPError
    except Exception:
        raise RuntimeError("huggingface_hub is not installed in the worker image.") from None

    os.makedirs(MODEL_DIR, exist_ok=True)
    downloaded: list[str] = []
    for rel in missing:
        expected = MODEL_SIZES[rel]
        dest = Path(MODEL_DIR) / rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        if dest.is_file() and dest.stat().st_size != expected:
            dest.unlink()
        print(f"[models] downloading {rel} ({expected / 1e9:.2f} GB)", flush=True)
        try:
            hf_hub_download(
                repo_id=MODEL_REPO,
                filename=rel,
                local_dir=MODEL_DIR,
                token=token,
            )
        except GatedRepoError:
            raise RuntimeError(
                "Hugging Face denied access to Lightricks/LTX-2.5. Accept the model license "
                "on Hugging Face and use a Read token in HF_TOKEN."
            ) from None
        except HfHubHTTPError as exc:
            status = getattr(getattr(exc, "response", None), "status_code", None)
            if status in (401, 403):
                raise RuntimeError(
                    "Hugging Face rejected HF_TOKEN. Use a Read token from an account that "
                    "accepted the Lightricks/LTX-2.5 license."
                ) from None
            raise RuntimeError(
                f"Hugging Face download failed for {rel} (HTTP {status or 'unknown'}). Try again."
            ) from None
        except Exception as exc:
            detail = _redact(str(exc), token)
            raise RuntimeError(
                f"Could not download {rel} from Hugging Face ({type(exc).__name__}: {detail})."
            ) from None
        if not dest.is_file() or dest.stat().st_size != expected:
            actual = dest.stat().st_size if dest.is_file() else None
            raise RuntimeError(
                f"Downloaded file {rel} is incomplete (expected {expected} bytes, got {actual}). Try again."
            )
        downloaded.append(rel)
        print(f"[models] ready {rel}", flush=True)
    model_volume.commit()
    return downloaded


def _worker_error_message(exc: Exception, token: str = "") -> str:
    text = _redact(str(exc), token)
    name = type(exc).__name__
    low = f"{name} {text}".lower()
    if "hf_token is not configured" in low or "hugging face denied access" in low:
        return text
    if "hugging face rejected hf_token" in low:
        return text
    if "out of memory" in low or ("cuda" in low and "memory" in low):
        return (
            "The L40S GPU ran out of memory while rendering. Try another output shape, "
            "or check the Modal logs."
        )
    if "timed out" in low or "timeout" in low:
        return "The worker timed out while rendering. Try again with a shorter prompt or another photo."
    return f"Worker error ({name}): {text}"[:700]


@app.function(
    image=worker_image,
    volumes={MODEL_DIR: model_volume, JOBS_DIR: jobs_volume},
    secrets=[SECRET],
    cpu=4,
    memory=8192,
    timeout=3600,
)
def prepare_models() -> dict[str, Any]:
    """One-time (CPU) download of the five LTX-2.5 files into the models Volume."""
    token = _hf_token_from_env()
    downloaded = _ensure_models(token)
    _mark_weights_ready()
    return {
        "ready": True,
        "downloaded": downloaded,
        "total_gb": MODEL_TOTAL_GB,
        "model": MODEL_REPO,
    }


@app.cls(
    image=worker_image,
    gpu=GPU_TYPE,
    cpu=WORKER_CPU,
    memory=WORKER_MEMORY_GIB * 1024,  # Modal memory is in MiB
    volumes={MODEL_DIR: model_volume, JOBS_DIR: jobs_volume},
    secrets=[SECRET],
    timeout=WORKER_TIMEOUT_SECONDS,
    scaledown_window=WORKER_SCALEDOWN_SECONDS,
    max_containers=1,
    min_containers=0,
)
class LTXWorker:
    @modal.enter()
    def setup(self) -> None:
        self.pipeline = None

    def _get_pipeline(self):
        if self.pipeline is not None:
            return self.pipeline

        from ltx_pipelines.distilled import DistilledPipeline
        from ltx_pipelines.utils.model_paths import ModelPaths
        from ltx_pipelines.utils.quantization_factory import QuantizationKind
        from ltx_pipelines.utils.types import OffloadMode

        transformer_path = str(Path(MODEL_DIR) / REL_TRANSFORMER)
        model_paths = ModelPaths.from_split(
            transformer_path=transformer_path,
            text_encoder_path=str(Path(MODEL_DIR) / REL_TEXT_ENCODER),
            video_vae_path=str(Path(MODEL_DIR) / REL_VIDEO_VAE),
            audio_vae_path=str(Path(MODEL_DIR) / REL_AUDIO_VAE),
            duration_head_path=None,
        )
        quantization = QuantizationKind.FP8_CAST.to_policy(transformer_path)
        self.pipeline = DistilledPipeline(
            model_paths=model_paths,
            spatial_upsampler_path=str(Path(MODEL_DIR) / REL_UPSAMPLER),
            loras=[],
            quantization=quantization,
            offload_mode=OffloadMode.CPU,
        )
        return self.pipeline

    @modal.method()
    def generate(self, job_id: str) -> dict[str, Any]:
        t0 = time.monotonic()
        token = ""
        try:
            if not JOB_ID_RE.fullmatch(job_id):
                raise ValueError("Invalid job id.")
            _reload_jobs()
            job_dir = Path(JOBS_DIR) / job_id
            spec = _read_json(job_dir / "input.json")
            if not spec:
                raise RuntimeError("The job input is missing from the Volume.")
            prompt = str(spec.get("prompt") or "").strip()
            if not prompt:
                raise RuntimeError("The job prompt is empty.")
            shape = str(spec.get("shape") or "auto")
            image_name = str(spec.get("image_file") or "")
            if not IMAGE_FILE_RE.fullmatch(image_name):
                raise RuntimeError("The job image name is invalid.")
            image_path = job_dir / image_name
            if not image_path.is_file():
                raise RuntimeError("The job photo is missing from the Volume.")

            # Validate the photo before spending time on weights or the GPU.
            frame_path, image_width, image_height = _prepare_frame(image_path, job_id)
            width, height = _pick_size(shape, image_width, image_height)

            token = _hf_token_from_env()
            _update_job_status(
                job_id,
                "loading",
                message="Checking model weights…",
                shape=shape,
                width=width,
                height=height,
                image_width=image_width,
                image_height=image_height,
            )
            missing = _missing_model_files()
            if missing:
                _update_job_status(
                    job_id,
                    "loading",
                    message=(
                        f"Downloading {MODEL_TOTAL_GB} GB of LTX-2.5 weights "
                        "(first run only)…"
                    ),
                )
            _ensure_models(token)
            _mark_weights_ready()

            _update_job_status(
                job_id,
                "loading",
                message="Loading LTX-2.5 on the L40S GPU…",
            )
            pipeline = self._get_pipeline()
            seed = secrets.randbelow(2147483647)

            _update_job_status(
                job_id,
                "running",
                message="Rendering 121 frames at 24 fps…",
                width=width,
                height=height,
                seed=seed,
            )
            render_start = time.monotonic()

            from ltx_pipelines.utils.media_io import encode_media_segments
            from ltx_pipelines.utils.types import ImageConditioningInput
            import torch

            local_out = Path("/tmp") / f"ltx-{job_id}-output.mp4"
            try:
                local_out.unlink()
            except FileNotFoundError:
                pass

            with torch.inference_mode():
                chunks, _, _ = pipeline.stream_chunks(
                    prompt=prompt,
                    seed=seed,
                    height=height,
                    width=width,
                    frame_rate=float(FPS),
                    images=[
                        ImageConditioningInput.replace(str(frame_path), frame_idx=0, strength=1.0)
                    ],
                    num_frames=NUM_FRAMES,
                )
                encode_media_segments(
                    chunks,
                    fps=float(FPS),
                    output_path=str(local_out),
                    video_chunks_number=None,
                )

            if not local_out.is_file() or local_out.stat().st_size <= 0:
                raise RuntimeError("The pipeline finished without writing an MP4.")

            out_path = job_dir / "output.mp4"
            tmp_out = job_dir / "output.mp4.tmp"
            with open(local_out, "rb") as src, open(tmp_out, "wb") as dst:
                while True:
                    block = src.read(1024 * 1024)
                    if not block:
                        break
                    dst.write(block)
            os.replace(tmp_out, out_path)

            render_seconds = round(time.monotonic() - render_start, 1)
            total_seconds = round(time.monotonic() - t0, 1)
            size_bytes = out_path.stat().st_size
            _update_job_status(
                job_id,
                "done",
                message="Clip ready.",
                width=width,
                height=height,
                seed=seed,
                image_width=image_width,
                image_height=image_height,
                render_seconds=render_seconds,
                total_seconds=total_seconds,
                load_seconds=round(max(0.0, total_seconds - render_seconds), 1),
                size_bytes=size_bytes,
                estimated_cost_usd=_estimate_cost(total_seconds),
            )
            print(
                f"[worker] job={job_id} done {width}x{height} frames={NUM_FRAMES} "
                f"render={render_seconds}s total={total_seconds}s bytes={size_bytes}",
                flush=True,
            )
            return {"job_id": job_id, "status": "done", "render_seconds": render_seconds}

        except Exception as exc:
            message = _worker_error_message(exc, token)
            print(
                f"[worker] job={job_id} failed: {type(exc).__name__}: {_redact(str(exc), token)}",
                flush=True,
            )
            traceback.print_exc()
            try:
                _update_job_status(
                    job_id,
                    "error",
                    message="Generation failed.",
                    error=message,
                )
            except Exception as status_exc:
                print(
                    f"[worker] could not write error status for {job_id}: {status_exc}",
                    flush=True,
                )
            return {"job_id": job_id, "status": "error", "error": message}
