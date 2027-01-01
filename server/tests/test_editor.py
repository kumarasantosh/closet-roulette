"""Protocol/queue tests use a fake engine; they do not validate Qwen image quality."""
import base64
import io
import time
import pytest
from PIL import Image
from fastapi.testclient import TestClient
from editor.api import create_app
from editor.jobs import Jobs, QueueFull


class FakeEditor:
    def generate(self, image):
        return Image.new('RGB', (1024, 1024), 'blue')


def photo():
    data = io.BytesIO()
    Image.new('RGB', (512, 512), 'red').save(data, 'PNG')
    return data.getvalue()


def test_persistent_queue_recovers_running_job_and_expires_files(tmp_path):
    jobs = Jobs(str(tmp_path), FakeEditor(), ttl=1)
    job = jobs.submit(Image.new('RGB', (512, 512), 'red'))
    with jobs.db() as db:
        db.execute("UPDATE jobs SET status='running' WHERE id=?", (job['id'],))
    recovered = Jobs(str(tmp_path), FakeEditor(), ttl=1)
    assert recovered.get(job['id'])['status'] == 'queued'
    assert recovered.process_next()
    assert recovered.get(job['id'])['status'] == 'ready'
    assert not recovered.path(job['id'], 'input').exists()
    assert recovered.path(job['id'], 'output').exists()
    with recovered.db() as db:
        db.execute('UPDATE jobs SET updated=0 WHERE id=?', (job['id'],))
    recovered.cleanup()
    assert not recovered.path(job['id'], 'output').exists()
    with pytest.raises(KeyError):
        recovered.get(job['id'])


def test_queue_is_bounded_and_cancellation_deletes_input(tmp_path):
    jobs = Jobs(str(tmp_path), FakeEditor(), capacity=1)
    job = jobs.submit(Image.new('RGB', (512, 512), 'red'))
    with pytest.raises(QueueFull):
        jobs.submit(Image.new('RGB', (512, 512), 'green'))
    jobs.cancel(job['id'])
    assert not jobs.path(job['id'], 'input').exists()
    assert jobs.get(job['id'])['status'] == 'cancelled'
    assert not jobs.process_next()
    with pytest.raises(KeyError):
        jobs.get('../../secret')


def test_worker_auth_upload_poll_and_review_metadata(monkeypatch, tmp_path):
    monkeypatch.setenv('CR_EDITOR_TOKEN', 'private-worker-token')
    headers = {'Authorization': 'Bearer private-worker-token'}
    with TestClient(create_app(FakeEditor(), str(tmp_path))) as client:
        assert client.get('/health').json()['ready']
        assert client.post('/jobs', files={'file': ('item.png', photo())}).status_code == 401
        assert client.post('/jobs', files={'file': ('item.png', b'garbage')}, headers=headers).status_code == 422
        response = client.post('/jobs', files={'file': ('item.png', photo())}, headers=headers)
        assert response.status_code == 202
        job_id = response.json()['id']
        for _ in range(300):
            result = client.get(f'/jobs/{job_id}', headers=headers).json()
            if result['status'] == 'ready':
                break
            time.sleep(.01)
        assert result['status'] == 'ready'
        assert result['generated'] and result['review_required']
        assert result['model'] == 'Qwen/Qwen-Image-Edit-2511'
        assert len(result['revision']) == 40
        assert Image.open(io.BytesIO(base64.b64decode(result['image_png']))).size == (1024, 1024)
        assert client.delete(f'/jobs/{job_id}', headers=headers).status_code == 200
        assert 'image_png' not in client.get(f'/jobs/{job_id}', headers=headers).json()


def test_failed_generation_never_returns_basic_layout(tmp_path):
    class BrokenEditor:
        def generate(self, image):
            raise RuntimeError('private infrastructure information')
    jobs = Jobs(str(tmp_path), BrokenEditor())
    job = jobs.submit(Image.new('RGB', (512, 512), 'red'))
    jobs.process_next()
    assert jobs.get(job['id'])['status'] == 'failed'
    assert not jobs.path(job['id'], 'output').exists()
    assert not jobs.path(job['id'], 'input').exists()


def test_gateway_disabled_and_token_protected(monkeypatch):
    from app.main import app
    monkeypatch.delenv('CR_EDITOR_URL', raising=False)
    monkeypatch.delenv('CR_EDITOR_TOKEN', raising=False)
    monkeypatch.setenv('CR_TOKEN', 'app-token')
    client = TestClient(app)
    assert client.post('/v1/product-photos', files={'file': ('item.png', photo())}).status_code == 401
    result = client.post('/v1/product-photos', files={'file': ('item.png', photo())}, headers={'Authorization': 'Bearer app-token'})
    assert result.status_code == 503
    assert 'not connected' in result.json()['detail']


def test_gateway_forwards_only_to_configured_worker(monkeypatch):
    import httpx
    from app import product_photos
    from app.main import app
    monkeypatch.setenv('CR_EDITOR_URL', 'http://private-worker:8001')
    monkeypatch.setenv('CR_EDITOR_TOKEN', 'worker-secret')
    monkeypatch.setenv('CR_TOKEN', 'app-secret')
    seen = []
    def worker(request):
        seen.append((str(request.url), request.headers.get('Authorization')))
        return httpx.Response(202, json={'id': 'a' * 32, 'status': 'queued'})
    real_client = httpx.AsyncClient
    monkeypatch.setattr(product_photos.httpx, 'AsyncClient', lambda **kwargs: real_client(**kwargs, transport=httpx.MockTransport(worker)))
    result = TestClient(app).post('/v1/product-photos', files={'file': ('item.png', photo())}, headers={'Authorization': 'Bearer app-secret'})
    assert result.status_code == 202
    assert seen == [('http://private-worker:8001/jobs', 'Bearer worker-secret')]


def test_private_configuration_generator_does_not_print_or_overwrite_tokens(tmp_path):
    import subprocess
    import sys
    from pathlib import Path
    script = Path(__file__).resolve().parents[1] / 'scripts' / 'configure_deployment.py'
    target = tmp_path / 'scripts' / 'configure_deployment.py'
    target.parent.mkdir()
    target.write_text(script.read_text())
    cmd = [sys.executable, str(target), '--domain', 'ml.example.com', '--origin', 'https://app.example.com']
    result = subprocess.run(cmd, capture_output=True, text=True)
    assert result.returncode == 0
    config = tmp_path / '.env.production'
    values = dict(line.split('=', 1) for line in config.read_text().splitlines())
    assert values['CR_TOKEN'] != values['CR_EDITOR_TOKEN']
    assert len(values['CR_TOKEN']) >= 48
    assert values['CR_TOKEN'] not in result.stdout and values['CR_EDITOR_TOKEN'] not in result.stdout
    assert config.stat().st_mode & 0o777 == 0o600
    again = subprocess.run(cmd, capture_output=True, text=True)
    assert again.returncode != 0
    assert config.read_text().split('CR_TOKEN=')[1].splitlines()[0] == values['CR_TOKEN']
