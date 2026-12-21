"""Self-hosted avatar lip-sync on Modal GPUs (SoulX-FlashHead, Model_Pro).

Replaces the retired fal.ai FlashHead app. The main render worker
(app_propreel_minimax.py) still does Narakeet TTS and S3 storage; only the
lip-sync step moves here:

    render_lip_sync(image_bytes, audio_bytes) -> mp4 bytes

Deploy once:
    modal deploy modal/app_flashhead_gpu.py

Populate the model volume once (~7 GB, CPU, no GPU billed):
    modal run modal/app_flashhead_gpu.py::download_models

Smoke test one render (writes the MP4 in the system temp folder):
    modal run modal/app_flashhead_gpu.py::test_render --seconds 8

Why Pro and not Lite: Lite uses the LTX VAE (RAIL-M licence), Pro uses the
Wan VAE (Apache-2.0) and is the safer choice for commercial use. Flash
attention is optional in the model code: without flash_attn it falls back
to PyTorch scaled_dot_product_attention, which keeps the image build simple.
"""

import os

import modal

APP_NAME = "propreel-avatar-gpu"
MODEL_VOLUME = "propreel-avatar-models"
MODELS_DIR = "/models"
CKPT_DIR = f"{MODELS_DIR}/SoulX-FlashHead-1_3B"
WAV2VEC_DIR = f"{MODELS_DIR}/wav2vec2-base-960h"
REPO_DIR = "/opt/SoulX-FlashHead"
# Pinned so a rebuild always runs the same inference code.
REPO_COMMIT = "8ca0f753181ec972eb6eff8455638f0878a74317"
MAX_SECONDS = 90.0
SEED = 42

app = modal.App(APP_NAME)
model_vol = modal.Volume.from_name(MODEL_VOLUME, create_if_missing=True)

# CUDA 12.8 devel base for torch 2.7.1 cu128 wheels. Weights are NOT baked in
# here: they live in the Modal Volume so image builds stay fast and small.
avatar_image = (
    modal.Image.from_registry("nvidia/cuda:12.8.0-devel-ubuntu22.04", add_python="3.10")
    .apt_install(
        "git",
        "ffmpeg",
        "libgl1",
        "libglib2.0-0",
        "libsm6",
        "libxext6",
        "libxrender1",
        "build-essential",
        "ninja-build",
    )
    .run_commands(
        "pip install --upgrade pip wheel setuptools",
        "pip install torch==2.7.1 torchvision==0.22.1 --index-url https://download.pytorch.org/whl/cu128",
        f"git clone https://github.com/Soul-AILab/SoulX-FlashHead.git {REPO_DIR} "
        f"&& cd {REPO_DIR} && git checkout {REPO_COMMIT}",
    )
    .pip_install(
        "transformers==4.57.3",
        "tokenizers>=0.20.3,<0.23",
        "diffusers==0.34.0",
        "accelerate>=1.8.1",
        "safetensors",
        "einops",
        "tqdm",
        "imageio",
        "imageio-ffmpeg",
        "easydict",
        "ftfy",
        "scikit-image",
        "loguru",
        "pyloudnorm",
        "librosa",
        "mediapipe",
        "xfuser==0.4.3.post3",
        "huggingface_hub<1.0",
        "hf_xet",
        "requests",
        "Pillow",
    )
)


@app.function(
    image=avatar_image,
    volumes={MODELS_DIR: model_vol},
    timeout=3600,
    cpu=4,
    memory=8192,
)
def download_models() -> dict:
    """One-time CPU job: cache Model_Pro + Wan VAE + wav2vec2 in the volume."""
    from huggingface_hub import snapshot_download

    snapshot_download(
        "Soul-AILab/SoulX-FlashHead-1_3B",
        local_dir=CKPT_DIR,
        allow_patterns=["Model_Pro/*", "VAE_Wan/*"],
    )
    snapshot_download("facebook/wav2vec2-base-960h", local_dir=WAV2VEC_DIR)
    model_vol.commit()
    sizes = {
        "model_pro_bytes": os.path.getsize(
            f"{CKPT_DIR}/Model_Pro/diffusion_pytorch_model.safetensors"
        ),
        "vae_bytes": os.path.getsize(f"{CKPT_DIR}/VAE_Wan/Wan2.1_VAE.pth"),
    }
    print(f"Model volume ready: {sizes}")
    return sizes


_pipeline = None


def _get_pipeline():
    """Load SoulX-FlashHead Model_Pro once per container and reuse it."""
    global _pipeline
    if _pipeline is not None:
        return _pipeline
    import sys

    os.chdir(REPO_DIR)
    if REPO_DIR not in sys.path:
        sys.path.insert(0, REPO_DIR)
    # Disable torch.compile (long first-call compile, no steady-state benefit
    # for a handful of chunks) and FP8/vLLM paths (vllm is not installed and
    # the lossy acceleration slightly reduces quality).
    import flash_head.src.pipeline.flash_head_pipeline as _fhp

    _fhp.COMPILE_MODEL = False
    _fhp.COMPILE_VAE = False
    _fhp.USE_FP8_GEMM = False

    from flash_head.inference import get_pipeline

    _pipeline = get_pipeline(
        world_size=1,
        ckpt_dir=CKPT_DIR,
        model_type="pro",
        wav2vec_dir=WAV2VEC_DIR,
    )
    return _pipeline


@app.function(
    image=avatar_image,
    volumes={MODELS_DIR: model_vol},
    # L40S first ($0.000553/s, 48 GB); A100-40GB is the fallback pool.
    gpu=["L40S", "A100-40GB"],
    timeout=1800,
    cpu=4,
    memory=16384,
    # Workspace GPU cap is 10; flashvsr may hold up to 6. Avatar takes 1+ GPU.
    max_containers=4,
    scaledown_window=120,
)
def render_lip_sync(
    image_bytes: bytes,
    audio_bytes: bytes,
    max_seconds: float = MAX_SECONDS,
    seed: int = SEED,
) -> bytes:
    """Lip-sync one portrait + one audio clip and return MP4 bytes.

    Audio is cut to `max_seconds` (default 90 s, the product cap). Frames are
    streamed to the encoder chunk by chunk so a 90 s clip does not hold all
    ~2200 float frames in memory.
    """
    import io
    import shutil
    import subprocess
    import sys
    import tempfile
    import time
    from collections import deque

    import imageio
    import librosa
    import numpy as np
    import torch
    from PIL import Image

    t0 = time.time()
    tmp = tempfile.mkdtemp(prefix="avatar_")
    img_path = os.path.join(tmp, "input.png")
    raw_audio = os.path.join(tmp, "audio_in")
    wav_path = os.path.join(tmp, "audio_16k.wav")
    silent_video = os.path.join(tmp, "video_only.mp4")
    out_video = os.path.join(tmp, "out.mp4")

    try:
        # Normalise any upload format (jpg/png/webp) to RGB PNG.
        with Image.open(io.BytesIO(image_bytes)) as im:
            im.convert("RGB").save(img_path)
        with open(raw_audio, "wb") as f:
            f.write(audio_bytes)

        limit = max(1.5, float(max_seconds or MAX_SECONDS))
        subprocess.run(
            [
                "ffmpeg", "-y", "-loglevel", "error", "-i", raw_audio,
                "-t", f"{limit:.2f}", "-vn", "-ac", "1", "-ar", "16000", wav_path,
            ],
            check=True,
        )

        pipeline = _get_pipeline()
        load_s = time.time() - t0

        os.chdir(REPO_DIR)
        if REPO_DIR not in sys.path:
            sys.path.insert(0, REPO_DIR)
        from flash_head.inference import (
            get_audio_embedding,
            get_base_data,
            get_infer_params,
            run_pipeline,
        )

        get_base_data(
            pipeline,
            cond_image_path_or_dir=img_path,
            base_seed=int(seed),
            use_face_crop=False,
        )
        params = get_infer_params()
        sample_rate = int(params["sample_rate"])
        tgt_fps = int(params["tgt_fps"])
        frame_num = int(params["frame_num"])
        motion_frames_num = int(params["motion_frames_num"])
        slice_len = frame_num - motion_frames_num

        speech, _ = librosa.load(wav_path, sr=sample_rate, mono=True)
        audio_len_s = len(speech) / float(sample_rate)

        # Same padding/slicing as upstream generate_video.py ("stream" mode).
        slice_samples = slice_len * sample_rate // tgt_fps
        remainder = len(speech) % slice_samples
        if remainder > 0:
            speech = np.concatenate(
                [speech, np.zeros(slice_samples - remainder, dtype=speech.dtype)]
            )
        audio_slices = speech.reshape(-1, slice_samples)

        cached_len = int(sample_rate * params["cached_audio_duration"])
        audio_dq = deque([0.0] * cached_len, maxlen=cached_len)
        audio_end_idx = int(params["cached_audio_duration"] * tgt_fps)
        audio_start_idx = audio_end_idx - frame_num

        writer = imageio.get_writer(
            silent_video,
            format="mp4",
            mode="I",
            fps=tgt_fps,
            codec="libx264",
            quality=6,
            pixelformat="yuv420p",
            ffmpeg_params=["-bf", "0", "-movflags", "+faststart"],
        )
        frames_written = 0
        render_start = time.time()
        try:
            for chunk_idx, chunk in enumerate(audio_slices):
                audio_dq.extend(chunk.tolist())
                audio_array = np.array(audio_dq, dtype=np.float32)
                audio_embedding = get_audio_embedding(
                    pipeline, audio_array, audio_start_idx, audio_end_idx
                )
                video = run_pipeline(pipeline, audio_embedding)
                video = video[motion_frames_num:]
                frames = video.cpu().numpy().astype(np.uint8)
                for i in range(frames.shape[0]):
                    writer.append_data(frames[i])
                frames_written += int(frames.shape[0])
                if chunk_idx % 5 == 0:
                    elapsed = time.time() - render_start
                    fps_out = frames_written / max(elapsed, 1e-3)
                    print(
                        f"[avatar] chunk {chunk_idx + 1}/{len(audio_slices)} "
                        f"frames={frames_written} elapsed={elapsed:.1f}s "
                        f"gen_fps={fps_out:.1f}",
                        flush=True,
                    )
        finally:
            writer.close()

        subprocess.run(
            [
                "ffmpeg", "-y", "-loglevel", "error",
                "-i", silent_video, "-i", wav_path,
                "-c:v", "copy", "-c:a", "aac", "-shortest",
                "-movflags", "+faststart", out_video,
            ],
            check=True,
        )
        with open(out_video, "rb") as f:
            result = f.read()

        total_s = time.time() - t0
        render_s = time.time() - render_start
        print(
            f"[avatar] done: audio={audio_len_s:.1f}s frames={frames_written} "
            f"load={load_s:.1f}s render={render_s:.1f}s total={total_s:.1f}s "
            f"bytes={len(result)}",
            flush=True,
        )
        return result
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


@app.local_entrypoint()
def test_render(
    image: str = "",
    audio: str = "",
    seconds: float = 8.0,
    seed: int = SEED,
):
    """Operator smoke test: one GPU render, saved in the system temp folder."""
    import subprocess
    import tempfile
    import time

    if not image or not audio:
        # Repo example assets (public GitHub raw).
        cache = os.path.join(tempfile.gettempdir(), "fhtest")
        os.makedirs(cache, exist_ok=True)
        image = image or os.path.join(cache, "girl.png")
        audio = audio or os.path.join(cache, "podcast_sichuan_16k.wav")
        raw = "https://raw.githubusercontent.com/Soul-AILab/SoulX-FlashHead/main/examples/"
        if not os.path.exists(image):
            subprocess.run(
                ["curl", "-sL", "-o", image, raw + "girl.png"], check=True
            )
        if not os.path.exists(audio):
            subprocess.run(
                ["curl", "-sL", "-o", audio, raw + "podcast_sichuan_16k.wav"],
                check=True,
            )

    with open(image, "rb") as f:
        image_bytes = f.read()
    with open(audio, "rb") as f:
        audio_bytes = f.read()

    print(f"Running GPU render: seconds={seconds}, image={len(image_bytes)}B, "
          f"audio={len(audio_bytes)}B")
    t0 = time.time()
    mp4 = render_lip_sync.remote(image_bytes, audio_bytes, max_seconds=seconds, seed=seed)
    wall = time.time() - t0
    out_path = os.path.join(
        tempfile.gettempdir(), f"flashhead_test_{int(seconds)}s.mp4"
    )
    with open(out_path, "wb") as f:
        f.write(mp4)
    print(f"Wrote {out_path} ({len(mp4)} bytes) in {wall:.1f}s wall time")
    probe = subprocess.run(
        [
            "ffprobe", "-v", "error", "-show_entries",
            "format=duration:stream=width,height,r_frame_rate,codec_name",
            "-of", "default=nw=1", out_path,
        ],
        capture_output=True, text=True,
    )
    print(probe.stdout.strip())
