"""Cloudflare REST contract tests; no paid calls or image-quality claims."""
import base64
import io
from email import policy
from email.parser import BytesParser
import httpx
import pytest
from PIL import Image
from engine import CloudflareEditor
from jobs import Jobs


def editor(monkeypatch, provider):
    monkeypatch.setenv('CLOUDFLARE_API_TOKEN', 'private-test-token')
    monkeypatch.setenv('CLOUDFLARE_ACCOUNT_ID', 'a' * 32)
    return CloudflareEditor(httpx.MockTransport(provider))


def result(size=(1024, 1024)):
    data = io.BytesIO()
    Image.new('RGB', size, 'green').save(data, 'PNG')
    return httpx.Response(200, json={'success': True, 'errors': [],
        'result': {'image': base64.b64encode(data.getvalue()).decode()}})


def test_reference_edit_contract(monkeypatch):
    calls = []
    def provider(request):
        calls.append(request)
        assert str(request.url) == ('https://api.cloudflare.com/client/v4/accounts/' + 'a' * 32
            + '/ai/run/@cf/black-forest-labs/flux-2-klein-4b')
        assert request.headers['Authorization'] == 'Bearer private-test-token'
        body = request.read()
        assert b'private-test-token' not in body
        message = BytesParser(policy=policy.default).parsebytes(
            ('Content-Type: ' + request.headers['Content-Type'] + '\r\n\r\n').encode() + body)
        parts = {p.get_param('name', header='content-disposition'): p for p in message.iter_parts()}
        assert set(parts) == {'prompt', 'width', 'height', 'seed', 'input_image_0'}
        assert parts['width'].get_content() == '1024'
        assert parts['height'].get_content() == '1024'
        reference = Image.open(io.BytesIO(parts['input_image_0'].get_payload(decode=True)))
        assert max(reference.size) < 512
        return result()
    image = editor(monkeypatch, provider).generate(Image.new('RGB', (1600, 1200)))
    assert image.size == (1024, 1024)
    assert 'provider_cost_usd' not in image.info
    assert len(calls) == 1


@pytest.mark.parametrize('status,code', [(401, 'provider_auth'), (403, 'provider_auth'), (429, 'provider_limit')])
def test_safe_errors_and_no_retry(monkeypatch, tmp_path, status, code):
    calls = []
    def provider(request):
        calls.append(request)
        return httpx.Response(status, json={'errors': [{'message': 'private-test-token'}]})
    queue = Jobs(str(tmp_path), editor(monkeypatch, provider))
    job = queue.submit(Image.new('RGB', (512, 512)))
    queue.process_next()
    saved = queue.get(job['id'])
    assert saved['status'] == 'failed' and saved['error_code'] == code
    assert 'private-test-token' not in str(saved)
    assert len(calls) == 1


def test_low_resolution_rejected(monkeypatch):
    with pytest.raises(ValueError):
        editor(monkeypatch, lambda r: result((512, 512))).generate(Image.new('RGB', (512, 512)))


def test_timeout_is_not_resubmitted(monkeypatch):
    calls = []
    def provider(request):
        calls.append(request)
        raise httpx.ReadTimeout('Unknown completion', request=request)
    with pytest.raises(httpx.ReadTimeout):
        editor(monkeypatch, provider).generate(Image.new('RGB', (512, 512)))
    assert len(calls) == 1


def test_missing_credentials_fail_closed(monkeypatch):
    monkeypatch.delenv('CLOUDFLARE_API_TOKEN', raising=False)
    with pytest.raises(RuntimeError):
        CloudflareEditor()


def test_restart_does_not_resubmit(tmp_path):
    queue = Jobs(str(tmp_path), object(), recover_running=False)
    job = queue.submit(Image.new('RGB', (512, 512)))
    with queue.db() as db:
        db.execute("UPDATE jobs SET status='running' WHERE id=?", (job['id'],))
    recovered = Jobs(str(tmp_path), object(), recover_running=False)
    assert recovered.get(job['id'])['status'] == 'failed'
    assert not recovered.process_next()


def test_provider_content_rejection_is_clear(monkeypatch, tmp_path):
    queue = Jobs(str(tmp_path), editor(monkeypatch, lambda r: httpx.Response(400,
        json={'success': False, 'errors': [{'code': 3030, 'message': 'private detail'}]})))
    job = queue.submit(Image.new('RGB', (512, 512)))
    queue.process_next()
    assert queue.get(job['id'])['error_code'] == 'provider_content'
