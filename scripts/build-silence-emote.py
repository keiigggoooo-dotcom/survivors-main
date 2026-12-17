"""Export the held three-dot frame of the game's original a10 emote."""

import json
from PIL import Image

from build_pyramid_assets import ASSETS, source_metadata
from ro_asset_packing import save_png


def main():
    sheet_path = ASSETS / "sprites/fx_emotion.json"
    sheet = json.loads(sheet_path.read_text())
    frames = sheet["actions"]["a10"]["dirs"][0]
    x, y, width, height, *_ = sheet["frames"][frames[len(frames) // 2]]
    with Image.open(sheet_path.with_name(sheet["image"])) as atlas:
        frame = atlas.convert("RGBA").crop((x, y, x + width, y + height))
    save_png(frame, ASSETS / "fxtex/tex_silence_mark.png",
             source_metadata("data/sprite/이팩트/emotion.spr / .act, a10"))


if __name__ == "__main__":
    main()
