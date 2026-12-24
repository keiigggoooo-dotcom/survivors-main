"""Convert the client's Water Ball art and sound for the Turtle General.

In RO, Water Ball lifts spheres of water beside the caster (texture/effect/water_out_*.bmp),
which then fly to the target as a trail of faint copies (sprite/이팩트/waterball).
"""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
from PIL import Image

from build_pyramid_assets import ASSETS, dump, source_metadata
from ro_asset_packing import pack_sprite_atlas, save_png
from ro_client_assets import Client, read_actions, read_sprite

SPRITE = "data/sprite/이팩트/waterball"
SPHERES = [f"data/texture/effect/water_out_{key}.bmp" for key in "abc"]
SOUND = "data/wav/effect/wizard_waterball_chulung.wav"


def glow(image):
    """The client adds these textures to the scene, so black is empty. The brightest
    channel becomes the alpha: over black the pixels look the same, and over bright
    ground the sphere keeps its blue."""
    rgb = np.asarray(image.convert("RGB"), dtype=np.uint16)
    alpha = rgb.max(axis=2)
    colour = (rgb * 255 + alpha[..., None] // 2) // np.maximum(alpha, 1)[..., None]
    return Image.fromarray(np.dstack([colour, alpha]).astype(np.uint8))


def centred(image):
    box = image.getbbox()
    return image.crop(box), (image.width // 2 - box[0], image.height // 2 - box[1])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True)
    client = Client(parser.parse_args().source.resolve())
    spheres = [glow(client.image(name)) for name in SPHERES]
    _, trail = read_sprite(client.read(SPRITE + ".spr"), truecolor=True)
    actions, _ = read_actions(client.read(SPRITE + ".act"))
    layers = [frame[0] for frame, _ in actions[0]["frames"]]
    if any(len(frame) != 1 for frame, _ in actions[0]["frames"]) or any(
            (l["x"], l["y"], l["sx"], l["sy"], l["angle"], l["mirror"], l["kind"]) != (0, 0, 1, 1, 0, 0, 1) for l in layers):
        raise ValueError("The Water Ball ACT now transforms its frames")
    atlas, rects, _ = pack_sprite_atlas([centred(image) for image in spheres + trail])
    delay, count = actions[0]["delay"], len(spheres)
    image, sheet = ASSETS / "sprites/fx_waterball.png", ASSETS / "sprites/fx_waterball.json"
    sound, report = ASSETS / "sounds/wizard_waterball.wav", ASSETS / "sprites/fx_waterball-sources.json"
    save_png(atlas, image, source_metadata(SPRITE + ".spr / .act, " + ", ".join(SPHERES)))
    # a0: the sphere. a1: the copies that trail behind it, in ACT order.
    dump(sheet, {"image": image.name, "frames": rects, "actions": {
        "a0": {"delay": delay, "dirs": [list(range(count))], "sounds": {}},
        "a1": {"delay": delay, "dirs": [[count + l["index"] for l in layers]], "sounds": {}}}})
    sound.write_bytes(client.read(SOUND))
    dump(report, {
        "sources": list(client.used.values()),
        "outputs": [{"file": p.relative_to(ASSETS).as_posix(), "sha256": hashlib.sha256(p.read_bytes()).hexdigest()}
                    for p in (image, sheet, sound)],
        "notes": "Native Water Ball textures, sprite and sound. The black of the additive textures became alpha."})
    path = ASSETS / "manifest.json"
    manifest = json.loads(path.read_text())
    manifest["sprites"]["fx_waterball"] = sheet.relative_to(ASSETS).as_posix()
    manifest["sounds"]["wizard_waterball"] = sound.relative_to(ASSETS).as_posix()
    path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")
    print(sheet.read_text())


if __name__ == "__main__":
    main()
