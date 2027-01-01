# Closet Roulette server

The ML half of the spec (§9): quality gate, garment parsing, sticker cut-out,
FashionSigLIP embeddings, calibrated tags (category / pattern / style), garment-only
colours, warmth, and search. No LLMs. The app stays local-first: it owns the closet
and the outfit engine, and calls this server only when adding clothes or searching.

## Run

```bash
cd server
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Then in the app: **Me → Tagging server**, enter `http://<your-mac-ip>:8000`, tap *Test*.

| Env | Meaning |
|---|---|
| `CR_MODELS=off` | Skip all models (colours, quality gate and rule search still work) |
| `CR_ALLOW_REMOTE_CODE=1` | Enable BiRefNet cut-outs. Its Hugging Face repo runs custom code, so it is opt-in |
| `CR_BIREFNET` | `ZhengPeng7/BiRefNet_lite` (default, faster) or `ZhengPeng7/BiRefNet` |
| `CR_TOKEN` | Require `Authorization: Bearer <token>` |

First start downloads the models from Hugging Face (SigLIP ≈ 0.8 GB, SegFormer ≈ 0.1 GB,
BiRefNet-lite ≈ 0.2 GB). Apple Silicon uses MPS, NVIDIA uses CUDA (fp16).

## API

| Route | |
|---|---|
| `GET /health` | which models are loaded |
| `POST /v1/analyze` | multipart `file`, optional `memory` (JSON list of your confirmed items with embeddings, for kNN votes), `cutout` → quality issues, slot, top-3 tags with confidence policy (`solid` ≥ 0.85, `suggest` ≥ 0.5, `ask`), colours, warmth, 768-d embedding, cut-out PNG (base64) |
| `POST /v1/search` | `{q, items:[{id, category, colors, pattern, style, embedding?}]}` → ranked ids; rule filters first, SigLIP semantic second |
| `POST /v1/embed-text` | `{texts}` → embeddings |

## Better tags

`python scripts/train_probes.py` (needs `pip install datasets`) trains linear probes on
frozen embeddings of `ashraq/fashion-product-images-small` and fits temperature
calibration. The server loads `artifacts/*.npz` + `calibration.json` automatically.

## Tests

```bash
pip install -r requirements-dev.txt
CR_MODELS=off pytest -q
```

## Not in this edition (spec §11/§12 multi-user stack)

Postgres + pgvector, R2 storage, Redis/arq queue, JWT auth, the 03:00 pre-spin cron,
LightGBM ranker, GroundingDINO + SAM 2 multi-item split and selfie logging, and the
server-side recap video. The app's on-device engine covers the single-user case.

## Photo capture workflow (October 2026)

From the project root:

```bash
npm run ml:setup
npm run ml:warmup
npm run ml:start
```

The isolated runtime is in `server/.venv`. Warmup downloads the public FashionSigLIP
and SegFormer weights once. No model-repository custom code is required: SegFormer
provides a garment mask/transparent PNG when BiRefNet is disabled. Health checks
are lightweight and report models loaded in the current server process.

The local app uses `EXPO_PUBLIC_ML_SERVER_URL` (see `.env.example`); Settings →
Tagging server can override it. Web preview uses `http://localhost:8000`. During
native LAN development, the app substitutes the Expo development Mac's LAN host
for localhost. Keep the phone and Mac on the same network. The development server
binds port 8000 on the Mac's interfaces; use a hosted HTTPS URL for production.
Web origins default to localhost/127.0.0.1 on port 8090; set comma-separated
`CR_ALLOWED_ORIGINS` for another web preview address.

`POST /v1/analyze` now returns `status`:

- `needs_retake`: blur, exposure, low resolution, garment too small/missing or a
  non-clothing subject. The app shows the reasons and retake/replacement actions;
  saving is disabled. Basic quality checks happen before model inference.
- `unavailable`: the models/background-removal stage did not complete. The app
  offers retry and connection settings, with no misleading save success.
- `ready`: a cut-out and attribute suggestions are available. The user reviews
  uncertain type/colour/pattern/style suggestions before saving to the local closet.

JPEG, PNG, WebP and HEIC/HEIF are accepted. Uploads are bounded to 12 MiB and 25
million pixels, oriented correctly and resized to at most 2048 px before inference.
The app preserves the original and the resulting cut-out; the server does not keep
an upload library. Model confidence is provisional without a calibrated dataset.

Validation: model-free contract tests cover rejected photos, transparent-mask
fallbacks, attributes, disabled-model behavior and CORS. A real `shirt.jpg` inference
also returned a transparent cut-out and clothing attributes; category, pattern and
style required review rather than being treated as confident facts.

### Expo Go uploads

SDK 57 photo uploads use an `expo-file-system` File with `expo/fetch`. The older
URI-only multipart object is rejected by the native serializer before any request
reaches the server, even when `/health` works. `npm test` exercises this regression
against the installed Expo serializer. Set `ML_UPLOAD_TEST_URL` when running
`scripts/test-photo-upload.mjs` to also verify the real analysis endpoint.

### Product photos and false “Move closer” warnings

Low human-parser coverage is no longer treated as poor photo quality. That parser
can mistake sandal straps for tops and miss standalone shoes entirely. The server
now identifies the product with FashionSigLIP before choosing a semantic CLIPSeg
prompt, refines the foreground boundary, and keeps the opaque object interior.
Semantic probabilities are not written directly as transparency, which previously
risked fading coloured soles. No human-parser slot can exclude footwear categories.
General BiRefNet ONNX matting is available as a fallback via `rembg`; it does not
execute Hugging Face repository code. `CR_FOREGROUND_MODEL` defaults to
`birefnet-general-lite`. Human parsing is the final fallback.

Only actual image checks (blur, exposure, resolution) request a clearer photo.
Extraction failures use a distinct background-removal error. The review screen
lets the user compare Cut-out and Original, save the selected version explicitly,
and recheck a photo. Both original and processed image URIs are retained.

The photo area of the reported sandals screenshot was tested locally: it passes,
suggests sandals with pink/green as the first colours, and retains both soles.
Packaging attached to the item can remain; check the preview before saving.

## Studio product photos (same photographed item)

`POST /v1/analyze` now returns `studio_png` as well as `cutout_png`. The default
app preview/save is **Studio**, with **Cut-out** and **Original** alternatives.
Older servers remain compatible: the app falls back to the transparent cut-out.

Deployment pipeline (`CR_SEGMENTATION=product`): FashionSigLIP identification →
SAM2 whole-product segmentation + BiRefNet foreground ensemble → boundary
refinement → product crop → 1024×1024
catalogue framing, neutral background and a soft surface shadow. Attribute and
colour inference use the source/masked product, not the studio backdrop.

The studio renderer is deterministic Pillow code, not a new generative model.
Product colours, branding, texture, orientation and aspect ratio are preserved
apart from resampling. No paid image API, diffusion weights or GPU is required.
For local testing with the deployment models use `CR_SEGMENTATION=product npm run ml:start`.
This improves presentation; it does not recover hidden pixels, remove attached
price tags, correct perspective, or recreate studio lighting on the product.
Mask quality still determines which objects/packaging are included. Check the
preview. Capture the item without tags/hangers for a clean catalogue result.

Sources/license notices to retain with a distribution:
- FashionSigLIP: https://huggingface.co/Marqo/marqo-fashionSigLIP (Apache-2.0).
- SAM2.1: https://huggingface.co/facebook/sam2.1-hiera-small (Apache-2.0).
- The legacy development mode still supports CLIPSeg/human parsing. CLIPSeg’s
  MIT source license explicitly excludes its model weights. The supplied
  `CR_SEGMENTATION=product` deployment preset never uses those weights or the
  legacy human parser. Group-photo person selection is a development feature;
  production product mode expects one item or pair of shoes per upload.
- BiRefNet: https://github.com/ZhengPeng7/BiRefNet (MIT).
- rembg/Pillow/PyTorch and other dependencies retain their own license notices.

### Self-hosting with Docker

On a Linux host with Docker Compose:

```bash
cd server
export CR_TOKEN='replace-with-a-long-random-private-token'
export CR_ALLOWED_ORIGINS='https://your-web-app.example'
docker compose up --build -d
docker compose logs -f ml
```

The CPU container loads the required public models before binding the API. The
initial run downloads weights; the named volume retains them over restarts.
There is one worker to avoid loading several model copies. A model-load failure
stops startup instead of serving successful-looking incomplete images. No user
photo library is written by the server. Keep swap disabled or encrypted and
configure infrastructure logs so they do not store request bodies/tokens.

Put an HTTPS reverse proxy in front of `127.0.0.1:8000`, allow up to 12 MiB
uploads and at least 180 seconds for a cold analysis request. Add request rate
limits at the proxy. In the phone app set **Tagging server** to that HTTPS URL
and enter the matching token. Do not put CR_TOKEN in an EXPO_PUBLIC variable.

Start capacity planning around 4 vCPU / 8 GiB RAM and benchmark your actual
batch/latency requirements before production rollout. This is a starting estimate,
not a measured deployment guarantee. GPU hosting is optional for faster model
inference; the supplied image intentionally uses CPU PyTorch. Requirements retain
version ranges; freeze and audit a Linux build before releasing it as a stable
production artifact. The Docker build needs verification on the deployment host
when Docker is unavailable on the development Mac.

## Generative ecommerce photography

For real lighting enhancement and retail packaging removal, use the separate
Qwen Image Edit GPU worker: see [DEPLOY_ECOMMERCE.md](DEPLOY_ECOMMERCE.md).
`compose.yaml` alone supplies basic segmentation/framing only. Merge
`compose.gpu.yaml` for the GPU editor and HTTPS gateway. `/v1/product-photos`
creates a persisted job; GET/DELETE `/v1/product-photos/{id}` polls/cancels it.
The app automatically generates after tagging when the worker is configured,
labels the result Product, and requires comparison with Original. The former
non-generative Studio option is labelled Basic. No automatic quality/identity
guarantee is made for generative edits; actual GPU acceptance testing is required.

### Caption text cleanup on upload

`POST /v1/analyze` receives the original image and automatically runs
Tesseract OCR plus localized CPU LaMa repair before segmentation and tagging.
The initial detector targets bright promotional overlays with cues such as
“Download”, “Subscribe” or “Swipe”; it does not remove all text or ordinary
branding. It reconstructs only masked caption pixels, leaving every other
source RGB pixel unchanged. Cropped garment areas are not invented.
Segmentation remains automatic and may require another photo; the earlier
jeans example's hand-reviewed silhouette is not an automatic feature.

Install Tesseract (`brew install tesseract` locally; included in the ML Dockerfile).
Pre-provision `lama.pt` with `CR_LAMA_MODEL_PATH`, or cache the pinned
`JosephCatrambone/big-lama-torchscript` revision
`7dfbdc6dc27602d370909e8688f8f84404a1f995` using the setup script below.
Never fetch model weights during an upload. Use `CR_TEXT_CLEANUP=off` to disable
this stage explicitly. Missing OCR/model dependencies produce an actionable
503 rather than claiming text was removed. Large edit masks are rejected.

Run `python scripts/setup_text_cleanup.py` from `server/` before enabling.
This stage runs on the full ML backend, not the 512MB Render Cloudflare proxy.
CPU LaMa/PyTorch needs substantially more memory; do not deploy it to that
small service or silently upgrade the user's plan. The phone sends no model or
provider credentials. The API returns `text_cleanup` metadata and the app
requires review after repair. It keeps the original photo for comparison.
