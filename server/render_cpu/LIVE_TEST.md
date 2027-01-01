# Cloudflare live verification — 2026-10-20

Deployment: https://closet-cpu-product-photos.onrender.com/
Source commit: 29928d7cb06cb8625dc033e0f04891289eb1cdbb
Cloudflare credentials corrected in Render; Runware configuration removed.

Health: ready, model @cf/black-forest-labs/flux-2-klein-4b,
revision cloudflare-klein4b-1024-v1, peak RSS 58.9 MiB.
One tee reference photo succeeded through Render in 11.3 seconds (poll timing),
1024x1024 PNG. The result keeps the wearer and presents a white studio background.
This verifies the deployed API, not every product's fidelity or the phone gateway.
Actual billed cost is unavailable in the REST response (cost_usd null).
The test job was deleted from Render after saving the local output.

The original sandals and a separate sneaker reference received Cloudflare
error 3030 (output flagged) in local tests; no image was returned for either.
Provider content rejection is exposed clearly without raw infrastructure data.
No automatic paid retries or Runware fallback.

Backend tests: 11 passed. App typecheck/lint and git diff check passed.
