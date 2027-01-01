"""Hugging Face models, loaded lazily and optionally (spec §9.1).

Every model is optional: if a dependency or download is missing, that stage is
skipped and the API still answers with what it has (quality gate + colours).

Env:
  CR_MODELS=off                 never load models (tests, CPU-only boxes)
  CR_ALLOW_REMOTE_CODE=1        allow BiRefNet, whose HF repo ships custom code
  CR_BIREFNET=ZhengPeng7/BiRefNet_lite   (or ZhengPeng7/BiRefNet)
"""
from __future__ import annotations

import logging
import os
import threading
from functools import cached_property

import numpy as np
from PIL import Image

log = logging.getLogger("closet.models")

SIGLIP_ID = "hf-hub:Marqo/marqo-fashionSigLIP"
SEGFORMER_ID = "mattmdjaga/segformer_b2_clothes"

# segformer_b2_clothes classes
SEG_GARMENT = {1, 3, 4, 5, 6, 7, 8, 9, 10, 16, 17}
SEG_SLOT = {4: "top", 5: "bottom", 6: "bottom", 7: "one_piece", 9: "shoes", 10: "shoes", 1: "accessory",
            3: "accessory", 16: "accessory", 17: "accessory"}


def _enabled() -> bool:
    return os.environ.get("CR_MODELS", "auto").lower() != "off"


def _device():
    import torch

    if torch.cuda.is_available():
        return "cuda"
    if getattr(torch.backends, "mps", None) and torch.backends.mps.is_available():
        return "mps"
    return "cpu"


class Models:
    """Process-wide holder; each property loads once on first use."""

    def __init__(self):
        self._lock = threading.Lock()
        self.errors: dict[str, str] = {}

    def status(self, load: bool = False) -> dict:
        return {
            "enabled": _enabled(),
            "siglip": (self.siglip if load else self.__dict__.get("siglip")) is not None,
            "segformer": (self.segformer if load and os.getenv("CR_SEGMENTATION") != "product" else self.__dict__.get("segformer")) is not None,
            "semantic": (self.semantic if load and os.getenv("CR_SEGMENTATION") != "product" else self.__dict__.get("semantic")) is not None,
            "sam2": (self.sam2 if load and os.getenv("CR_SEGMENTATION") == "product" else self.__dict__.get("sam2")) is not None,
            "foreground": (self.foreground if load else self.__dict__.get("foreground")) is not None,
            "birefnet": (self.birefnet if load else self.__dict__.get("birefnet")) is not None,
            "errors": self.errors,
        }

    # ---------- SigLIP (embeddings, tagging, search) ----------
    @cached_property
    def siglip(self):
        if not _enabled():
            return None
        try:
            import open_clip
            import torch

            model, _, preprocess = open_clip.create_model_and_transforms(SIGLIP_ID)
            tokenizer = open_clip.get_tokenizer(SIGLIP_ID)
            dev = _device()
            model = model.to(dev).eval()
            if dev == "cuda":
                model = model.half()
            return {"model": model, "preprocess": preprocess, "tokenizer": tokenizer, "device": dev, "torch": torch}
        except Exception as e:  # noqa: BLE001 - optional dependency
            self.errors["siglip"] = repr(e)
            log.warning("SigLIP unavailable: %s", e)
            return None

    def encode_images(self, images: list[Image.Image]) -> np.ndarray | None:
        s = self.siglip
        if s is None:
            return None
        torch = s["torch"]
        with self._lock, torch.inference_mode():
            batch = torch.stack([s["preprocess"](im) for im in images]).to(s["device"])
            if s["device"] == "cuda":
                batch = batch.half()
            e = s["model"].encode_image(batch).float()
            e = e / e.norm(dim=-1, keepdim=True)
        return e.cpu().numpy()

    def encode_texts(self, texts: list[str]) -> np.ndarray | None:
        s = self.siglip
        if s is None:
            return None
        torch = s["torch"]
        with self._lock, torch.inference_mode():
            t = s["tokenizer"](texts).to(s["device"])
            e = s["model"].encode_text(t).float()
            e = e / e.norm(dim=-1, keepdim=True)
        return e.cpu().numpy()

    def logit_scale(self) -> float:
        s = self.siglip
        try:
            return float(s["model"].logit_scale.exp()) if s else 100.0
        except Exception:  # noqa: BLE001
            return 100.0

    # ---------- SegFormer (garment vs skin/hair/background, slot) ----------
    @cached_property
    def segformer(self):
        if not _enabled():
            return None
        try:
            import torch
            from transformers import AutoModelForSemanticSegmentation, SegformerImageProcessor

            proc = SegformerImageProcessor.from_pretrained(SEGFORMER_ID)
            model = AutoModelForSemanticSegmentation.from_pretrained(SEGFORMER_ID).to(_device()).eval()
            return {"model": model, "proc": proc, "torch": torch}
        except Exception as e:  # noqa: BLE001
            self.errors["segformer"] = repr(e)
            log.warning("SegFormer unavailable: %s", e)
            return None

    def labels(self, img: Image.Image, side: int | None = None) -> np.ndarray | None:
        """Per-pixel segformer_b2_clothes class ids, optionally at a reduced size."""
        s = self.segformer
        if s is None:
            return None
        torch = s["torch"]
        rgb = img.convert("RGB")
        if side:
            rgb.thumbnail((side, side))
        with self._lock, torch.inference_mode():
            inputs = s["proc"](images=rgb, return_tensors="pt").to(s["model"].device)
            logits = s["model"](**inputs).logits
            up = torch.nn.functional.interpolate(logits, size=rgb.size[::-1], mode="bilinear", align_corners=False)
            return up.argmax(1)[0].cpu().numpy()

    def parse(self, img: Image.Image) -> tuple[np.ndarray, str | None] | None:
        """Returns (garment mask in [0,1] at image size, dominant slot)."""
        seg = self.labels(img)
        if seg is None:
            return None
        mask = np.isin(seg, list(SEG_GARMENT)).astype(np.float32)
        counts = {c: int((seg == c).sum()) for c in SEG_SLOT}
        best = max(counts, key=counts.get)
        slot = SEG_SLOT[best] if counts[best] > 0.02 * seg.size else None
        if slot:
            mask = np.isin(seg, [c for c, role in SEG_SLOT.items() if role == slot]).astype(np.float32)
        return mask, slot

    @cached_property
    def semantic(self):
        if not _enabled():
            return None
        try:
            import torch
            from transformers import CLIPSegProcessor, CLIPSegForImageSegmentation
            name = "CIDAS/clipseg-rd64-refined"
            return {"processor": CLIPSegProcessor.from_pretrained(name),
                    "model": CLIPSegForImageSegmentation.from_pretrained(name).eval(), "torch": torch}
        except Exception as e:
            self.errors["semantic"] = repr(e)
            log.warning("Semantic foreground model unavailable: %s", e)
            return None

    def semantic_alpha(self, img: Image.Image, category: str) -> np.ndarray | None:
        from . import imaging, taxonomy
        s = self.semantic
        if s is None:
            return None
        label = taxonomy.CATEGORY_SYNONYMS.get(category, [category])[0]
        prompt = f"a pair of {label}" if taxonomy.CATEGORY_SLOT.get(category) == "shoes" else f"a {label}"
        with self._lock, s["torch"].inference_mode():
            batch = s["processor"](text=[prompt], images=[img.convert("RGB")], padding=True, return_tensors="pt")
            probabilities = s["model"](**batch).logits.sigmoid().squeeze().cpu().numpy()
            return imaging.refine_semantic_mask(img, probabilities)

    # Product photographs need general foreground matting, not human parsing.
    @cached_property
    def foreground(self):
        if not _enabled():
            return None
        try:
            from rembg import new_session
            return new_session(os.environ.get("CR_FOREGROUND_MODEL", "birefnet-general-lite"), providers=["CPUExecutionProvider"])
        except Exception as e:
            self.errors["foreground"] = repr(e)
            log.warning("Product foreground model unavailable: %s", e)
            return None

    def foreground_alpha(self, img: Image.Image) -> np.ndarray | None:
        session = self.foreground
        if session is None:
            return None
        with self._lock:
            masks = session.predict(img.convert("RGB"))
        if not masks:
            return None
        mask = masks[0].convert("L").resize(img.size, Image.Resampling.BILINEAR)
        return np.asarray(mask, dtype=np.float32) / 255.0

    @cached_property
    def sam2(self):
        if not _enabled():
            return None
        try:
            import torch
            from transformers import Sam2Model, Sam2Processor
            name = "facebook/sam2.1-hiera-small"
            device = "cuda" if torch.cuda.is_available() else "cpu"
            return {"model": Sam2Model.from_pretrained(name).to(device).eval(),
                    "processor": Sam2Processor.from_pretrained(name), "device": device, "torch": torch}
        except Exception as e:
            self.errors["sam2"] = repr(e)
            log.warning("Product segmentation model unavailable: %s", e)
            return None

    def product_alpha(self, img: Image.Image) -> np.ndarray | None:
        """Apache-2.0 SAM2 + MIT BiRefNet, without CLIPSeg/human-parser weights.

        BiRefNet supplies fine foreground edges. SAM2 recovers whole-object
        regions (notably coloured shoe soles); union keeps attached labels opaque.
        """
        from .imaging import refine_semantic_mask, clean_product_mask
        s = self.sam2
        if s is None:
            return None
        seed = self.foreground_alpha(img)
        if seed is None:
            return None
        ys, xs = np.where(seed > .25)
        if not len(xs):
            return None
        w, h = img.size
        # A tight saliency box can truncate the very parts SAM2 must recover.
        # Use a generous centred box for the one-product capture contract.
        box = [w * .04, h * .02, w * .96, h * .98]
        try:
            inputs = s["processor"](images=img.convert("RGB"), input_boxes=[[box]], return_tensors="pt").to(s["device"])
            with self._lock, s["torch"].inference_mode():
                output = s["model"](**inputs, multimask_output=True)
            masks = s["processor"].post_process_masks(output.pred_masks.cpu(), inputs["original_sizes"].cpu())[0][0]
            best = int(output.iou_scores[0, 0].argmax())
            whole = masks[best].numpy().astype(np.float32)
            return clean_product_mask(refine_semantic_mask(img, np.maximum(whole, seed), expansion=.05))
        except Exception as e:
            self.errors["sam2_inference"] = repr(e)
            log.warning("Product segmentation failed: %s", e)
            return None

    # ---------- BiRefNet (sticker cut-out) ----------
    @cached_property
    def birefnet(self):
        if not _enabled() or os.environ.get("CR_ALLOW_REMOTE_CODE") != "1":
            if _enabled():
                self.errors["birefnet"] = "disabled: set CR_ALLOW_REMOTE_CODE=1 (the HF repo ships custom code)"
            return None
        try:
            import torch
            from torchvision import transforms
            from transformers import AutoModelForImageSegmentation

            repo = os.environ.get("CR_BIREFNET", "ZhengPeng7/BiRefNet_lite")
            model = AutoModelForImageSegmentation.from_pretrained(repo, trust_remote_code=True).to(_device()).eval()
            tf = transforms.Compose([
                transforms.Resize((1024, 1024)),
                transforms.ToTensor(),
                transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
            ])
            return {"model": model, "tf": tf, "torch": torch}
        except Exception as e:  # noqa: BLE001
            self.errors["birefnet"] = repr(e)
            log.warning("BiRefNet unavailable: %s", e)
            return None

    def cutout_alpha(self, img: Image.Image) -> np.ndarray | None:
        s = self.birefnet
        if s is None:
            return None
        torch = s["torch"]
        rgb = img.convert("RGB")
        with self._lock, torch.inference_mode():
            x = s["tf"](rgb).unsqueeze(0).to(s["model"].device)
            pred = s["model"](x)[-1].sigmoid()[0, 0].cpu().numpy()
        alpha = Image.fromarray((pred * 255).astype(np.uint8)).resize(rgb.size, Image.BILINEAR)
        return np.asarray(alpha, dtype=np.float32) / 255.0


MODELS = Models()
