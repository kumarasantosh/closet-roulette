import io
import subprocess
import numpy as np
import pytest
from PIL import Image, ImageDraw
from app import text_cleanup as cleanup


def test_detector_targets_promotional_caption_not_branding(monkeypatch):
    monkeypatch.setattr(cleanup.shutil,'which',lambda _: '/usr/bin/tesseract')
    header='level\tblock_num\tpar_num\tline_num\tleft\ttop\twidth\theight\tconf\ttext\n'
    rows='5\t1\t1\t1\t80\t300\t100\t30\t90\tDownload\n5\t2\t1\t1\t80\t80\t100\t30\t90\tBRAND\n'
    def ocr(args, **kwargs):
        assert args[1:3]==['stdin','stdout']
        assert Image.open(io.BytesIO(kwargs['input'])).size==(512,512)
        return subprocess.CompletedProcess(args,0,(header+rows).encode(),b'')
    monkeypatch.setattr(cleanup.subprocess,'run',ocr)
    im=Image.new('RGB',(512,512),(70,90,120));d=ImageDraw.Draw(im)
    d.rectangle((90,305,100,325),fill='white');d.rectangle((90,85,100,105),fill='white')
    mask=np.asarray(cleanup.detect_mask(im))
    assert mask[310,95]>0 and mask[90,95]==0


def test_inpainting_changes_only_mask_pixels(monkeypatch):
    import torch
    monkeypatch.setattr(cleanup,'_model',lambda: lambda x,m: torch.zeros_like(x))
    im=Image.fromarray(np.random.default_rng(3).integers(40,220,(301,509,3),dtype='uint8'))
    mask=Image.new('L',im.size);ImageDraw.Draw(mask).rectangle((50,50,80,80),fill=255)
    out=np.asarray(cleanup.inpaint(im,mask));original=np.asarray(im);selected=np.asarray(mask)>0
    np.testing.assert_array_equal(out[~selected],original[~selected])
    assert (out[selected]==0).all()


def test_no_text_does_not_load_model(monkeypatch):
    monkeypatch.setenv('CR_TEXT_CLEANUP','on')
    monkeypatch.setattr(cleanup,'detect_mask',lambda im:Image.new('L',im.size))
    monkeypatch.setattr(cleanup,'inpaint',lambda *args:pytest.fail('No text must not invoke model'))
    im=Image.new('RGB',(512,512));out,meta=cleanup.clean(im)
    assert out is im and not meta['changed'] and meta['status']=='no_overlay_detected'


def test_large_edits_rejected_before_inference(monkeypatch):
    monkeypatch.setenv('CR_TEXT_CLEANUP','on')
    monkeypatch.setattr(cleanup,'detect_mask',lambda im:Image.new('L',im.size,255))
    monkeypatch.setattr(cleanup,'inpaint',lambda *args:pytest.fail('Large edits must not invoke model'))
    with pytest.raises(cleanup.CleanupUnavailable,match='too much'):
        cleanup.clean(Image.new('RGB',(512,512)))


def test_missing_ocr_is_actionable(monkeypatch):
    monkeypatch.setattr(cleanup.shutil,'which',lambda _:None)
    with pytest.raises(cleanup.CleanupUnavailable,match='Tesseract'):
        cleanup.detect_mask(Image.new('RGB',(512,512)))


def test_upload_runs_cleanup_and_returns_review_metadata(monkeypatch):
    import base64
    from fastapi.testclient import TestClient
    from app import main
    monkeypatch.setenv('CR_SEGMENTATION','product')
    calls=[]
    def repair(im):
        calls.append(im.size)
        return im,{'status':'removed','changed':True,'version':cleanup.VERSION,'edited_fraction':.02}
    monkeypatch.setattr(cleanup,'clean',repair)
    alpha=np.zeros((512,512),dtype='float32');alpha[60:450,80:430]=1
    monkeypatch.setattr(main.MODELS,'product_alpha',lambda _:alpha)
    monkeypatch.setattr(main,'_embedding',lambda *args:np.array([1.,0.]))
    monkeypatch.setattr(main.tagging,'tag',lambda *args:{'category':{'top':[{'label':'jeans','p':.9}],'policy':'ask'}})
    monkeypatch.setattr(main.tagging,'is_clothing',lambda *args:.99)
    monkeypatch.setattr(main.tagging,'warmth',lambda *args:1)
    im=Image.fromarray(np.random.default_rng(7).integers(70,230,(512,512,3),dtype='uint8'))
    data=io.BytesIO();im.save(data,'PNG')
    r=TestClient(main.app).post('/v1/analyze',files={'file':('jeans.png',data.getvalue(),'image/png')})
    assert r.status_code==200 and calls==[(512,512)]
    result=r.json()
    assert result['text_cleanup']['changed'] and result['studio']['text_repaired']
    assert not result['studio']['generative']
    assert Image.open(io.BytesIO(base64.b64decode(result['cutout_png']))).mode=='RGBA'
