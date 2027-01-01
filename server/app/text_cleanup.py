"""Localized caption repair. Original pixels outside the edit mask are retained."""
from __future__ import annotations
import csv
import io
import os
from pathlib import Path
import shutil
import subprocess
import threading
import numpy as np
from PIL import Image

VERSION = 'ocr-lama-local-v1'
REPO = 'JosephCatrambone/big-lama-torchscript'
REVISION = '7dfbdc6dc27602d370909e8688f8f84404a1f995'
_LOCK = threading.Lock()
_MODEL = None


class CleanupUnavailable(RuntimeError):
    pass


def enabled():
    return os.getenv('CR_TEXT_CLEANUP', 'on').lower() not in {'off', '0', 'false'}


def detect_mask(image: Image.Image):
    """Detect white promotional captions, conservatively leaving garment logos alone.

    This initial detector covers the tested bright promotional overlay style,
    not every text colour, orientation or watermark.
    """
    import cv2
    executable = shutil.which('tesseract')
    if not executable:
        raise CleanupUnavailable('Text cleanup requires Tesseract on the ML server.')
    view = image.convert('RGB').copy()
    view.thumbnail((1024, 1024))
    buf = io.BytesIO()
    view.save(buf, 'PNG')
    try:
        result = subprocess.run([executable, 'stdin', 'stdout', '--psm', '11', 'tsv'],
                                input=buf.getvalue(), capture_output=True, timeout=15, check=True)
    except (subprocess.SubprocessError, OSError) as error:
        raise CleanupUnavailable('Text detection is unavailable. Please retry.') from error
    rows = list(csv.DictReader(io.StringIO(result.stdout.decode('utf8')), delimiter='\t'))
    lines = {}
    for row in rows:
        if row.get('level') != '5' or not row.get('text', '').strip():
            continue
        if float(row['conf']) < 5:
            continue
        key = tuple(row[k] for k in ['block_num', 'par_num', 'line_num'])
        lines.setdefault(key, []).append(row)
    caption_bands = []
    all_words = [word for words in lines.values() for word in words]
    for words in lines.values():
        caption = ' '.join(w['text'] for w in words).lower()
        if any(cue in caption for cue in ('download', 'subscribe', 'swipe', 'shop now', 'link in bio')):
            caption_bands.extend((int(w['top'])+int(w['height'])/2, int(w['height'])) for w in words)
    regions = []
    # OCR can split one promotional sentence into several blocks. Include words
    # on the same baseline as a confirmed caption, not unrelated garment logos.
    for word in all_words:
        x,y,w,h = [int(word[k]) for k in ('left','top','width','height')]
        if h < view.height * .025:
            continue
        if any(abs(y+h/2-center) <= max(h,bh)*.4 for center,bh in caption_bands):
            pad = round(h * .65)
            regions.append((max(0,x-pad),max(0,y-4),min(view.width,x+w+pad),min(view.height,y+h+4)))
    arr = np.asarray(view)
    roi = np.zeros(arr.shape[:2], np.uint8)
    for x0,y0,x1,y1 in regions:
        roi[y0:y1,x0:x1] = 1
    white = (arr.min(2)>220) & ((arr.max(2).astype(int)-arr.min(2))<25)
    count, labels, stats, _ = cv2.connectedComponentsWithStats(white.astype('uint8'), 8)
    mask = np.zeros(roi.shape, np.uint8)
    scale = view.width * view.height / (1024 * 1024)
    for i in range(1,count):
        area = stats[i,cv2.CC_STAT_AREA]
        if max(2,6*scale) <= area <= max(100,2200*scale):
            component = labels == i
            if (component & (roi>0)).sum()/area > .65:
                mask[component] = 255
    dilation = max(3, round(19 * max(view.size)/1024) | 1)
    mask = cv2.dilate(mask, np.ones((dilation,dilation),np.uint8))
    return Image.fromarray(mask).resize(image.size, Image.Resampling.NEAREST)


def _model():
    global _MODEL
    if _MODEL is None:
        import torch
        path = os.getenv('CR_LAMA_MODEL_PATH')
        if path and not Path(path).is_file():
            raise CleanupUnavailable('The configured text repair model is missing.')
        if not path:
            from huggingface_hub import hf_hub_download
            try:
                # Never download weights while handling a user's upload.
                path = hf_hub_download(REPO, 'lama.pt', revision=REVISION, local_files_only=True)
            except Exception as error:
                raise CleanupUnavailable('Install the text repair model on the ML server.') from error
        try:
            _MODEL = torch.jit.load(path, map_location='cpu').eval()
        except Exception as error:
            raise CleanupUnavailable('The text repair model could not be loaded.') from error
    return _MODEL


def inpaint(image: Image.Image, mask: Image.Image):
    import torch
    original = image.convert('RGB')
    # Bounds inference memory without replacing unmasked original-resolution pixels.
    small = original.copy()
    small.thumbnail((512,512))
    w,h = small.size
    pw,ph = (w+7)//8*8, (h+7)//8*8
    rgb = np.pad(np.asarray(small), ((0,ph-h),(0,pw-w),(0,0)), mode='edge')
    edit = mask.resize((w,h),Image.Resampling.NEAREST)
    binary = np.pad((np.asarray(edit)>0).astype('float32'), ((0,ph-h),(0,pw-w)))
    x = torch.from_numpy(rgb.copy()).permute(2,0,1)[None].float()/255
    m = torch.from_numpy(binary)[None,None]
    with _LOCK, torch.inference_mode():
        output = _model()(x,m)
    if isinstance(output,dict): output = output.get('inpainted',output.get('output'))
    if isinstance(output,(tuple,list)): output = output[0]
    arr = (output[0].permute(1,2,0).clamp(0,1).numpy()*255).round().astype('uint8')[:h,:w]
    patch = Image.fromarray(arr).resize(original.size,Image.Resampling.LANCZOS)
    return Image.composite(patch,original,mask)


def clean(image: Image.Image):
    meta = {'version':VERSION, 'status':'disabled', 'changed':False, 'edited_fraction':0.0}
    if not enabled(): return image,meta
    mask = detect_mask(image)
    fraction = float((np.asarray(mask)>0).mean())
    meta.update(status='no_overlay_detected', edited_fraction=fraction)
    if not fraction: return image,meta
    if fraction > .12:
        # Never repair a large garment area as an automatic caption edit.
        raise CleanupUnavailable('Text covers too much of this photo for a faithful automatic repair.')
    cleaned = inpaint(image,mask)
    if image.mode == 'RGBA':
        cleaned = cleaned.convert('RGBA')
        cleaned.putalpha(image.getchannel('A'))
    meta.update(status='removed',changed=True)
    return cleaned,meta
