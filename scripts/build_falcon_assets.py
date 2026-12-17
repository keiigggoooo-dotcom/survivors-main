"""Import the Hunter's falcon from an extracted RO client as an indexed character part.

python3 scripts/build-falcon-sprite.py --source /path/to/RAGNAROK_261002-assets
Build dependencies: Pillow and numpy. Runtime needs only the exported web assets.

The client draws the falcon from data/sprite/이팩트/매 (byte-identical to 몬스터/매):
actions 0-7 are the eight-direction idle loop (the bird keeps flapping: wings up,
spread, folded, spread, up) and actions 8-15 the eight-direction glide. The part keeps the client palette and
pixel indices, like the other character parts, so it renders through the same
loader as carts and headgear.
"""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
from PIL import Image

from ro_client_assets import Client, read_actions, read_sprite_indexed
from ro_asset_packing import save_png
from build_pyramid_assets import ASSETS, dump, source_metadata

SOURCE = "data/sprite/이팩트/매"
FOLDER = "parts/falcon"
NAME = "falcon"
# Where the falcon sits, as the position of its ACT origin relative to the character's
# feet, per RO direction (0 = facing the camera, then clockwise: SW, W, NW, N, NE, E, SE).
# Measured on in-game screenshots of the original client: the bird hovers beside the
# Hunter's left shoulder, claws at about eye level (74 px above the feet) and its body
# clear of the Hunter's (about 36 px out from the body's centre when facing the camera). The
# other directions follow the left shoulder around the body.
SHOULDER = ((33, -82), (24, -82), (10, -83), (-24, -82), (-33, -82), (-24, -83), (-10, -83), (24, -83))
# In those screenshots the bird is turned a step clockwise from the Hunter, toward the head.
FACING_STEP = 1
HEAD_ANCHOR = {"m": ((1, -56), (-4, -57), (-6, -57), (10, -74), (11, -73), (-9, -74), (7, -56), (6, -57))}


def build(client, target):
    frames_ix, palette = read_sprite_indexed(client.read(SOURCE + ".spr"))
    actions, _ = read_actions(client.read(SOURCE + ".act"))
    if len(actions) != 16:
        raise ValueError(f"Expected 16 falcon actions, found {len(actions)}")
    cells, lookup = [], {}

    def cell(layer):
        if layer["index"] < 0 or layer["kind"]:
            raise ValueError("Unexpected falcon ACT layer")
        if (layer["sx"], layer["sy"], layer["angle"]) != (1.0, 1.0, 0) or layer["color"] != (255, 255, 255, 255):
            raise ValueError("Falcon ACT layer uses transforms this importer does not reproduce")
        key = (layer["index"], bool(layer["mirror"]), layer["x"], layer["y"])
        if key not in lookup:
            pixels = frames_ix[layer["index"]]
            if layer["mirror"]:
                pixels = pixels[:, ::-1]
            h, w = pixels.shape
            # ox/oy: the ACT origin inside the image, including the layer offset.
            lookup[key] = len(cells)
            cells.append((np.ascontiguousarray(pixels), w//2 - layer["x"], h//2 - layer["y"]))
        return lookup[key]

    def only(frame):
        layers = [layer for layer in frame[0] if layer["index"] >= 0]
        if len(layers) != 1:
            raise ValueError("Expected one falcon layer per frame")
        return cell(layers[0])

    land = [[only(frame) for frame in actions[d]["frames"]] for d in range(8)]
    glide = [[only(frame) for frame in actions[8 + d]["frames"]] for d in range(8)]
    # Shelf-pack the indexed cells with one pixel of padding.
    width = 512
    x = y = row = 0
    places = []
    for pixels, _, _ in cells:
        h, w = pixels.shape
        if x + w > width:
            x, y, row = 0, y + row + 1, 0
        places.append((x, y))
        x, row = x + w + 1, max(row, h)
    height = y + row
    indices = np.zeros((height, width, 4), dtype=np.uint8)
    frames = []
    for (pixels, ox, oy), (px, py) in zip(cells, places):
        h, w = pixels.shape
        view = indices[py:py + h, px:px + w]
        view[..., 0] = pixels
        view[..., 3] = np.where(pixels > 0, 255, 0)
        frames.append([px, py, w, h, int(ox), int(oy)])
    colours = palette.copy()
    colours[:, 3] = 255
    colours[0, 3] = 0
    target.mkdir(parents=True, exist_ok=True)
    meta = source_metadata(SOURCE + ".spr / .act")
    save_png(Image.fromarray(indices, "RGBA"), target / f"{NAME}.png", meta)
    save_png(Image.fromarray(colours.reshape(1, 256, 4), "RGBA"), target / f"{NAME}.pal.png", meta)
    head = HEAD_ANCHOR["m"]
    # The idle loop of the falcon's own direction, placed on the Hunter's shoulder. Every
    # frame shares the ACT origin, so the anchor of the first one places them all.
    perch = [land[(d + FACING_STEP) % 8] for d in range(8)]
    anchors = [(head[d][0] - SHOULDER[d][0], head[d][1] - SHOULDER[d][1]) for d in range(8)]
    exported = {
        # Character-part action: the first frame of the loop (wings raised), anchored like a head.
        "idle": {"delay": actions[0]["delay"], "dirs": [[[perch[d][0], *anchors[d]]] for d in range(8)]},
        # The loop the perched bird plays over the idle frame, at the same anchor.
        "perch": {"delay": actions[0]["delay"], "dirs": [[[f, *anchors[d]] for f in perch[d]] for d in range(8)]},
        # Free-flying actions for skill effects; anchors are unused there.
        "land": {"delay": actions[0]["delay"], "dirs": [[[f, 0, 0] for f in seq] for seq in land]},
        "glide": {"delay": actions[8]["delay"], "dirs": [[[f, 0, 0] for f in seq] for seq in glide]},
    }
    dump(target / f"{NAME}.json", {"image": f"{NAME}.png", "palette": f"{NAME}.pal.png", "palettes": 1,
                                   "frames": frames, "actions": exported})
    return {"source": SOURCE, "sourceFrames": len(frames_ix), "sourceActions": len(actions),
            "exportedFrames": len(frames), "atlasSize": [width, height], "shoulder": SHOULDER, "facingStep": FACING_STEP}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True)
    args = parser.parse_args()
    client = Client(args.source.resolve())
    target = ASSETS / FOLDER
    report = build(client, target)
    manifest_path = ASSETS / "manifest.json"
    manifest = json.loads(manifest_path.read_text())
    manifest["characters"]["falcon"] = f"{FOLDER}/{NAME}.json"
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")
    outputs = []
    for path in sorted(target.iterdir()):
        if path.is_file() and path.name != "import-provenance.json":
            data = path.read_bytes()
            outputs.append({"file": path.relative_to(ASSETS).as_posix(), "bytes": len(data),
                            "sha256": hashlib.sha256(data).hexdigest()})
    dump(target / "import-provenance.json", {
        "installer": "RAGNAROK_261002.exe",
        "installerSHA256": "3d4202eb52b885b94b4e84b40ae5669b97d0c3649a8302f2246d0d1af0e1dc71",
        "falcon": report, "sources": list(client.used.values()), "outputs": outputs,
        "notes": "Native SPR palette and pixel indices with ACT offsets and timing. The perched bird plays the "
                 "client's idle loop; its shoulder placement and facing were measured on in-game screenshots. "
                 "No generated artwork or recoloring."})
    print(json.dumps(report, ensure_ascii=False))


if __name__ == "__main__":
    main()
