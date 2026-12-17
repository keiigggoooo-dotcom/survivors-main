"""Compare decoded assets against an assets directory captured before packing."""
import argparse
import hashlib
import json
from pathlib import Path

from PIL import Image, ImageOps


def read_json(path):
    return json.loads(path.read_text())


def frame_pixels(image, frame):
    x, y, width, height, *_ = frame
    result = image.crop((x, y, x + width, y + height))
    if len(frame) > 7 and frame[7]:
        result = ImageOps.mirror(result)
    return result.tobytes()


def check(before, after):
    sprites, frames, map_images, sounds = 0, 0, 0, 0
    for path in sorted((before / 'sprites/pyramid').glob('*.json')):
        old = read_json(path)
        new_path = after / path.relative_to(before)
        new = read_json(new_path)
        assert old['actions'] == new['actions'], f'Animation timing/events changed: {path.name}'
        assert len(old['frames']) == len(new['frames']), f'Frame count changed: {path.name}'
        original = Image.open(path.parent / old['image']).convert('RGBA')
        packed = Image.open(new_path.parent / new['image']).convert('RGBA')
        for index, (a, b) in enumerate(zip(old['frames'], new['frames'])):
            assert a[2:6] == b[2:6], f'Frame size/anchor changed: {path.name}:{index}'
            assert frame_pixels(original, a) == frame_pixels(packed, b), f'Pixels changed: {path.name}:{index}'
            frames += 1
        sprites += 1
    for path in sorted((before / 'maps/pyramid').rglob('*')):
        if not path.is_file() or path.name == 'import-provenance.json':
            continue
        new_path = after / path.relative_to(before)
        if path.suffix == '.png':
            a, b = Image.open(path).convert('RGBA'), Image.open(new_path).convert('RGBA')
            assert a.size == b.size and a.tobytes() == b.tobytes(), f'Map texture changed: {path.name}'
            map_images += 1
        else:
            assert path.read_bytes() == new_path.read_bytes(), f'Map geometry/metadata changed: {path.name}'
    old_manifest, new_manifest = read_json(before / 'manifest.json'), read_json(after / 'manifest.json')
    for name, relative in old_manifest['sounds'].items():
        if name.startswith('pyramid_'):
            assert (before / relative).read_bytes() == (after / new_manifest['sounds'][name]).read_bytes(), f'Audio changed: {name}'
            sounds += 1
    for category in ('sources', 'outputs', 'sharedOutputs'):
        provenance = read_json(after / 'maps/pyramid/import-provenance.json')
        if category == 'sources':
            old_sources = read_json(before / 'maps/pyramid/import-provenance.json')['sources']
            assert old_sources == provenance[category], 'Client source identities changed'
            continue
        for item in provenance[category]:
            assert hashlib.sha256((after / item['file']).read_bytes()).hexdigest() == item['sha256'], item['file']
    return {'sprites': sprites, 'frames': frames, 'mapImages': map_images, 'sounds': sounds, 'pixelsAndTimingUnchanged': True}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--before', type=Path, required=True, help='Baseline assets root including manifest.json')
    parser.add_argument('--after', type=Path, default=Path(__file__).resolve().parents[1] / 'ro-survivors-frontend-2026-12-02/assets')
    args = parser.parse_args()
    print(json.dumps(check(args.before, args.after)))
