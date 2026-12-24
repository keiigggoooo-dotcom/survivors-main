"""Convert the selected STR animations from the supplied PC client for the battle renderer."""
import argparse
from hashlib import sha256
import json
import math
from pathlib import Path
import struct

import numpy as np
from PIL import Image

from ro_asset_packing import save_png
from ro_client_assets import Client, Reader
from ro_skill_composites import build_composites

ASSETS = Path(__file__).resolve().parents[1] / "ro-survivors-frontend-2026-12-02/assets"
OUTPUT = ASSETS / "str/skills"
# Envenom already ships with the game. Keep the PC filenames as animation keys
# except when the client uses a non-ASCII name or reuses a basename.
SOURCES = {name: name for name in """
brandish brandish2 pierce spearboomerang autocounter bowling shield_charge holy_cross
firepillar firepillarbomb stormgust storm_min lord claymore sandman sanctuary safetywall
benedictio magnus impositio magnificat sonicblow venomdust strip_weapon steal_coin
weaponperfection asum melt freezing lexaeterna gloria poisonreact poisonreact_1st
strip_armor crashearth cart gloria_min lexaeterna_min magnificat_min weaponperfection_min
earthhit holyhit cross mvp
""".split()}
SOURCES["chaincombo"] = "연환"
SOURCES["lord_min"] = "lord_of_vermillion/lord_of_vermillion"
SOURCES["soulburn"] = "소울번"
for name in ("solar_burst", "fullmoon_kick", "newmoon_kick", "falling_star"):
    SOURCES[name] = f"{name}/{name}"
for name, parts in {
    "new_axetornado": ("", "_bottom"),
    "new_axeboomerang": ("", "_cast", "_cast_bottom", "_hit"),
    "new_rush_quake": ("", "_bottom", "_hit"),
}.items():
    for part in parts:
        key = name + part
        file = name if key == "new_rush_quake_bottom" else key
        SOURCES[key] = f"{name}/{key}/{file}"
        if name == "new_axetornado" or (name == "new_axeboomerang" and part in ("", "_hit")):
            SOURCES[key + "_min"] = "mineffect/" + SOURCES[key]


def texture(client, source, cache):
    if source in cache:
        return cache[source]
    image = client.image(source, transparent=source.lower().endswith(".bmp"))
    if source.lower().endswith(".bmp") and source.lower() != "data/texture/effect/mvp.bmp":
        # The MVP lettering uses magenta transparency and normal blending.
        # Other STR bitmaps contain brightness on black. Store the equivalent straight
        # colour and opacity for the renderer's premultiplied blending.
        rgba = np.array(image)
        rgb = rgba[:, :, :3].astype(np.uint16)
        value = rgb.max(axis=2)
        rgba[:, :, 3] = np.minimum(value, rgba[:, :, 3])
        rgba[:, :, :3] = ((rgb * 255 + value[:, :, None] // 2) //
                           np.maximum(value[:, :, None], 1))
        image = Image.fromarray(rgba)
    return store_image(image, source, cache)


def store_image(image, source, cache):
    digest = sha256(struct.pack("<II", *image.size) + image.tobytes()).hexdigest()[:20]
    name = f"t-{digest}.png"
    if name not in cache.values():
        save_png(image, OUTPUT / name)
    cache[source] = name
    return name


def convert(client, path, cache):
    reader = Reader(client.read(path))
    if reader.take(4) != b"STRM" or reader.one() != 0x94:
        raise ValueError(f"Unsupported STR version: {path}")
    fps, last, count = reader.unpack("3I")
    reader.take(16)
    layers = []
    for _ in range(count):
        tex = [texture(client, path.rsplit("/", 1)[0] + "/" + reader.string(128), cache)
               for _ in range(reader.one())]
        keys = []
        for _ in range(reader.one()):
            k = reader.unpack("ii2f8f8ffi6f3i")
            # Single-texture Rush Quake layers store infinity as their unused
            # texture stepping rate. There is no texture change in this mode.
            delay = 0 if len(tex) == 1 and k[21] == 0 and math.isinf(k[22]) else k[22]
            # The web player expects degrees for both poses and per-frame deltas.
            keys.append(dict(f=k[0], t=k[1], pos=k[2:4], uv=k[4:12], xy=k[12:20],
                             af=k[20], ani=k[21], d=delay, a=k[23] * 360 / 1024, c=k[24:28],
                             add=k[29] in (2, 7)))
        layers.append(dict(tex=tex, keys=keys))
    if reader.at != len(reader.data):
        raise ValueError(f"Unexpected STR data: {path}")
    return dict(fps=fps, maxKey=last, layers=layers)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True)
    args = parser.parse_args()
    client = Client(args.source.resolve())
    OUTPUT.mkdir(parents=True, exist_ok=True)
    cache = {}
    (ASSETS / "sounds/st_mvp.wav").write_bytes(client.read("data/wav/effect/st_mvp.wav"))
    for name, source in SOURCES.items():
        data = convert(client, f"data/texture/effect/{source}.str", cache)
        dst = OUTPUT / f"{name}.json"
        dst.write_text(json.dumps(data, separators=(",", ":"), allow_nan=False) + "\n")
    clips = build_composites(client, cache, texture, store_image, convert)
    for name, data in clips.items():
        dst = OUTPUT / f"mix_{name}.json"
        dst.write_text(json.dumps(data, separators=(",", ":"), allow_nan=False) + "\n")
    print(f"{len(SOURCES)} STR animations, {len(clips)} composites, {len(set(cache.values()))} shared textures")


if __name__ == "__main__":
    main()
