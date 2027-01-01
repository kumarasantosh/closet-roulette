"""Authenticated Render product-photo service; one process and one job at a time."""
import base64
import hmac
import io
import logging
import os
import resource
import threading
from contextlib import asynccontextmanager
from fastapi import Depends, FastAPI, File, Header, HTTPException, UploadFile
from fastapi.responses import HTMLResponse
from PIL import Image, ImageOps, UnidentifiedImageError
from pillow_heif import register_heif_opener
from engine import MODEL, REVISION, CloudflareEditor
from jobs import Jobs, QueueFull

register_heif_opener()
MAX_BYTES = 12 * 1024 * 1024


def read_photo(data):
    with Image.open(io.BytesIO(data)) as original:
        if original.width * original.height > 25_000_000 or min(original.size) < 256:
            raise ValueError('Invalid dimensions')
        rgba = ImageOps.exif_transpose(original).convert('RGBA')
        rgba.thumbnail((2048, 2048))
        rgb = Image.new('RGB', rgba.size, 'white')
        rgb.paste(rgba, mask=rgba.getchannel('A'))
        # Build a fresh image: uploaded EXIF, GPS and ICC metadata aren't retained.
        return rgb


def create_app(engine_factory=CloudflareEditor, root=None):
    @asynccontextmanager
    async def lifespan(app):
        if not os.getenv('CR_EDITOR_TOKEN'):
            raise RuntimeError('Set CR_EDITOR_TOKEN before starting')
        app.state.phase = 'loading'
        app.state.jobs = None
        stopped = threading.Event()

        def load():
            try:
                engine = engine_factory()
                if stopped.is_set():
                    return
                jobs = Jobs(root or os.getenv('CR_EDITOR_DATA', '/data/jobs'),
                            engine, capacity=1, recover_running=False)
                app.state.jobs = jobs
                jobs.thread.start()
                app.state.phase = 'ready'
            except Exception as error:
                logging.getLogger('closet.cpu').error('Photo editor startup failed (%s)', type(error).__name__)
                app.state.phase = 'failed'

        loader = threading.Thread(target=load, daemon=True)
        loader.start()
        yield
        stopped.set()
        loader.join(timeout=5)
        if app.state.jobs:
            app.state.jobs.close()

    app = FastAPI(title='Closet Product Photo Editor', lifespan=lifespan)

    def auth(authorization: str | None = Header(default=None)):
        token = os.getenv('CR_EDITOR_TOKEN', '')
        if not token or not hmac.compare_digest(authorization or '', f'Bearer {token}'):
            raise HTTPException(401, 'Unauthorised')

    def jobs():
        if app.state.phase != 'ready' or not app.state.jobs or not app.state.jobs.thread.is_alive():
            raise HTTPException(503, 'Photo editor is loading or unavailable. Check /health.',
                                headers={'Retry-After': '30'})
        return app.state.jobs

    @app.get('/health')
    def health():
        return {'status': app.state.phase, 'ready': app.state.phase == 'ready',
                'model': MODEL, 'revision': REVISION, 'device': 'hosted API',
                'peak_rss_mib': round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024, 1)}

    @app.get('/', response_class=HTMLResponse)
    def index():
        return PAGE

    @app.post('/jobs', status_code=202, dependencies=[Depends(auth)])
    async def submit(file: UploadFile = File(...)):
        queue = jobs()
        data = await file.read(MAX_BYTES + 1)
        if len(data) > MAX_BYTES:
            raise HTTPException(413, 'Photo must be below 12 MB')
        try:
            image = read_photo(data)
        except (OSError, ValueError, UnidentifiedImageError, Image.DecompressionBombError):
            raise HTTPException(422, 'Choose a clear JPEG, PNG, WebP or HEIC photo, at least 256px and below 25 megapixels.')
        try:
            return queue.submit(image)
        except QueueFull:
            raise HTTPException(429, 'One photo is already processing. Please wait.',
                                headers={'Retry-After': '30'})

    @app.get('/jobs/{job_id}', dependencies=[Depends(auth)])
    def get(job_id: str):
        queue = jobs()
        try:
            result = queue.get(job_id)
            if result['status'] == 'ready':
                result.update(image_png=base64.b64encode(queue.path(job_id, 'output').read_bytes()).decode(),
                              model=MODEL, revision=REVISION, generated=True, review_required=True)
            if result['status'] == 'failed':
                result['error'] = {
                    'provider_content': 'Cloudflare flagged this photo or its generated result. Choose another product photo.',
                    'provider_auth': 'Cloudflare access failed. Check the server API token and Workers AI permissions.',
                    'provider_limit': 'Cloudflare usage or rate limit reached. Please try later.',
                }.get(result.get('error_code'), 'Photo generation failed. Check the Cloudflare connection.')
            return result
        except (KeyError, FileNotFoundError):
            raise HTTPException(404, 'Photo job expired or unavailable')

    @app.delete('/jobs/{job_id}', dependencies=[Depends(auth)])
    def cancel(job_id: str):
        try:
            jobs().cancel(job_id)
            return {'id': job_id, 'status': 'cancelled'}
        except KeyError:
            raise HTTPException(404, 'Photo job unavailable')

    return app


PAGE = '''<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Closet Product Photo Test</title>
<style>body{font:16px system-ui;max-width:980px;margin:40px auto;padding:20px;background:#faf9f6;color:#191919}button{background:#ffcc19;border:0;padding:15px;border-radius:12px;cursor:pointer}input{padding:12px;max-width:100%;box-sizing:border-box}section{display:flex;gap:20px;flex-wrap:wrap}figure{flex:1;min-width:260px;margin:20px 0}img{width:100%;border-radius:16px}label{display:block;margin:20px 0}p{line-height:1.5}#download{display:none}</style>
<h1>Product photo test</h1><p>FLUX.2 Klein 4B · Cloudflare Workers AI · 1024 × 1024</p>
<p>This test is for comparing quality. Check the product's colours, shape, materials, logos and item count before using the result.</p>
<form id="form"><label>Editor token <input id="token" type="password" autocomplete="off" required></label>
<label>Product photo <input id="file" type="file" accept="image/*,.heic,.heif" required></label>
<button id="run">Generate product photo</button></form><p role="status" id="status">Checking photo editor…</p>
<section><figure><figcaption>Original</figcaption><img id="original" alt="Original product photo"></figure>
<figure><figcaption>Generated — review required</figcaption><img id="result" alt="Generated product photo"><a id="download" download="product-photo.png">Download result</a></figure></section>
<script>
const status=document.querySelector('#status'),run=document.querySelector('#run');
let originalURL;
async function health(){try{const h=await(await fetch('/health')).json();status.textContent=`Photo editor: ${h.status}.`;run.disabled=!h.ready;if(!h.ready)setTimeout(health,10000)}catch{status.textContent='Unable to reach photo server.'}}
health();
document.querySelector('#form').onsubmit=async(e)=>{e.preventDefault();run.disabled=true;
const headers={Authorization:'Bearer '+document.querySelector('#token').value};
const f=document.querySelector('#file').files[0];if(originalURL)URL.revokeObjectURL(originalURL);originalURL=URL.createObjectURL(f);document.querySelector('#original').src=originalURL;
document.querySelector('#result').removeAttribute('src');document.querySelector('#download').style.display='none';
let job;const start=Date.now();
async function request(url,options={}){const r=await fetch(url,{...options,headers,signal:AbortSignal.timeout(35000)});const d=await r.json();if(!r.ok)throw Error(d.detail||'Request failed');return d}
try{const body=new FormData();body.append('file',f);job=await request('/jobs',{method:'POST',body});
while(true){status.textContent=`${job.status} · ${Math.round((Date.now()-start)/1000)} seconds`;await new Promise(r=>setTimeout(r,3000));job=await request('/jobs/'+job.id);
if(job.status==='ready'){const url='data:image/png;base64,'+job.image_png;document.querySelector('#result').src=url;const a=document.querySelector('#download');a.href=url;a.style.display='block';status.textContent=`Finished in ${Math.round((Date.now()-start)/1000)} seconds. Generation cost: ${job.cost_usd == null ? 'unavailable' : '$'+job.cost_usd.toFixed(6)}. Compare with the original before using.`;break}
if(['failed','cancelled'].includes(job.status))throw Error(job.error||'Generation stopped');
if(Date.now()-start>1800000)throw Error('Photo processing timed out. Check the server before submitting again.');}
}catch(error){status.textContent=error.message}finally{if(job?.id)fetch('/jobs/'+job.id,{method:'DELETE',headers}).catch(()=>{});run.disabled=false;}};
</script></html>'''

app = create_app()

if __name__ == '__main__':
    import uvicorn
    uvicorn.run(app, host='0.0.0.0', port=int(os.getenv('PORT', '10000')), access_log=False)
