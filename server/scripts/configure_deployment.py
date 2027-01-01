"""Create private deployment configuration without printing secrets."""
import argparse
import os
import re
import secrets
from pathlib import Path
from urllib.parse import urlparse

parser = argparse.ArgumentParser()
parser.add_argument('--domain', required=True, help='ML hostname, e.g. ml.example.com')
parser.add_argument('--origin', required=True, help='Web app origin, e.g. https://app.example.com')
args = parser.parse_args()
if not re.fullmatch(r'[a-zA-Z0-9](?:[a-zA-Z0-9.-]*[a-zA-Z0-9])?', args.domain) or '.' not in args.domain:
    parser.error('Use a public DNS hostname without scheme, port or path.')
origin = urlparse(args.origin)
if origin.scheme != 'https' or not origin.netloc or origin.path not in ('', '/') or origin.query or origin.fragment or origin.username:
    parser.error('Origin must be an HTTPS origin without a path or credentials.')
path = Path(__file__).resolve().parents[1] / '.env.production'
flags = os.O_WRONLY | os.O_CREAT | os.O_EXCL
try:
    with os.fdopen(os.open(path, flags, 0o600), 'w') as file:
        file.write(f'ML_DOMAIN={args.domain}\nCR_ALLOWED_ORIGINS={args.origin.rstrip("/")}\n')
        file.write(f'CR_TOKEN={secrets.token_urlsafe(48)}\nCR_EDITOR_TOKEN={secrets.token_urlsafe(48)}\nCR_EDITOR_CPU_OFFLOAD=0\n')
except FileExistsError:
    raise SystemExit('Deployment configuration already exists; left unchanged.')
print(f'Created {path}. Tokens are private; view CR_TOKEN locally when configuring your phone.')
