# Wan2.2 Image-to-Video Lab

A browser tester for Wan2.2 image-to-video on Modal. Upload a photo, write a
prompt, and watch a 5-second, 720p clip. The page is modelled on the MiniMax H3
and LTX-2.5 testers.

## Model and settings

- **Model:** `Wan-AI/Wan2.2-TI2V-5B-Diffusers` (official Wan2.2 5B model).
- **License:** Apache 2.0. The repo is public on Hugging Face and does **not**
  need a Hugging Face token.
- **Output:** 121 frames at 24 fps = 5.04 seconds, **silent** (no audio track).
- **Shapes:** Landscape `1280×704` (16:9) and Portrait `704×1280` (9:16) only.
  **Auto** picks landscape for landscape photos and portrait for portrait
  photos. The photo is center-cropped and resized to fit.
- **Inference:** 30 denoising steps, guidance scale 5.0, the official Wan2.2
  negative prompt, random seed per job (shown in the result chips).
- **Weights:** about 34 GB, stored in the `wan22-models` Modal Volume and
  downloaded once by `prepare_models`.

Wan2.2-TI2V-5B is the small Wan model. It fits a 48 GB L40S and runs at 24 fps.
The larger `Wan2.2-I2V-A14B` model is about 126 GB, officially needs an 80 GB
GPU, and costs much more per clip. For that reason this lab uses the 5B model.

## How it works

- **Web relay (CPU only):** FastAPI endpoint in `modal/wan_tester/app.py`. It
  checks the access key, saves the prompt/photo on the `wan22-jobs` Volume,
  spawns an L40S worker job, reports status, and streams the finished MP4 with
  byte-range support. Page loads and polling use no GPU time.
- **GPU worker:** one `WanWorker` class on an L40S (48 GB VRAM), 8 CPU cores
  and 64 GiB RAM. It runs `WanImageToVideoPipeline` in Diffusers with
  `enable_model_cpu_offload()`, sends progress updates every few steps, encodes
  H.264 MP4 with ffmpeg, and scales to zero after 30 seconds idle.
- **Independent from the LTX lab:** separate app (`wan22-prompt-lab`), separate
  Modal secret (`wan-tester-api`), separate Volumes and separate access key.

## Files

- `app.py` — CPU web relay, L40S worker, model download helper.
- `index.html` — the complete browser page. Open it directly in a browser.
- `access-key.txt` — local access key for the browser page (not committed).
- `.env.modal` — local Modal secret file (not committed).

## Cost with the $30 monthly credit

Approximate list-price rate for the worker: L40S $0.000553/s + 8 CPU cores
$0.0001048/s + 64 GiB RAM $0.0001421/s ≈ **$0.00080/s ($0.048/min)**, or about
$2.88/hour. Modal may bundle some CPU/RAM with the GPU, so treat this as an
upper estimate.

Measured on a cold L40S worker: a 704×1280 portrait clip (121 frames, 30
steps) rendered in **281 s** and took **300 s** from submit to ready. That is
an estimated **$0.24** including container start and model load. A warm worker
skips the container start and model load (about 20–25 s on a cold start).
Expect roughly **$0.22–$0.25 per clip**, plus up to 30 seconds of idle billing
(~$0.024). That is about **110–125 clips per month** on $30. The page shows
the real render time in the result chips, and job status JSON records an
estimated cost.

Weight download with `prepare_models` took **1 min 25 s** (34 GB).

The `prepare_models` download (about 34 GB) runs on a CPU-only helper function;
Volume storage under 1 TiB/month is included.

## Deploy and download weights

```bash
MODAL_PROFILE=idrivemzansi modal secret create wan-tester-api \
  --from-dotenv modal/wan_tester/.env.modal --force

MODAL_PROFILE=idrivemzansi modal deploy modal/wan_tester/app.py

# One-time CPU download of the Wan2.2 Diffusers files into the wan22-models Volume.
MODAL_PROFILE=idrivemzansi modal run modal/wan_tester/app.py::prepare_models
```

If you skip `prepare_models`, the first clip downloads the weights on the
worker, which takes longer and bills GPU idle time during the download.

The deployed page endpoint is:

```
https://idrivemzansi--wan22-prompt-lab-web.us-east.modal.run
```

## Use the page

1. Open `modal/wan_tester/index.html` in Chrome, Edge, Firefox or Safari.
   (Or put it on any static host; it calls the Modal endpoint over CORS.)
2. Paste the access key from `modal/wan_tester/access-key.txt` when asked. It
   is saved in the browser for next time.
3. Write a prompt. "Load example" inserts a tested-format real-estate prompt.
4. Upload the photo (JPG, PNG or WEBP). The page downsizes it to at most
   1280 px on the long side before upload. The worker center-crops it to the
   chosen output shape.
5. Pick **Auto**, **Landscape** or **Portrait**, then press
   **Generate 5-second clip**. A cold worker can take several minutes; the page
   polls, shows step progress, and plays the silent MP4 when it is ready.
   **Download MP4** saves a copy.

## API checks

```bash
BASE=https://idrivemzansi--wan22-prompt-lab-web.us-east.modal.run
KEY=$(tr -d '\r\n' < modal/wan_tester/access-key.txt)

curl -s "$BASE/health"
curl -s -X POST -H "X-WAN-Key: $KEY" "$BASE/v1/warm"
```

Status and video:

```bash
curl -s -H "X-WAN-Key: $KEY" "$BASE/v1/jobs/<job_id>"
curl -s -H "X-WAN-Key: $KEY" -H "Range: bytes=0-1023" -D - \
  "$BASE/v1/jobs/<job_id>/video" -o /dev/null
```

## Notes

- The MP4 is H.264 video only (no audio). Browser playback needs no extra codec.
- Each job gets a random seed (shown in the result chips).
- Jobs are stored under `/jobs/<job_id>/` on the `wan22-jobs` Volume. Old jobs
  are not deleted automatically; clear the Volume if it grows.
- If you see an OOM error, check the Modal logs. You can lower memory pressure
  by keeping `enable_model_cpu_offload()`; do not remove it unless you have
  measured spare VRAM.
