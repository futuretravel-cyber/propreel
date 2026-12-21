# LTX-2.5 Image-to-Video Lab

A browser tester for LTX-2.5 image-to-video on Modal. Upload a photo, write a
prompt, and watch a 5-second clip with synchronized sound. The page is modelled
on the MiniMax H3 tester, but generation runs on your own Modal L40S GPU worker.

## How it works

- **Web relay (CPU only):** FastAPI endpoint in `modal/ltx_tester/app.py`. It
  checks the access key, saves the prompt/photo on a Modal Volume, spawns an
  L40S worker job, reports status, and streams the finished MP4 with byte-range
  support. Page loads and polling use no GPU time.
- **GPU worker:** one `LTXWorker` class on an L40S (48 GB VRAM), 8 CPU cores
  and 96 GiB RAM. It runs Lightricks' native `DistilledPipeline` from the
  official `Lightricks/LTX-2` repo (commit `c3a7efb18256cba2d76cc32f5b47811d7c9ad642`)
  with `fp8-cast` quantization and `OffloadMode.CPU`, then writes the MP4 to a
  Modal Volume. The worker scales to zero after 30 seconds idle.
- **Model weights:** official `Lightricks/LTX-2.5` files on Hugging Face, stored
  in the `ltx25-models` Modal Volume (about 71 GB):
  - `diffusion_models/ltx-2.5-22b-distilled-transformer-bf16.safetensors`
  - `text_encoders/gemma4-12b-with-proj-ltx-2.5-bf16.safetensors`
  - `vae/ltx-2.5-video-vae-conv-bf16.safetensors`
  - `vae/ltx-2.5-audio-vae-bf16.safetensors`
  - `latent_upscale_models/ltx-2.5-latent-spatial-upscaler-x2-bf16-1.0.safetensors`
- **Fixed output:** 121 frames at 24 fps = 5.04 seconds, with synchronized audio.
  Supported shapes: Auto (closest of 1280×704, 1024×768, 768×768, 768×1024,
  704×1280), Landscape 1280×704 (16:9), Portrait 704×1280 (9:16), Square 768×768.

## Files

- `app.py` — CPU web relay, L40S worker, model download helper.
- `index.html` — the complete browser page. Open it directly in a browser.
- `access-key.txt` — local access key for the browser page (not committed).
- `.env.modal` — local Modal secret file (not committed).

## Cost with the $30 monthly credit

Approximate list-price rate for the worker: L40S $0.000553/s + 8 CPU cores
$0.0001048/s + 96 GiB RAM $0.00021312/s ≈ **$0.00087/s ($0.052/min)**. Modal
may bundle some CPU/RAM with the GPU, so treat this as an upper estimate.
A clip that takes 1–2 minutes of worker time costs roughly **$0.05–$0.10**,
plus up to 30 seconds of idle billing (~$0.026) before scale-to-zero. A cold
start adds model load time (reading weights from the Volume). That is roughly
200–300 clips per month on $30 if you leave the default settings. The page
shows each job's render time and the worker records an estimated cost in the
job status JSON.

The first model download (about 71 GB) runs on a CPU-only helper function;
Volume storage under 1 TiB/month is included.

## One-time setup: Hugging Face licence and token

The official LTX-2.5 weights are gated on Hugging Face.

1. Sign in at <https://huggingface.co/Lightricks/LTX-2.5> and accept the model
   licence for your account.
2. Create a **Read** access token at <https://huggingface.co/settings/tokens>.
3. Put the token in `modal/ltx_tester/.env.modal` as `HF_TOKEN=...` (replace
   `REPLACE_ME`). Do not commit this file.
4. Create or update the Modal secret:

```bash
MODAL_PROFILE=idrivemzansi modal secret create ltx-tester-api \
  --from-dotenv modal/ltx_tester/.env.modal --force
```

## Deploy and download weights

```bash
MODAL_PROFILE=idrivemzansi modal deploy modal/ltx_tester/app.py

# One-time CPU download of the 5 weight files into the ltx25-models Volume.
MODAL_PROFILE=idrivemzansi modal run modal/ltx_tester/app.py::prepare_models
```

If you skip `prepare_models`, the first clip downloads the weights on the
worker, which takes longer and bills GPU idle time during the download.

The deployed page endpoint is:

```
https://idrivemzansi--ltx25-prompt-lab-web.us-east.modal.run
```

## Use the page

1. Open `modal/ltx_tester/index.html` in Chrome, Edge, Firefox or Safari.
   (Or put it on any static host; it calls the Modal endpoint over CORS.)
2. Paste the access key from `modal/ltx_tester/access-key.txt` when asked. It
   is saved in the browser for next time.
3. Write a prompt. "Load example" inserts a tested-format real-estate prompt.
   Keep it under 200 words, in one flowing paragraph, and describe motion,
   camera, light and sound.
4. Upload the photo (JPG, PNG or WEBP). The page downsizes it to at most
   1280 px on the long side before upload. The worker center-crops it to the
   chosen output shape.
5. Pick **Auto**, **Landscape**, **Portrait** or **Square**, then press
   **Generate 5-second clip**. The first run on a cold worker can take several
   minutes; the page polls until the MP4 is ready and plays it with sound.
   **Download MP4** saves a copy.

## If the page says the HF token is missing

After updating the `ltx-tester-api` secret, wait 30 seconds for the CPU relay
to recycle, then click **Recheck**. If the page still shows "Relay up · HF
token missing", check that `HF_TOKEN` in `.env.modal` is a real token (not
`REPLACE_ME`) and that you ran the `modal secret create ... --force` command.

## API checks

```bash
BASE=https://idrivemzansi--ltx25-prompt-lab-web.us-east.modal.run
KEY=$(tr -d '\r\n' < modal/ltx_tester/access-key.txt)

curl -s "$BASE/health"
curl -s -X POST -H "X-LTX-Key: $KEY" "$BASE/v1/warm"
```

Status and video:

```bash
curl -s -H "X-LTX-Key: $KEY" "$BASE/v1/jobs/<job_id>"
curl -s -H "X-LTX-Key: $KEY" -H "Range: bytes=0-1023" -D - \
  "$BASE/v1/jobs/<job_id>/video" -o /dev/null
```

## Notes

- The output MP4 uses H.264 video and AAC audio from `encode_media_segments`.
- Each job gets a random seed (shown in the result chips).
- Jobs are stored under `/jobs/<job_id>/` on the `ltx25-jobs` Volume. Old jobs
  are not deleted automatically; clear the Volume if it grows.
- If you change `WORKER_MEMORY_GIB`, `WORKER_CPU` or `quantization`/`offload`
  settings, test one clip and check the Modal logs for OOM or slow weight
  streaming. `fp8-cast` + `OffloadMode.CPU` fits a 48 GB L40S in principle, but
  this setup has not yet been verified with a real LTX-2.5 clip on Modal.
