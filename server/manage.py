"""Local ML server setup and launch without changing the global Python install."""
from pathlib import Path
import os
import subprocess
import sys
import venv

os.environ.setdefault("PYTHONDONTWRITEBYTECODE", "1")
ROOT = Path(__file__).resolve().parent
PYTHON = ROOT / ".venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
action = sys.argv[1] if len(sys.argv) > 1 else "start"
if action == "setup":
    if not PYTHON.exists():
        venv.create(ROOT / ".venv", with_pip=True)
    subprocess.run([str(PYTHON), "-m", "pip", "install", "-r", str(ROOT / "requirements.txt"), "-r", str(ROOT / "requirements-dev.txt")], check=True)
elif action == "start":
    if not PYTHON.exists():
        raise SystemExit("Run npm run ml:setup first.")
    subprocess.run([str(PYTHON), "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", *sys.argv[2:]], cwd=ROOT, check=True)
elif action == "warmup":
    subprocess.run([str(PYTHON), "-c", "from app.models import MODELS; import json, os; status = MODELS.status(load=True); print(json.dumps(status, indent=2)); segmentation = status['sam2'] and status['foreground'] if os.getenv('CR_SEGMENTATION') == 'product' else status['semantic']; raise SystemExit(0 if status['siglip'] and segmentation else 1)"], cwd=ROOT, check=True)
else:
    raise SystemExit("Use setup, start or warmup.")
