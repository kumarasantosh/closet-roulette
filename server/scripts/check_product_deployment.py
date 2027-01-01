"""Run against the real deployed GPU stack and save its output for visual approval.

CR_TOKEN must be set locally. This sends the specified product photo to --url.
"""
import argparse
import base64
import os
import time
from pathlib import Path
import httpx
from PIL import Image
import io

parser = argparse.ArgumentParser()
parser.add_argument('--url', required=True, help='Your deployed HTTPS ML URL')
parser.add_argument('--photo', required=True)
parser.add_argument('--output', default='product-photo-check.png')
args = parser.parse_args()
if not args.url.startswith('https://'):
    raise SystemExit('Use your HTTPS deployment URL.')
if not os.getenv('CR_TOKEN'):
    raise SystemExit('Set CR_TOKEN locally first. It is never printed.')
source = Path(args.photo)
if source.stat().st_size > 12 * 1024 * 1024:
    raise SystemExit('Photo must be at most 12 MiB.')
with httpx.Client(base_url=args.url.rstrip('/'), headers={'Authorization': f"Bearer {os.environ['CR_TOKEN']}"}, timeout=40) as client:
    health = client.get('/health'); health.raise_for_status()
    if not health.json().get('product_photo_available'):
        raise SystemExit('GPU editor is not connected to this ML server.')
    with source.open('rb') as file:
        response = client.post('/v1/product-photos', files={'file': (source.name, file)})
    response.raise_for_status()
    job = response.json()
    deadline = time.monotonic() + 900
    while job['status'] in ('queued', 'running'):
        if time.monotonic() > deadline:
            client.delete('/v1/product-photos/' + job['id'])
            raise SystemExit('Generation timed out. Job cancelled.')
        time.sleep(2)
        response = client.get('/v1/product-photos/' + job['id']); response.raise_for_status()
        job = response.json()
    if job['status'] != 'ready' or not job.get('generated') or not job.get('review_required'):
        raise SystemExit('No valid generated result. Check editor service logs and GPU memory.')
    data = base64.b64decode(job['image_png'], validate=True)
    image = Image.open(io.BytesIO(data)); image.verify()
    Path(args.output).write_bytes(data)
    print(f'Generated result saved to {args.output}. Compare colours, logos, shape, pair count and materials with the original before accepting it.')
    client.delete('/v1/product-photos/' + job['id']).raise_for_status()
