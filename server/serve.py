"""Container entry point: load required models before accepting photo uploads."""
import json
import os
import uvicorn
from app.models import MODELS

if os.getenv("CR_MODELS", "auto").lower() != "off":
    status = MODELS.status(load=True)
    print(json.dumps(status), flush=True)
    segmentation_ready = status["sam2"] and status["foreground"] if os.getenv("CR_SEGMENTATION") == "product" else status["semantic"]
    if not status["siglip"] or not segmentation_ready:
        raise SystemExit("Required tagging/segmentation model failed to load; refusing photo traffic.")
uvicorn.run("app.main:app", host="0.0.0.0", port=int(os.getenv("PORT", "8000")), workers=1)
