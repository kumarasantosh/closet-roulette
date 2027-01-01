import base64
import hmac
import os
from contextlib import asynccontextmanager
from fastapi import Depends, FastAPI, File, Header, HTTPException, UploadFile
from PIL import Image
from app.imaging import load_rgba
from .engine import MODEL, REVISION, QwenEditor
from .jobs import Jobs, QueueFull

MAX_BYTES = 12 * 1024 * 1024


def create_app(engine=None, root=None):
    @asynccontextmanager
    async def lifespan(app):
        if not os.getenv('CR_EDITOR_TOKEN'):
            raise RuntimeError('CR_EDITOR_TOKEN is required')
        app.state.jobs = Jobs(root or os.getenv('CR_EDITOR_DATA', '/data'), engine or QwenEditor())
        app.state.jobs.thread.start()
        yield
        app.state.jobs.close()

    app = FastAPI(title='Closet Ecommerce Photo Editor', lifespan=lifespan)

    def auth(authorization: str | None = Header(default=None)):
        token = os.getenv('CR_EDITOR_TOKEN', '')
        if not token or not hmac.compare_digest(authorization or '', f'Bearer {token}'):
            raise HTTPException(401, 'unauthorised')

    @app.get('/health')
    def health():
        return {'ready': hasattr(app.state, 'jobs') and app.state.jobs.thread.is_alive(), 'model': MODEL, 'revision': REVISION}

    @app.post('/jobs', dependencies=[Depends(auth)], status_code=202)
    async def create(file: UploadFile = File(...)):
        data = await file.read(MAX_BYTES + 1)
        if len(data) > MAX_BYTES:
            raise HTTPException(413, 'image too large')
        try:
            image = load_rgba(data)
            background = Image.new('RGB', image.size, 'white')
            background.paste(image, mask=image.getchannel('A'))
            image = background
            if min(image.size) < 256:
                raise ValueError('small image')
        except (OSError, ValueError, Image.DecompressionBombError) as error:
            raise HTTPException(422, 'Upload a clear JPEG, PNG, WebP or HEIC product photo, at least 256px.') from error
        try:
            return app.state.jobs.submit(image)
        except QueueFull:
            raise HTTPException(429, 'The product photo queue is full. Please retry shortly.', headers={'Retry-After': '15'})

    @app.get('/jobs/{job_id}', dependencies=[Depends(auth)])
    def get(job_id: str):
        try:
            result = app.state.jobs.get(job_id)
            if result['status'] == 'ready':
                result.update(image_png=base64.b64encode(app.state.jobs.path(job_id, 'output').read_bytes()).decode(),
                              model=MODEL, revision=REVISION, generated=True, review_required=True)
            if result['status'] == 'failed':
                result['error'] = 'Product photo generation failed. Please retry.'
            return result
        except (KeyError, FileNotFoundError):
            raise HTTPException(404, 'This photo job expired or is unavailable. Please retry.')

    @app.delete('/jobs/{job_id}', dependencies=[Depends(auth)])
    def cancel(job_id: str):
        try:
            app.state.jobs.cancel(job_id)
            return {'id': job_id, 'status': 'cancelled'}
        except KeyError:
            raise HTTPException(404, 'Photo job not found')

    return app


app = create_app()
