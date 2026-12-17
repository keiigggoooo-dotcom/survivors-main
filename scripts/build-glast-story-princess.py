"""Pack the native princess idle poses and the project's eight-direction walk cycle."""

import argparse
import json
from pathlib import Path

from collections import Counter

import numpy as np
from PIL import Image, ImageDraw, ImageOps
from PIL.PngImagePlugin import PngInfo

from build_pyramid_assets import ASSETS, build_sprite, dump
from ro_asset_packing import pack_sprite_atlas, save_png
from ro_client_assets import Client

SPRITE = "npc_princess_traveler"
SOURCE = "data/sprite/npc/4_f_khellisia"
# The native Acolyte walk includes a moving knee, waist and long skirt.
# Keep its footfalls together as one piece, then match the princess's dress.
WALK_BODY = "body_acolyte_f.json"
SKIRT = {6:(189,137,110),9:(177,121,93),10:(157,105,82),11:(137,87,65),
         12:(121,73,55),13:(100,59,43),14:(88,51,37),15:(73,45,40)}
APRON = {6:(255,246,217),9:(247,218,170),10:(231,187,143),11:(195,144,112),
         12:(169,123,97),13:(150,97,80),14:(117,76,65),15:(88,52,47)}
HEM = {57:(231,177,144),58:(202,149,114),59:(185,126,98),60:(151,98,71),
       61:(123,76,56),62:(103,63,49),63:(75,45,35)}
BOOTS = {64:(171,145,141),65:(148,120,119),66:(133,102,106),67:(121,87,94),
         68:(105,71,81),69:(92,59,70),70:(78,50,62),71:(62,37,50)}


def frame_from_atlas(atlas, frame):
    x, y, width, height, anchor_x, anchor_y, *flags = frame
    image = atlas.crop((x, y, x + width, y + height))
    if len(flags) > 1 and flags[1]:
        image = ImageOps.mirror(image)
    return image, (anchor_x, anchor_y)


def preserve_princess_top(image, back):
    # Follow the dress seam and keep the hands, bow, sleeves and front apron.
    end = ([(0, 50), (9, 55), (16, 57), (22, 55), (28, 53), (35, 52)] if back else
           [(0, 54), (7, 55), (14, 57), (20, 58), (23, 55), (30, 55), (35, 53)])
    mask = Image.new("L", image.size)
    ImageDraw.Draw(mask).polygon([(0,0),(35,0), *reversed(end)], fill=255)
    preserved = Image.new("RGBA", image.size)
    preserved.paste(image, (0, 0), mask)
    return preserved


def native_walk_body():
    parts = ASSETS / "parts"
    sheet = json.loads((parts / WALK_BODY).read_text())
    atlas = Image.open(parts / sheet["image"]).convert("RGBA")
    palette = np.asarray(Image.open(parts / sheet["palette"]).convert("RGBA"))[0]
    return sheet, atlas, palette


def walk_frames(native, direction, body):
    sheet, atlas, palette = body
    image, (anchor_x, anchor_y) = native
    back = direction in (3, 4, 5)
    top = preserve_princess_top(image, back)
    actions = sheet["actions"]["walk"]["dirs"][direction]
    neck_y = Counter(pose[2] for pose in actions).most_common(1)[0][0]
    origin_x, origin_y = 30, 96
    for pose in actions:
        frame_id, _, head_y, *_ = pose
        bitmap, (ax, ay) = frame_from_atlas(atlas, sheet["frames"][frame_id])
        pixels = np.asarray(bitmap)
        index = pixels[:, :, 0]
        rgba = palette[index].copy()
        rgba[:, :, 3] = pixels[:, :, 3]
        x = np.arange(bitmap.width)[None, :] - ax
        y = np.arange(bitmap.height)[:, None] - ay
        # Acolytes face the same way as the native princess idle poses. Keep
        # the panel pale at the front and shade the gathered cloth at the sides.
        apron = ((np.abs(x) <= 9) if direction == 0 else
                 (x < 2) if direction in (1, 2) else (x > -2)) & (not back)
        cloth = y < -6
        for index_id, colour in SKIRT.items():
            rgba[(index == index_id) & cloth & ~apron, :3] = colour
            rgba[(index == index_id) & cloth & apron, :3] = APRON[index_id]
        for index_id, colour in HEM.items():
            rgba[(index == index_id) & cloth, :3] = colour
        for index_id, colour in BOOTS.items():
            rgba[(index == index_id) & ~cloth, :3] = colour
        rgba[y[:, 0] < -33, :, 3] = 0

        frame = Image.new("RGBA", (60, 108))
        frame.alpha_composite(Image.fromarray(rgba), (origin_x - ax, origin_y - ay))
        # Follow the frame's own torso timing. This is the native body shift
        # on each planted step, along with its skirt and shoe motion.
        dy = max(-2, min(2, head_y - neck_y))
        frame.alpha_composite(top, (origin_x - anchor_x, origin_y - anchor_y + dy))
        box = frame.getbbox()
        yield frame.crop(box), (origin_x - box[0], origin_y - box[1])


def add_walk_cycle(target):
    path = target / (SPRITE + ".json")
    sheet = json.loads(path.read_text())
    png = target / sheet["image"]
    with Image.open(png) as atlas:
        atlas = atlas.convert("RGBA")
    idle = [frame_from_atlas(atlas, frame) for frame in sheet["frames"]]
    frames = list(idle)
    body = native_walk_body()
    idle_dirs = sheet["actions"]["idle"]["dirs"]
    views = [list(walk_frames(idle[idle_dirs[direction][0]], direction, body))
             for direction in range(8)]
    directions = []
    for view in views:
        directions.append(list(range(len(frames), len(frames) + len(view))))
        frames.extend(view)
    atlas, sheet["frames"], _ = pack_sprite_atlas(frames)
    sheet["actions"]["walk"] = {"delay": body[0]["actions"]["walk"]["delay"], "dirs": directions, "sounds": {}}
    meta = PngInfo()
    meta.add_text("source", SOURCE + ".spr / .act (idle and upper clothing), body_acolyte_f (eight-direction stride and lower cloth).")
    save_png(atlas, png, meta)
    dump(path, sheet)
    return list(atlas.size)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True)
    args = parser.parse_args()
    manifest_path = ASSETS / "manifest.json"
    manifest = json.loads(manifest_path.read_text())
    target = ASSETS / "sprites/story"
    target.mkdir(parents=True, exist_ok=True)
    report = build_sprite(Client(args.source.resolve()), SPRITE, target, manifest,
                          source=SOURCE, folder="story", truecolor=True, states=("idle",))
    report["atlasSize"] = add_walk_cycle(target)
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")
    print(json.dumps({**report, "walkFramesPerDirection": 8}, ensure_ascii=False))


if __name__ == "__main__":
    main()
