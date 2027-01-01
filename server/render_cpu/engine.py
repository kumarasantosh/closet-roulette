"""Cloudflare Workers AI product editing; no local model or automatic retries."""
import base64
import io
import json
import os
import re
import httpx
from PIL import Image

MODEL = '@cf/black-forest-labs/flux-2-klein-4b'
REVISION = 'cloudflare-klein4b-1024-v1'
PROMPT = '''Turn this reference photo into a professional ecommerce product photograph.
Keep the exact same product, number of items, colours, proportions, texture,
stitching and existing brand logos. Keep both shoes if this is a pair.
Remove price labels, barcode tags, retail hangers, security clips and cardboard
packaging. Reconstruct only the small areas hidden by these objects.
Place the product neatly on a pure white seamless background with all edges
visible. Use soft diffused studio lighting, accurate colours, sharp realistic
material detail and a subtle contact shadow. No props, extra items, watermark,
new text or new logos. Preserve the identity of the photographed product.'''
MAX_RESPONSE = 24 * 1024 * 1024


class ProviderRejected(RuntimeError):
    def __init__(self, code):
        self.public_code = code
        super().__init__(code)


class CloudflareEditor:
    def __init__(self, transport=None):
        self.token = os.getenv('CLOUDFLARE_API_TOKEN', '')
        account = os.getenv('CLOUDFLARE_ACCOUNT_ID', '')
        if not self.token or not re.fullmatch(r'[a-fA-F0-9]{32}', account):
            raise RuntimeError('Set CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID')
        self.url = f'https://api.cloudflare.com/client/v4/accounts/{account}/ai/run/{MODEL}'
        self.transport = transport

    def generate(self, image):
        reference = image.convert('RGB').copy()
        # Cloudflare's Klein reference inputs must be smaller than 512x512.
        reference.thumbnail((511, 511), Image.Resampling.LANCZOS)
        data = io.BytesIO()
        reference.save(data, 'JPEG', quality=95)
        with httpx.Client(timeout=httpx.Timeout(180, connect=15), follow_redirects=False,
                          transport=self.transport) as client:
            with client.stream('POST', self.url,
                               headers={'Authorization': f'Bearer {self.token}'},
                               data={'prompt': PROMPT, 'width': '1024', 'height': '1024',
                                     'seed': '0'},
                               files={'input_image_0': ('product.jpg', data.getvalue(), 'image/jpeg')}) as response:
                body = bytearray()
                for chunk in response.iter_bytes():
                    body.extend(chunk)
                    if len(body) > MAX_RESPONSE:
                        raise ValueError('Provider output is too large')
        if response.status_code in (401, 403):
            raise ProviderRejected('provider_auth')
        if response.status_code == 429:
            raise ProviderRejected('provider_limit')
        payload = json.loads(body)
        if any(e.get('code') == 3030 for e in payload.get('errors', []) if isinstance(e, dict)):
            raise ProviderRejected('provider_content')
        response.raise_for_status()
        if payload.get('success') is not True or payload.get('errors'):
            raise ProviderRejected('provider_failed')
        result = payload.get('result')
        if not isinstance(result, dict) or not isinstance(result.get('image'), str):
            raise ValueError('Cloudflare did not return an image')
        output = base64.b64decode(result['image'], validate=True)
        with Image.open(io.BytesIO(output)) as generated:
            if generated.size != (1024, 1024):
                raise ValueError('Unexpected generated resolution')
            # REST response has no actual billed USD cost. Do not invent one.
            return generated.convert('RGB')
