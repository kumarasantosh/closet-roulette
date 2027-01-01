"""Pinned open-weight image editor; intentionally requires an NVIDIA GPU."""
import os
from PIL import Image

MODEL = "Qwen/Qwen-Image-Edit-2511"
REVISION = "6f3ccc0b56e431dc6a0c2b2039706d7d26f22cb9"
PROMPT = """Create a professional ecommerce catalogue photograph of the exact product in
this reference photograph. Preserve the product identity, exact colours, materials,
texture, stitching, proportions, pattern and genuine brand logos. Preserve the
number of items: keep a pair as a pair. Remove price labels, barcode tags, strings,
retail hangers, security clips, cardboard packaging, hands, people, mannequins and surrounding clutter.
Reconstruct only the small areas hidden by these removable objects; do not redesign
the product. Present the product neatly as a premium top-down flat lay on a pure
white seamless studio background, with balanced spacing and all edges visible.
Use soft diffused studio lighting, accurate white balance, crisp realistic material
detail and a subtle natural contact shadow. No props, decorative text, watermark,
new logos or additional products. The result must look like a real product photograph."""
NEGATIVE = "changed product, wrong colours, altered logo, invented branding, extra shoe, missing shoe, packaging, barcode, price tag, hanger, security clip, hand, watermark, text overlay, illustration, plastic texture, distorted geometry, blurry"


class QwenEditor:
    def __init__(self):
        import torch
        from diffusers import QwenImageEditPlusPipeline
        if not torch.cuda.is_available():
            raise RuntimeError("The ecommerce editor requires an NVIDIA CUDA GPU. CPU/Mac fallback is disabled.")
        if not torch.cuda.is_bf16_supported():
            raise RuntimeError("Use an NVIDIA GPU with BF16 support, such as Ampere or newer.")
        self.torch = torch
        self.pipe = QwenImageEditPlusPipeline.from_pretrained(
            MODEL, revision=REVISION, torch_dtype=torch.bfloat16,
            use_safetensors=True, trust_remote_code=False,
        )
        if os.getenv("CR_EDITOR_CPU_OFFLOAD", "0") == "1":
            self.pipe.enable_model_cpu_offload()
        else:
            self.pipe.to("cuda")
        self.pipe.set_progress_bar_config(disable=True)
        self.pipe.vae.enable_tiling()

    def generate(self, image: Image.Image) -> Image.Image:
        with self.torch.inference_mode():
            result = self.pipe(
                image=[image.convert("RGB")], prompt=PROMPT, negative_prompt=NEGATIVE,
                generator=self.torch.Generator(device="cpu").manual_seed(0),
                true_cfg_scale=4.0, guidance_scale=1.0, num_inference_steps=40,
                num_images_per_prompt=1,
            )
        return result.images[0].convert("RGB")
