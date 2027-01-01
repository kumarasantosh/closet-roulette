"""Protocol tests only. Real CPU performance and output quality require Render."""
import base64
import io
import time
from fastapi.testclient import TestClient
from PIL import Image
from app import create_app


class FakeEditor:
    def generate(self, image):
        return Image.new('RGB', (1024, 1024), 'green')


def photo():
    out = io.BytesIO()
    Image.new('RGB', (512, 512), 'red').save(out, 'PNG')
    return out.getvalue()


def wait_ready(client):
    for _ in range(100):
        if client.get('/health').json()['ready']:
            return
        time.sleep(.01)
    raise AssertionError('Test worker did not start')


def test_auth_input_bounds_generated_provenance_and_delete(monkeypatch, tmp_path):
    monkeypatch.setenv('CR_EDITOR_TOKEN', 'private-test-token')
    auth = {'Authorization': 'Bearer private-test-token'}
    with TestClient(create_app(FakeEditor, str(tmp_path))) as client:
        wait_ready(client)
        assert client.get('/health').json()['device'] == 'hosted API'
        assert client.post('/jobs', files={'file': ('item.png', photo())}).status_code == 401
        assert client.post('/jobs', headers=auth, files={'file': ('item.png', b'invalid')}).status_code == 422
        job = client.post('/jobs', headers=auth, files={'file': ('item.png', photo())})
        assert job.status_code == 202
        path = '/jobs/' + job.json()['id']
        for _ in range(100):
            result = client.get(path, headers=auth).json()
            if result['status'] == 'ready':
                break
            time.sleep(.01)
        assert result['generated'] and result['review_required']
        assert result['model'] == '@cf/black-forest-labs/flux-2-klein-4b'
        assert result['revision'] == 'cloudflare-klein4b-1024-v1'
        assert Image.open(io.BytesIO(base64.b64decode(result['image_png']))).size == (1024, 1024)
        assert client.delete(path, headers=auth).status_code == 200
        assert 'image_png' not in client.get(path, headers=auth).json()


def test_model_failure_is_explicit_and_cannot_accept_uploads(monkeypatch, tmp_path):
    monkeypatch.setenv('CR_EDITOR_TOKEN', 'test-token')

    def broken():
        raise RuntimeError('private infrastructure details')

    with TestClient(create_app(broken, str(tmp_path))) as client:
        for _ in range(100):
            if client.get('/health').json()['status'] == 'failed':
                break
            time.sleep(.01)
        assert client.get('/health').json()['status'] == 'failed'
        response = client.post('/jobs', headers={'Authorization': 'Bearer test-token'},
                               files={'file': ('item.png', photo())})
        assert response.status_code == 503
        assert 'private infrastructure details' not in response.text
