"""CPU-only, pinned FLUX.2 Klein reference-photo editing."""
import os
from PIL import Image, ImageOps

MODEL = 'rupeshs/flux2-klein-4b-int4-ov'
REVISION = '2adc62976ad32ca941fc783e2599c45c9d0c3f5a'
PROMPT = '''Turn this reference photo into a professional ecommerce product photograph.
Keep the exact same product, number of items, colours, proportions, texture,
stitching and existing brand logos. Keep both shoes if this is a pair.
Remove price labels, barcode tags, retail hangers, security clips and cardboard
packaging. Reconstruct only the small areas hidden by these objects.
Place the product neatly on a pure white seamless background with all edges
visible. Use soft diffused studio lighting, accurate colours, sharp realistic
material detail and a subtle contact shadow. No props, extra items, watermark,
new text or new logos. Preserve the identity of the photographed product.'''


class CpuEditor:
    def __init__(self):
        import torch
        from huggingface_hub import snapshot_download
        from ov_flux2klein_pipeline import OVFlux2KleinPipeline
        torch.set_num_threads(int(os.getenv('CR_CPU_THREADS', '4')))
        snapshot = snapshot_download(MODEL, revision=REVISION,
                                     ignore_patterns=['tokenizer/openvino_*'])
        self.torch = torch
        self.pipe = OVFlux2KleinPipeline.from_pretrained(
            snapshot, device='CPU', local_files_only=True, compile=False,
            ov_config={'CACHE_DIR': '', 'PERFORMANCE_HINT': 'LATENCY',
                       'INFERENCE_NUM_THREADS': os.getenv('CR_CPU_THREADS', '4')},
        )
        self.pipe.set_progress_bar_config(disable=True)

    def generate(self, image):
        # Same reference geometry on every request limits VAE recompilation.
        reference = ImageOps.pad(image.convert('RGB'), (1024, 1024),
                                 color='white', method=Image.Resampling.LANCZOS)
        with self.torch.inference_mode():
            result = self.pipe(image=[reference], prompt=PROMPT,
                               height=1024, width=1024, num_inference_steps=4,
                               guidance_scale=1.0, max_sequence_length=512,
                               generator=self.torch.Generator(device='cpu').manual_seed(0))
        return result.images[0].convert('RGB')
