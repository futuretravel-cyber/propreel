"""Voice smoke test for the DEPLOYED render worker (propreel-render).

Checks every narrator voice of every language on the live worker:
  * POST /tts_preview returns 200 for the pair,
  * the response echoes the voice we asked for (no silent fallback),
  * the presigned MP3 downloads and is real audio (> 1 KB).
Then checks the four removed English ids (hilda, joanna, brian, zach) no
longer resolve to themselves — they must fall back to aletta.

Samples are cached in S3 (voice-samples/{lang}_{voice}.mp3), so a passing run
costs nothing and finishes in seconds.

Token: v1 worker token minted INSIDE Modal with the render-auth secret,
exactly like lib/workerToken.ts does on Vercel.

Usage: modal run scripts/_voice_smoke_modal.py
"""
import json
import os
import time

import modal

app = modal.App("propreel-voice-smoke")

image = modal.Image.debian_slim().pip_install("requests")

VOICES = {
    "af-ZA": ["rolanda", "jochem", "joost", "laurika"],
    "en-ZA": ["aletta", "charlize", "piet", "riaan", "amy", "spencer",
              "linda", "sarah", "raymond", "tom"],
    "nso-ZA": ["mpho", "mogau"],
    "st-ZA": ["palesa"],
    "tn-ZA": ["bokang"],
    "xh-ZA": ["thabo", "lindiwe"],
    "zu-ZA": ["nandi", "menzi", "zanele", "themba"],
    "ssw-ZA": ["nomcebo"],
    "tso-ZA": ["basetsana"],
    "ven-ZA": ["mulalo"],
    "nr-ZA": ["dumisani"],
}
REMOVED = ["hilda", "joanna", "brian", "zach"]
HOSTS = [
    "https://propreel--propreel-render-web.modal.run",
    "https://futuretravel--propreel-render-web.modal.run",
]


@app.function(
    image=image,
    secrets=[modal.Secret.from_name("render-auth")],
    timeout=900,
)
def run_smoke() -> dict:
    import base64
    import hashlib
    import hmac as _hmac

    import requests

    secret = os.environ["RENDER_API_TOKEN"]
    exp = int(time.time()) + 900
    msg = f"v1.{exp}.voice-smoke"
    sig = _hmac.new(secret.encode(), msg.encode(), hashlib.sha256).digest()
    headers = {
        "X-PropReel-Token": f"{msg}.{base64.urlsafe_b64encode(sig).decode().rstrip('=')}",
        "Content-Type": "application/json",
        "Origin": "https://www.propreel.co.za",
    }

    base = next((h for h in HOSTS
                 if requests.get(h + "/health", timeout=30).status_code == 200), None)
    if not base:
        return {"error": "no worker host answered /health", "hosts": HOSTS}

    failures, rows = [], []

    def preview(lang, voice):
        r = requests.post(base + "/tts_preview", headers=headers,
                          json={"voice": voice, "language": lang}, timeout=180)
        if r.status_code != 200:
            return r.status_code, (r.text or "")[:200], None, 0
        data = r.json()
        url = data.get("url") or ""
        got = data.get("voice")
        size = 0
        if url:
            a = requests.get(url, timeout=120)
            size = len(a.content)
            if a.status_code != 200 or size < 1000:
                failures.append(f"{lang} {voice}: sample fetch {a.status_code} {size}B")
        return r.status_code, got, data.get("cached"), size

    for lang, voices in VOICES.items():
        for voice in voices:
            status, got, cached, size = preview(lang, voice)
            ok = status == 200 and got == voice and size > 1000
            rows.append({"lang": lang, "voice": voice, "status": status,
                         "echo": got, "cached": cached, "bytes": size, "ok": ok})
            if not ok:
                failures.append(f"{lang} {voice}: status {status} echo {got} {size}B")
        print(f"{lang}: {len(voices)} voices checked")

    for voice in REMOVED:
        status, got, _, _ = preview("en-ZA", voice)
        ok = status == 200 and got != voice
        rows.append({"lang": "en-ZA", "voice": voice, "status": status,
                     "echo": got, "removed": True, "ok": ok})
        if not ok:
            failures.append(f"removed id {voice} still resolves to itself (echo {got})")

    return {"host": base, "rows": rows,
            "checked": sum(len(v) for v in VOICES.values()),
            "failures": failures}


@app.local_entrypoint()
def main():
    result = run_smoke.remote()
    if result.get("error"):
        raise SystemExit(f"FAIL: {result['error']}")
    for row in result["rows"]:
        tag = "removed " if row.get("removed") else ""
        print(f"  {'PASS' if row['ok'] else 'FAIL'}: {tag}{row['lang']} "
              f"{row['voice']} -> {row['echo']} ({row.get('bytes', '-')}B)")
    print(f"\nhost {result['host']}")
    total = len(result["rows"])
    if result["failures"]:
        print(f"\n{len(result['failures'])} of {total} FAILED")
        for f in result["failures"]:
            print("  " + f)
        raise SystemExit(1)
    print(f"\nALL {total} VOICE CHECKS PASSED "
          f"({result['checked']} voices + {len(REMOVED)} removed ids)")
