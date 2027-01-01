# Deploy the ecommerce photo editor

This deploys the real Qwen Image Edit 2511 model, not the basic cut-out compositor.
The pipeline uploads the original photo, removes retail packaging/clutter, relights
and presents the product on white, then requires the user to compare the generated
result against the original. Generation can change or invent details; no identity
or ecommerce-quality guarantee is implied until actual GPU outputs are reviewed.

## Host prerequisites

- Linux x86-64 with Docker Engine, Compose **2.30+** (`gpus: all` support), an
  NVIDIA driver compatible with CUDA 12.8, and NVIDIA Container Toolkit.
- For the supplied unquantized BF16 model, start with **one 80 GB NVIDIA GPU**, at
  least **128 GB host RAM** and **150 GB free SSD** for images/dependencies/model
  caches. These are conservative planning estimates, not a benchmark guarantee.
  Smaller GPUs require a separately validated quantization/offload setup; this
  deployment does not claim to fit a 16/24 GB card. CPU offload is opt-in via
  `CR_EDITOR_CPU_OFFLOAD=1` and still requires a GPU and sufficient host RAM.
- A public DNS hostname pointing to the host. Allow inbound 80/443 for HTTPS.
  Do not expose 8000/8001 publicly. Keep outbound HTTPS available for model pulls.

The model is **Qwen/Qwen-Image-Edit-2511**, pinned to revision
`6f3ccc0b56e431dc6a0c2b2039706d7d26f22cb9`. Its published license is Apache-2.0:
https://huggingface.co/Qwen/Qwen-Image-Edit-2511 . Direct editor dependencies are
pinned in requirements-editor.txt. Preserve upstream license notices with builds.
The image uses PyTorch's CUDA runtime and disables model-repository remote code.

## Configure and launch

From the server/ directory in this repository, replace the example domains:

```bash
python3 scripts/configure_deployment.py \
  --domain ml.your-domain.com --origin https://your-web-app.com

docker compose --env-file .env.production \
  -f compose.yaml -f compose.gpu.yaml config --quiet

docker compose --env-file .env.production \
  -f compose.yaml -f compose.gpu.yaml up --build -d

docker compose --env-file .env.production \
  -f compose.yaml -f compose.gpu.yaml logs --tail=100 editor
```

The configuration script creates a mode-0600 `.env.production` containing
independent random app and worker tokens. It refuses to overwrite an existing
configuration and does not print tokens. The file is Git-ignored and excluded
from Docker build contexts. Do not paste it into logs or commit it.

Initial startup downloads tens of GB of weights. The editor becomes healthy
only after its model loads. The ML API waits for the editor, then loads the
segmentation/tagging models. Caddy then exposes the API over HTTPS with automatic
certificates. Model caches and jobs use separate persistent Docker volumes.

## Connect Expo Go / the app

In **Preferences → Tagging server**, set:

- Server address: `https://ml.your-domain.com`
- Token: the **CR_TOKEN** value from the private deployment configuration.

The phone never needs the private editor URL or CR_EDITOR_TOKEN. New uploads are
analysed for real attributes first, then automatically submitted for product-photo
generation. The app polls for progress and labels generated results **Product**.
It retains Cut-out and Original and requires confirmation before saving.
If the editor fails, the app reports failure; it does not label the basic layout
as a generated product photo. Without the GPU connection, the UI labels the
existing compositor **Basic** and explains that generation is not connected.

## Acceptance test on the actual GPU

Use the project's Python environment (with httpx and Pillow installed). Export
CR_TOKEN privately in your shell, then run:

```bash
python scripts/check_product_deployment.py \
  --url https://ml.your-domain.com \
  --photo /path/to/real-product.jpg --output product-photo-check.png
```

The script uploads only the specified photo, waits up to 15 minutes, validates
that a generated result was returned, saves it, and deletes the remote job. Review
this image before a release: correct pair/item count, true colours, accurate logos,
materials, shape, packaging removal, no invented details and realistic lighting.
Repeat with representative garments, footwear, dark/light fabrics and difficult
retail photos. Automated protocol tests do **not** establish visual quality.

## Runtime and privacy

- Run exactly **one editor process/replica** per job volume. SQLite is a bounded
  persistent queue, not a distributed multi-GPU scheduler. At most three jobs are
  queued/running. A full queue returns 429 instead of exhausting GPU memory.
- Jobs that were running when the container stopped are queued again after
  restart. Do not run two containers sharing the same job volume.
- Inputs are removed after processing. Outputs/terminal job records expire after
  one hour. Cancellation deletes the files; a running GPU operation may finish
  internally, but its cancelled output is discarded. Use encrypted disks and do
  not back up the job volume if photos should not persist in backups.
- The worker is private to the Docker network and requires its own bearer token.
  Both app and worker currently use shared tokens. This matches the local-first
  single-owner app; add per-user auth, ownership and quotas before a multi-user
  public release. Add request/abuse limits at your hosting gateway as needed.
- Access logs on the GPU worker are disabled; do not enable request-body logging.
- Monitor GPU memory, disk space, queue depth and latency. The mobile polling
  deadline is 15 minutes; proxy requests themselves stay short.
- `docker compose ... down` preserves data/model volumes. Avoid `down -v` unless
  you intentionally want to erase cached models and queued/results data.

## Verification status

Queue persistence/recovery, cancellation, expiry, auth, input bounds, gateway
forwarding, generated-result metadata and failure behavior have local tests with
a fake editor. The model revision was verified against Hugging Face. The full
Qwen weights are not downloaded on the 16 GB development Mac; no paid service
or substitute model is used to claim a result. Docker/CUDA build, real Qwen
inference, latency and image quality must be verified on the target GPU host
using the acceptance test above before production use.
