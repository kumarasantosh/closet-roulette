"""Provision the pinned CPU text repair model before serving uploads."""
import shutil
from huggingface_hub import hf_hub_download
if not shutil.which('tesseract'):
    raise SystemExit('Install Tesseract first (brew install tesseract / apt install tesseract-ocr).')
path=hf_hub_download('JosephCatrambone/big-lama-torchscript','lama.pt',
                     revision='7dfbdc6dc27602d370909e8688f8f84404a1f995')
print('Text repair model cached:',path)
