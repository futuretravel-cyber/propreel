"""Wan2.2 image-to-video lab on Modal (CPU web relay + L40S GPU worker).

Uses the official Wan-AI/Wan2.2-TI2V-5B-Diffusers weights (Apache 2.0, public,
no Hugging Face token needed). Fixed output: 121 frames at 24 fps (5.04 s),
720p landscape (1280x704) or portrait (704x1280), silent (no audio track).

The web endpoint is CPU-only. It stores the photo, prompt and job status on a
Modal Volume, spawns an L40S worker job, polls status, and streams the finished
MP4. The worker keeps the model warm for a short idle window, then scales to
zero to protect the monthly Modal credit.
"""

from __future__ import annotations

import base64
import hmac
import json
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

APP_NAME = "wan22-prompt-lab"
SECRET_NAME = "wan-tester-api"
MODEL_REPO = "Wan-AI/Wan2.2-TI2V-5B-Diffusers"
MODEL_NAME = "Wan2.2 TI2V-5B"
GPU_TYPE = "L40S"

FIXED_DURATION_SECONDS = 5.0
FPS = 24
NUM_FRAMES = 121
INFERENCE_STEPS = 30
GUIDANCE_SCALE = 5.0

MAX_PROMPT_CHARS = 4000
MAX_IMAGE_BYTES = 16 * 1024 * 1024
MAX_IMAGE_DATA_URL_CHARS = 24 * 1024 * 1024

MODEL_DIR = "/models"
WAN_REPO_DIR = "/models/wan22-ti2v-5b-diffusers"
JOBS_DIR = "/jobs"
MODEL_MARKER = "model-status.json"
WAN_TOTAL_GB = 34.2

# Official Wan2.2 negative prompt from the model card.
NEGATIVE_PROMPT = (
    "色调艳丽，过曝，静态，细节模糊不清，字幕，风格，作品，画作，画面，静止，整体发灰，"
    "最差质量，低质量，JPEG压缩残留，丑陋的，残缺的，多余的手指，画得不好的手部，"
    "画得不好的脸部，畸形的，毁容的，形态畸形的肢体，手指融合，静止不动的画面，"
    "杂乱的背景，三条腿，背景人很多，倒着走"
)

# Big shard files in the Diffusers repo -> exact byte size.
WAN_FILE_SIZES = {
    "transformer/diffusion_pytorch_model-00001-of-00005.safetensors": 4978254344,
    "transformer/diffusion_pytorch_model-00002-of-00005.safetensors": 4846784976,
    "transformer/diffusion_pytorch_model-00003-of-00005.safetensors": 4972658392,
    "transformer/diffusion_pytorch_model-00004-of-00005.safetensors": 4846785080,
    "transformer/diffusion_pytorch_model-00005-of-00005.safetensors": 354751840,
    "text_encoder/model-00001-of-00003.safetensors": 4935812536,
    "text_encoder/model-00002-of-00003.safetensors": 4983103192,
    "text_encoder/model-00003-of-00003.safetensors": 1442935480,
    "vae/diffusion_pytorch_model.safetensors": 2818777808,
}
WAN_REQUIRED_FILES = (
    "model_index.json",
    "scheduler/scheduler_config.json",
    "text_encoder/config.json",
    "text_encoder/model.safetensors.index.json",
    "tokenizer/special_tokens_map.json",
    "tokenizer/spiece.model",
    "tokenizer/tokenizer.json",
    "tokenizer/tokenizer_config.json",
    "transformer/config.json",
    "transformer/diffusion_pytorch_model.safetensors.index.json",
    "vae/config.json",
)
WAN_DOWNLOAD_PATTERNS = [
    "model_index.json",
    "scheduler/*",
    "text_encoder/*",
    "tokenizer/*",
    "transformer/*",
    "vae/*",
]

EXPLICIT_SIZES: dict[str, tuple[int, int]] = {
    "landscape": (1280, 704),
    "portrait": (704, 1280),
}

# Worker resources. OffloadMode (via enable_model_cpu_offload) keeps VRAM in
# range while host RAM holds the bf16 transformer, text encoder and VAE.
WORKER_CPU = 8
WORKER_MEMORY_GIB = 64
WORKER_TIMEOUT_SECONDS = 1800
WORKER_SCALEDOWN_SECONDS = 30

# Modal list prices used only for an approximate per-clip cost estimate.
L40S_USD_PER_SECOND = 0.000553
CPU_USD_PER_CORE_SECOND = 0.0000131
MEMORY_USD_PER_GIB_SECOND = 0.00000222

SHAPES = ("auto", "landscape", "portrait")
ShapeName = Literal["auto", "landscape", "portrait"]

IMAGE_DATA_URL_RE = re.compile(
    r"^data:image/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\r\n]+)$",
    re.IGNORECASE,
)
JOB_ID_RE = re.compile(r"^[a-f0-9]{16}$")
IMAGE_FILE_RE = re.compile(r"^first_frame\.(?:jpg|png|webp)$")
PLACEHOLDER_VALUES = {"", "replace_me", "your_access_key", "changeme", "placeholder"}

app = modal.App(APP_NAME)

model_volume = modal.Volume.from_name("wan22-models", create_if_missing=True)
jobs_volume = modal.Volume.from_name("wan22-jobs", create_if_missing=True)

SECRET = modal.Secret.from_name(SECRET_NAME)

relay_image = modal.Image.debian_slim(python_version="3.12").uv_pip_install(
    "fastapi[standard]",
    "pydantic",
)

# PyPI torch 2.9.1 wheels use CUDA 12.8, which works on L40S hosts.
# Modal's build-time package mirror can lag behind public PyPI, so pass the
# public index for the latest diffusers / torch wheels.
worker_image = (
    modal.Image.debian_slim(python_version="3.12")
    .apt_install("ffmpeg", "libgl1", "libglib2.0-0", "libgomp1")
    .pip_install(
        "torch==2.9.1",
        "torchvision==0.24.1",
        "diffusers==0.43.0",
        "transformers==5.14.1",
        "accelerate>=1.0",
        "safetensors",
        "huggingface_hub[hf_xet]",
        "Pillow",
        "numpy",
        "ftfy",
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
    title="Wan2.2 Image-to-Video Lab",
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


def _expected_access_key() -> str:
    return os.environ.get("WAN_ACCESS_KEY", "").strip()


def _require_access_key(
    x_wan_key: str | None = None,
    key: str | None = None,
) -> None:
    expected = _expected_access_key()
    if not expected or expected.lower() in PLACEHOLDER_VALUES:
        raise HTTPException(
            status_code=503,
            detail="WAN_ACCESS_KEY is not configured on the relay.",
        )
    supplied = (x_wan_key or key or "").strip()
    if not supplied or not hmac.compare_digest(supplied, expected):
        raise HTTPException(status_code=401, detail="Invalid or missing access key.")


def _validate_job_id(job_id: str) -> str:
    if not JOB_ID_RE.fullmatch(job_id):
        raise HTTPException(status_code=400, detail="Invalid job id.")
    return job_id


def _missing_wan_files() -> list[str]:
    missing: list[str] = []
    root = Path(WAN_REPO_DIR)
    for rel in WAN_REQUIRED_FILES:
        path = root / rel
        try:
            if path.is_file() and path.stat().st_size > 0:
                continue
        except OSError:
            pass
        missing.append(rel)
    for rel, expected in WAN_FILE_SIZES.items():
        path = root / rel
        try:
            if path.is_file() and path.stat().st_size == expected:
                continue
        except OSError:
            pass
        if rel not in missing:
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
    return EXPLICIT_SIZES["landscape"] if image_width >= image_height else EXPLICIT_SIZES["portrait"]


def _reload_jobs() -> None:
    try:
        jobs_volume.reload()
    except Exception:
        pass


def _weights_ready() -> bool:
    _reload_jobs()
    marker = _read_json(Path(JOBS_DIR) / MODEL_MARKER)
    return bool(marker and marker.get("ready"))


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
            "total_bytes": sum(WAN_FILE_SIZES.values()),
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
        "model": MODEL_NAME,
        "gpu": GPU_TYPE,
        "duration_seconds": FIXED_DURATION_SECONDS,
        "fps": FPS,
        "num_frames": NUM_FRAMES,
        "has_audio": False,
        "steps": job.get("steps") or INFERENCE_STEPS,
        "shape": job.get("shape") or "auto",
        "width": job.get("width"),
        "height": job.get("height"),
        "seed": job.get("seed"),
        "progress": job.get("progress"),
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
        "model": MODEL_NAME,
        "model_repo": MODEL_REPO,
        "license": "Apache-2.0",
        "gpu": GPU_TYPE,
        "weights_ready": _weights_ready(),
        "weights_total_gb": WAN_TOTAL_GB,
        "duration_seconds": FIXED_DURATION_SECONDS,
        "fps": FPS,
        "num_frames": NUM_FRAMES,
        "has_audio": False,
        "steps": INFERENCE_STEPS,
        "guidance_scale": GUIDANCE_SCALE,
        "shapes": list(SHAPES),
        "shape_sizes": {
            "landscape": "1280x704",
            "portrait": "704x1280",
            "auto": "landscape with landscape photos, portrait with portrait photos",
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
def warm(x_wan_key: str | None = Header(default=None)) -> dict[str, Any]:
    """Wake the tiny CPU relay and verify the browser's access key."""
    _require_access_key(x_wan_key=x_wan_key)
    return {
        "ok": True,
        "weights_ready": _weights_ready(),
        "gpu_cold_start": True,
    }


@web_app.post("/v1/generate")
def generate(
    body: GenerateRequest,
    x_wan_key: str | None = Header(default=None),
) -> dict[str, Any]:
    _require_access_key(x_wan_key=x_wan_key)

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
            "steps": INFERENCE_STEPS,
            "created_at": created_at,
            "updated_at": created_at,
        },
    )
    jobs_volume.commit()

    try:
        WanWorker().generate.spawn(job_id)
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
        "model": MODEL_NAME,
        "gpu": GPU_TYPE,
        "shape": body.shape,
        "steps": INFERENCE_STEPS,
        "duration_seconds": FIXED_DURATION_SECONDS,
        "fps": FPS,
        "num_frames": NUM_FRAMES,
        "has_audio": False,
        "poll_url": f"/v1/jobs/{job_id}",
    }


@web_app.get("/v1/jobs/{job_id}")
def job_status(
    job_id: str,
    x_wan_key: str | None = Header(default=None),
) -> dict[str, Any]:
    _require_access_key(x_wan_key=x_wan_key)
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
    x_wan_key: str | None = Header(default=None),
) -> StreamingResponse:
    """Stream the finished MP4 with byte-range support for the browser player."""
    _require_access_key(x_wan_key=x_wan_key, key=key)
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
        "Content-Disposition": f'inline; filename="wan2.2-{job_id}.mp4"',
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


def _ensure_models() -> list[str]:
    """Download missing Wan2.2 Diffusers files into the models Volume."""
    model_volume.reload()
    missing = _missing_wan_files()
    if not missing:
        return []
    try:
        from huggingface_hub import snapshot_download
    except Exception:
        raise RuntimeError("huggingface_hub is not installed in the worker image.") from None

    os.makedirs(WAN_REPO_DIR, exist_ok=True)
    print(
        f"[models] downloading {MODEL_REPO} into {WAN_REPO_DIR} "
        f"({len(missing)} paths missing, about {WAN_TOTAL_GB} GB)",
        flush=True,
    )
    try:
        snapshot_download(
            repo_id=MODEL_REPO,
            local_dir=WAN_REPO_DIR,
            allow_patterns=WAN_DOWNLOAD_PATTERNS,
        )
    except Exception as exc:
        raise RuntimeError(
            f"Could not download {MODEL_REPO} from Hugging Face "
            f"({type(exc).__name__}: {exc}). Check the worker network and try again."
        ) from None
    model_volume.commit()
    still_missing = _missing_wan_files()
    if still_missing:
        raise RuntimeError(
            "Wan2.2 download is incomplete. Missing or wrong-size files: "
            + ", ".join(still_missing[:5])
        )
    print("[models] Wan2.2 weights ready", flush=True)
    return missing


def _load_frame(image_path: Path, width: int, height: int, job_id: str):
    """Validate the photo, apply EXIF rotation, center-crop to width x height."""
    from PIL import Image, ImageOps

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
            src_w, src_h = rgb.size
            if min(src_w, src_h) < 256:
                raise ValueError("The photo is too small. Use at least 256 px on the short side.")
            aspect = src_w / src_h
            if aspect < 0.4 or aspect > 2.5:
                raise ValueError(
                    "Use a photo with an aspect ratio between 2:5 and 5:2 (for example 4:3, 16:9 or 3:4)."
                )
            target_ratio = width / height
            if aspect > target_ratio:
                new_w = max(1, round(src_h * target_ratio))
                left = (src_w - new_w) // 2
                rgb = rgb.crop((left, 0, left + new_w, src_h))
            elif aspect < target_ratio:
                new_h = max(1, round(src_w / target_ratio))
                top = (src_h - new_h) // 2
                rgb = rgb.crop((0, top, src_w, top + new_h))
            rgb = rgb.resize((width, height), Image.Resampling.LANCZOS)
            return rgb, src_w, src_h
    except ValueError:
        raise
    except Exception:
        raise RuntimeError(
            "The uploaded photo could not be read. Upload a JPG, PNG or WEBP image."
        ) from None


def _encode_frames_to_mp4(frames_obj: Any, width: int, height: int, out_path: Path) -> int:
    """Encode a frame list/array to a browser-friendly H.264 MP4 with ffmpeg."""
    import subprocess

    import numpy as np

    try:
        import torch

        if torch.is_tensor(frames_obj):
            frames_obj = frames_obj.detach().float().cpu().numpy()
    except Exception:
        pass

    if isinstance(frames_obj, np.ndarray):
        arr = frames_obj
    else:
        arr = np.stack([np.asarray(frame) for frame in frames_obj])
    if arr.ndim == 5:
        arr = arr[0]
    if arr.ndim != 4:
        raise RuntimeError(f"Unexpected video frame array shape: {arr.shape}")
    if arr.shape[1] == 3 and arr.shape[-1] not in (1, 3, 4):
        arr = np.transpose(arr, (0, 2, 3, 1))
    if arr.shape[-1] == 4:
        arr = arr[..., :3]
    if arr.shape[-1] != 3:
        raise RuntimeError(f"Unexpected video frame channels: {arr.shape}")
    if arr.shape[1] != height or arr.shape[2] != width:
        raise RuntimeError(
            f"Unexpected video frame size {arr.shape[2]}x{arr.shape[1]}, expected {width}x{height}."
        )
    if arr.dtype != np.uint8:
        max_value = float(arr.max()) if arr.size else 0.0
        scale = 255.0 if max_value <= 1.5 else 1.0
        arr = np.clip(arr.astype(np.float32) * scale, 0, 255).astype(np.uint8)

    cmd = [
        "ffmpeg",
        "-y",
        "-loglevel",
        "error",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgb24",
        "-s",
        f"{width}x{height}",
        "-r",
        str(FPS),
        "-i",
        "pipe:0",
        "-an",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-crf",
        "19",
        "-preset",
        "veryfast",
        "-movflags",
        "+faststart",
        str(out_path),
    ]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    try:
        assert proc.stdin is not None
        for frame in arr:
            proc.stdin.write(np.ascontiguousarray(frame, dtype=np.uint8).tobytes())
    finally:
        if proc.stdin is not None:
            proc.stdin.close()
    rc = proc.wait()
    if rc != 0:
        raise RuntimeError(f"ffmpeg failed to encode the MP4 (exit code {rc}).")
    return int(arr.shape[0])


def _worker_error_message(exc: Exception) -> str:
    text = str(exc)
    name = type(exc).__name__
    low = f"{name} {text}".lower()
    if "out of memory" in low or ("cuda" in low and "memory" in low):
        return (
            "The L40S GPU ran out of memory while rendering. Try again with another photo, "
            "or check the Modal logs."
        )
    if "timed out" in low or "timeout" in low:
        return "The worker timed out while rendering. Try again with another photo or a shorter prompt."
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
    """One-time (CPU) download of the Wan2.2 Diffusers files into the models Volume."""
    downloaded = _ensure_models()
    _mark_weights_ready()
    return {
        "ready": True,
        "downloaded_paths": len(downloaded),
        "total_gb": WAN_TOTAL_GB,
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
class WanWorker:
    @modal.enter()
    def setup(self) -> None:
        self.pipe = None

    def _get_pipeline(self):
        if self.pipe is not None:
            return self.pipe

        import torch
        from diffusers import AutoencoderKLWan, WanImageToVideoPipeline

        if _missing_wan_files():
            raise RuntimeError(
                "Wan2.2 model files are missing. Run prepare_models or check the worker logs."
            )
        vae = AutoencoderKLWan.from_pretrained(
            WAN_REPO_DIR,
            subfolder="vae",
            torch_dtype=torch.float32,
        )
        pipe = WanImageToVideoPipeline.from_pretrained(
            WAN_REPO_DIR,
            vae=vae,
            torch_dtype=torch.bfloat16,
        )
        pipe.enable_model_cpu_offload()
        self.pipe = pipe
        return pipe

    @modal.method()
    def generate(self, job_id: str) -> dict[str, Any]:
        t0 = time.monotonic()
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

            # Read source photo dimensions to resolve Auto, then crop/resize.
            from PIL import Image, ImageOps

            with Image.open(image_path) as probe:
                probe = ImageOps.exif_transpose(probe)
                src_w, src_h = probe.size
            width, height = _pick_size(shape, src_w, src_h)
            image, src_w, src_h = _load_frame(image_path, width, height, job_id)

            _update_job_status(
                job_id,
                "loading",
                message="Checking Wan2.2 model weights…",
                shape=shape,
                width=width,
                height=height,
                image_width=src_w,
                image_height=src_h,
                steps=INFERENCE_STEPS,
                progress=0.0,
            )
            if _missing_wan_files():
                _update_job_status(
                    job_id,
                    "loading",
                    message=(
                        f"Downloading {WAN_TOTAL_GB} GB of Wan2.2 weights "
                        "(first run only)…"
                    ),
                )
            _ensure_models()
            _mark_weights_ready()

            _update_job_status(
                job_id,
                "loading",
                message="Loading Wan2.2 TI2V-5B on the L40S GPU…",
            )
            pipeline = self._get_pipeline()
            import torch

            seed = secrets.randbelow(2147483647)

            _update_job_status(
                job_id,
                "running",
                message=f"Rendering 30 denoising steps at {width}×{height}…",
                width=width,
                height=height,
                seed=seed,
                steps=INFERENCE_STEPS,
                progress=0.0,
            )
            render_start = time.monotonic()
            update_every = max(1, INFERENCE_STEPS // 6)

            def on_step_end(pipe, step_index, timestep, callback_kwargs):
                step_num = int(step_index) + 1
                if step_num == 1 or step_num % update_every == 0 or step_num == INFERENCE_STEPS:
                    try:
                        _update_job_status(
                            job_id,
                            "running",
                            message=f"Rendering step {step_num} of {INFERENCE_STEPS}…",
                            progress=round(step_num / INFERENCE_STEPS, 3),
                        )
                    except Exception:
                        pass
                return callback_kwargs

            generator = torch.Generator(device="cuda").manual_seed(seed)
            local_out = Path("/tmp") / f"wan-{job_id}-output.mp4"
            try:
                local_out.unlink()
            except FileNotFoundError:
                pass

            with torch.inference_mode():
                output = pipeline(
                    image=image,
                    prompt=prompt,
                    negative_prompt=NEGATIVE_PROMPT,
                    height=height,
                    width=width,
                    num_frames=NUM_FRAMES,
                    num_inference_steps=INFERENCE_STEPS,
                    guidance_scale=GUIDANCE_SCALE,
                    generator=generator,
                    output_type="np",
                    callback_on_step_end=on_step_end,
                )
                frames = output.frames[0]
                frame_count = _encode_frames_to_mp4(frames, width, height, local_out)

            if frame_count != NUM_FRAMES:
                print(
                    f"[worker] job={job_id} warning: got {frame_count} frames, expected {NUM_FRAMES}",
                    flush=True,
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
                steps=INFERENCE_STEPS,
                image_width=src_w,
                image_height=src_h,
                frames=frame_count,
                render_seconds=render_seconds,
                total_seconds=total_seconds,
                load_seconds=round(max(0.0, total_seconds - render_seconds), 1),
                size_bytes=size_bytes,
                progress=1.0,
                estimated_cost_usd=_estimate_cost(total_seconds),
            )
            print(
                f"[worker] job={job_id} done {width}x{height} frames={frame_count} "
                f"steps={INFERENCE_STEPS} render={render_seconds}s total={total_seconds}s "
                f"bytes={size_bytes}",
                flush=True,
            )
            return {"job_id": job_id, "status": "done", "render_seconds": render_seconds}

        except Exception as exc:
            message = _worker_error_message(exc)
            print(
                f"[worker] job={job_id} failed: {type(exc).__name__}: {exc}",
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
