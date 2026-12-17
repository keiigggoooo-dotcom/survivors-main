#!/usr/bin/env python3
"""Import missing advanced skill icons from the supplied RO PC client's BMP files."""
import argparse
import hashlib
import json
from pathlib import Path
from PIL import Image

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--source', type=Path, required=True)
args = parser.parse_args()
assets = Path(__file__).resolve().parents[1] / 'ro-survivors-frontend-2026-12-02/assets'
manifest_path = assets / 'manifest.json'
manifest = json.loads(manifest_path.read_text())
provenance = {}
for name in ('hw_ganbantein', 'pf_mindbreaker', 'am_spheremine'):
    source = args.source / 'grf-content/data/data/texture/유저인터페이스/item' / f'{name}.bmp'
    image = Image.open(source).convert('RGBA')
    pixels = image.load()
    for y in range(image.height):
        for x in range(image.width):
            if pixels[x, y][:3] == (255, 0, 255):
                pixels[x, y] = (255, 0, 255, 0)
    target = assets / 'icons' / f'{name}.png'
    image.save(target)
    manifest['icons'][name] = f'icons/{name}.png'
    provenance[name] = {'source': str(source.relative_to(args.source)),
                        'sourceSha256': hashlib.sha256(source.read_bytes()).hexdigest(),
                        'outputSha256': hashlib.sha256(target.read_bytes()).hexdigest()}
manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')
(assets / 'icons/advanced-skills-provenance.json').write_text(
    json.dumps(provenance, ensure_ascii=False, indent=2) + '\n')
