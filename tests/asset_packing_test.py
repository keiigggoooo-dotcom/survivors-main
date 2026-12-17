"""Run with the asset converter's Pillow/numpy environment."""
import hashlib
from pathlib import Path
import sys
import tempfile
import unittest

import numpy as np
from PIL import Image, ImageOps
from PIL.PngImagePlugin import PngInfo

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from ro_asset_packing import pack_sprite_atlas, save_png, shared_sound_files


class AssetPackingTests(unittest.TestCase):
    def test_exact_palette_preserves_transparency_and_metadata(self):
        colors = np.array([[200, 10, 0, 0], [200, 10, 0, 64],
                           [200, 10, 0, 255], [0, 10, 200, 180]], dtype=np.uint8)
        pixels = colors[np.random.default_rng(7).integers(0, 4, size=(128, 128))]
        metadata = PngInfo()
        metadata.add_text('origin', 'native client')
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'palette.png'
            save_png(Image.fromarray(pixels), path, metadata)
            decoded = Image.open(path)
            self.assertEqual(decoded.mode, 'P', 'this fixture must exercise the palette encoder')
            self.assertEqual(decoded.info['origin'], 'native client')
            np.testing.assert_array_equal(np.asarray(decoded.convert('RGBA')), pixels)

    def test_small_images_keep_original_mode_when_palette_would_be_larger(self):
        image = Image.new('RGBA', (2, 2), (100, 10, 200, 64))
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'small.png'
            save_png(image, path)
            with Image.open(path) as decoded:
                self.assertEqual(decoded.mode, 'RGBA')

    def test_truecolor_images_are_never_quantized(self):
        rng = np.random.default_rng(42)
        pixels = rng.integers(0, 256, size=(40, 40, 4), dtype=np.uint8)
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'truecolor.png'
            save_png(Image.fromarray(pixels), path)
            decoded = Image.open(path)
            self.assertEqual(decoded.mode, 'RGBA')
            np.testing.assert_array_equal(np.asarray(decoded), pixels)

    def test_mirrors_share_pixels_without_changing_frame_anchors(self):
        image = Image.new('RGBA', (5, 7), (0, 0, 0, 0))
        image.putpixel((0, 1), (240, 10, 20, 255))
        image.putpixel((4, 5), (10, 240, 20, 64))
        other = Image.new('RGBA', (3, 4), (20, 10, 240, 255))
        originals = [(image, (1, 6)), (ImageOps.mirror(image), (4, 3)),
                     (image.copy(), (-2, 8)), (other, (2, 3))]
        atlas, frames, packed = pack_sprite_atlas(originals)
        self.assertEqual(packed, 2)
        self.assertEqual(frames[0][:4], frames[1][:4])
        self.assertEqual(frames[0][:4], frames[2][:4])
        self.assertEqual(frames[1][6:], [1, 1])
        for (original, anchor), frame in zip(originals, frames):
            x, y, width, height, ax, ay, *_ = frame
            restored = atlas.crop((x, y, x + width, y + height))
            if len(frame) > 7 and frame[7]:
                restored = ImageOps.mirror(restored)
            self.assertEqual(restored.tobytes(), original.tobytes())
            self.assertEqual((ax, ay), anchor)

    def test_sound_sharing_requires_equal_bytes_and_excludes_replaced_folder(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / 'sounds/pyramid').mkdir(parents=True)
            (root / 'sounds/original.wav').write_bytes(b'native audio')
            (root / 'sounds/pyramid/original.wav').write_bytes(b'other content')
            manifest = {'sounds': {'a': 'sounds/original.wav', 'alias': 'sounds/original.wav',
                                   'replaced': 'sounds/pyramid/original.wav'}}
            known = shared_sound_files(root, manifest)
            self.assertEqual(known[hashlib.sha256(b'native audio').digest()], 'sounds/original.wav')
            self.assertNotIn(hashlib.sha256(b'other content').digest(), known)
            self.assertEqual(len(known), 1)


if __name__ == '__main__':
    unittest.main()
