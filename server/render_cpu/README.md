# Closet product photo editor — Cloudflare Workers AI

Lightweight authenticated Render API backed exclusively by Cloudflare's
`@cf/black-forest-labs/flux-2-klein-4b`. No Runware fallback, GPU, model download,
torch or OpenVINO. The legacy folder name is retained; Docker copies only the
active service files.

## Setup

1. Create/sign in to https://dash.cloudflare.com/ and enable Workers AI.
2. Obtain your account ID and create an API token scoped to the intended account
   with Workers AI access. Keep it private; never add it to Expo public variables.
3. Add private Render environment variables `CLOUDFLARE_ACCOUNT_ID`,
   `CLOUDFLARE_API_TOKEN`, and retain the existing `CR_EDITOR_TOKEN`.
   Remove the unused `RUNWARE_API_KEY` from Render after switching.
4. Docker web service, health path `/health`, no persistent disk required.
   Free Render can sleep; the previously authorized $7 instance avoids that.
5. Open the service URL, enter the editor token and compare one real product
   before enabling generation for users. The live sandals test reached Cloudflare but was rejected with content
   error 3030; no output quality has been verified.

The REST request sends one binary `input_image_0` reference as multipart form
with prompt, seed, width and height. Reference is bounded at 511px because
Cloudflare documents inputs smaller than 512x512. Output is exactly 1024x1024;
smaller images are rejected, not upscaled. Inference is fixed at four steps.
The reduced reference can limit logo/fabric detail. Always review exact product
identity, pair count, colours, shape and logos before saving generated photos.

## Cost and limits

Cloudflare documents 10,000 free neurons daily, shared with other Workers AI
usage. Klein 4B is listed at 5.37 neurons per input 512px tile and 26.05 per
output tile. One reference tile plus four output tiles is approximately 109.57
neurons: about 91 such edits per day if no other usage and billing matches that
calculation. This is an estimate, not a quota guarantee.

The corresponding published list rate is $0.001207 per edit ($1.207/1,000)
before the free allowance, paid plan fees, tax and FX. Exceeding the free
allowance requires Workers Paid; do not upgrade without checking its base fee.
The REST response has no actual billed USD amount, so `cost_usd` stays null.
Check the Cloudflare dashboard for actual billing. No automatic POST retries;
timeouts must be investigated before resubmitting. Cancellation cannot reverse
provider usage. A restart marks interrupted jobs failed rather than rebilling.

## Existing ML pipeline

Set `CR_EDITOR_URL` to this service's HTTPS URL and `CR_EDITOR_TOKEN` to the
same private token on the existing ML server. Phone clients do not receive
Cloudflare credentials. This service edits photos only; attribute/segmentation
models remain on their existing server and do not fit this 512MB service.

POST `/jobs`, GET `/jobs/{id}`, DELETE `/jobs/{id}` preserve the existing
protocol. Queue capacity is one. Input files are removed after processing;
terminal results expire after one hour. Ephemeral Render storage loses jobs on
redeploy. Do not redeploy while a generation is running. Uploaded photo content
is sent to Cloudflare; metadata is stripped before submission. Provider data
processing terms apply. No uploaded bodies or tokens are logged.

## Verification

Mocked tests cover multipart editing, reference bounds, output validation,
auth, safe errors, timeout/no retries and restart handling. Live access was verified, but the sandals photo returned error 3030 (output
flagged). Quality and billing remain unverified until a successful real test.

- https://developers.cloudflare.com/changelog/post/2026-01-15-flux-2-klein-4b-workers-ai/
- https://developers.cloudflare.com/workers-ai/platform/pricing/
