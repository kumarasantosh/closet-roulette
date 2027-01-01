"""Authenticated gateway to a private GPU editor; no arbitrary client-supplied URLs."""
import os
import re
import httpx
from fastapi import HTTPException


def configured():
    return bool(os.getenv('CR_EDITOR_URL') and os.getenv('CR_EDITOR_TOKEN'))


async def request(method: str, job_id=None, data: bytes | None = None):
    if not configured():
        raise HTTPException(503, 'Ecommerce photo generation is not connected. Connect the GPU editor on your server.')
    if job_id is not None and not re.fullmatch(r'[a-f0-9]{32}', job_id):
        raise HTTPException(404, 'Photo job not found')
    url = os.environ['CR_EDITOR_URL'].rstrip('/') + '/jobs' + (f'/{job_id}' if job_id else '')
    try:
        async with httpx.AsyncClient(timeout=30, follow_redirects=False) as client:
            response = await client.request(method, url, headers={'Authorization': f"Bearer {os.environ['CR_EDITOR_TOKEN']}"},
                                            files={'file': ('product.png', data, 'application/octet-stream')} if data is not None else None)
        if response.status_code in (404, 413, 422, 429):
            raise HTTPException(response.status_code, {404: 'Photo job expired. Please retry.', 413: 'Image too large.',
                                422: 'Choose a clear product photo.', 429: 'The photo editor is busy. Please retry shortly.'}[response.status_code])
        if response.status_code not in (200, 202):
            raise HTTPException(503, 'The product photo editor is unavailable. Please retry later.')
        result = response.json()
        if not isinstance(result, dict) or result.get('status') not in {'queued', 'running', 'ready', 'failed', 'cancelled'}:
            raise ValueError('Invalid editor response')
        return result
    except (httpx.HTTPError, ValueError) as error:
        raise HTTPException(503, 'Couldn’t reach the product photo editor. Please retry later.') from error
