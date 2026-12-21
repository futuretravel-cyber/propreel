# MiniMax H3 Prompt Lab

A small browser tester for finding the best 5-second, 768P image-to-video prompt
on the full `MiniMax-H3` model before moving to `MiniMax-H3-Lite`.

## Why this uses the official API

The MiniMax H3 open-weights licence excludes the United States, European Union,
United Kingdom and South Korea. Modal stores container images and Volumes in
the United States, even when a Function runs in another region. For that
reason this tester does **not** host the H3 weights on Modal.

Instead, a small CPU-only Modal relay in `ap-south` calls the official MiniMax
API. The API is available worldwide. There is no GPU cold start, and the only
generation cost is the MiniMax pay-as-you-go price:

| Model | 5 seconds at 768P |
| --- | --- |
| `MiniMax-H3` (default) | $0.40 |
| `MiniMax-H3-Lite` | $0.20 |

The first input image is free. Modal CPU cost for the relay is negligible.

## Files

- `app.py` — CPU-only Modal relay (FastAPI). Holds the MiniMax key, fixes the
  test settings to 5 seconds / 768P / first-frame image-to-video, proxies the
  finished MP4, and checks the access key.
- `index.html` — the complete browser page. Open it directly in a browser.
- `access-key.txt` — local access key for the browser page (not committed).
- `.env.modal` — local Modal secret file (not committed).

## Deploy

```bash
MODAL_PROFILE=idrivemzansi modal secret create minimax-h3-api \
  --from-dotenv modal/h3_tester/.env.modal --force

MODAL_PROFILE=idrivemzansi modal deploy modal/h3_tester/app.py
```

The deployed endpoint is:

```
https://idrivemzansi--minimax-h3-prompt-lab-web.ap-south.modal.run
```

## Add the MiniMax API key

Create a pay-as-you-go API key at <https://platform.minimax.io/user-center/basic-information/interface-key>.
Put it in `modal/h3_tester/.env.modal` as `MINIMAX_API_KEY`, then run the secret
command above again. Reload the page and click **Recheck** (or wait for the
relay container to recycle) so the new key is picked up.

## Use the page

1. Open `modal/h3_tester/index.html` in Chrome, Edge, Firefox or Safari.
2. Paste the access key from `access-key.txt` when asked. It is saved in the
   browser for next time.
3. Write a prompt. "Load example" inserts a tested-format real-estate prompt.
4. Upload the first-frame photo (JPG, PNG or WEBP). The page resizes it to a
   maximum of 1920 px before upload.
5. Pick **H3** or **H3 Lite** and press **Generate video**. The task is sent
   to MiniMax; the page polls until the MP4 is ready and plays it in the
   preview. **Download MP4** saves a copy.

## API checks

```bash
BASE=https://idrivemzansi--minimax-h3-prompt-lab-web.ap-south.modal.run
KEY=$(tr -d '\r\n' < modal/h3_tester/access-key.txt)

curl -s "$BASE/health"
curl -s -X POST -H "X-H3-Key: $KEY" "$BASE/v1/warm"
```
