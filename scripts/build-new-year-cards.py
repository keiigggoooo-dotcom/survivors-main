"""Pack the New Year Festival cards (docs/new-year-cards.md). Amatsu Kaphas share the Kapha card.
Pounded Mochi has no client card: its art is ours, docs/new-year-cards/mochi.svg.

python3 scripts/build-new-year-cards.py --source /path/to/RAGNAROK_261002-assets
"""
import argparse
import json
from pathlib import Path

from PIL import Image

from build_pyramid_assets import ASSETS, source_metadata
from ro_asset_packing import save_png
from ro_client_assets import Client

MOCHI = Path(__file__).resolve().parent.parent / "docs/new-year-cards/mochi.png"
CARDS = {
    4286: ("Karakasa", "Armor", ["Armor +1.", "Every 10 seconds an umbrella blocks the next projectile."]),
    4231: ("Increase Soil", "Shield", ["Damage taken from minibosses and MVPs -5%."]),
    4175: ("Poison Toad", "Accessory", ["Melee physical damage +8%."]),
    4215: ("Blazer", "Accessory", ["5% chance on hit to burn the target for 3 seconds."]),
    4160: ("Firelock Soldier", "Shoes", ["Ranged physical damage +8%.", "On shoes refined to +9 or higher, another +2%."]),
    4208: ("Miyabi Doll", "Shoes", ["INT +3.", "Cold Bolt, Frost Diver, Frost Nova and Storm Gust damage +6%."]),
    4230: ("Shinobi", "Accessory", ["AGI +3.", "5% chance when taking physical damage to vanish for 2 seconds."]),
    4282: ("Tengu", "Accessory", ["Meat healing +15%.", "Picking up meat gives movement speed +10% for 5 seconds."]),
    95103: ("Pounded Mochi", "Headgear", ["LUK +3.", "Max HP +30."]),
    4431: ("Kasa", "Garment", ["Flee +3%.", "8% chance on a physical hit to cast Lv 5 Fire Bolt."]),
    4263: ("Samurai Specter", "Weapon", ["Damage +20%.", "Per-second HP recovery does not work.",
                                         "Every 10 seconds you lose 3% of max HP."]),
}


def fill_corners(image):
    """The client keys the corners with magenta. Card thumbnails are opaque, so give them the frame's color."""
    pixels = image.load()
    for y in (*range(8), *range(image.height - 8, image.height)):
        row = range(8)
        for side in (row, [image.width - 1 - x for x in row]):
            keyed = [x for x in side if pixels[x, y][3] == 0 or (pixels[x, y][0] > 240 and pixels[x, y][1] < 16 and pixels[x, y][2] > 240)]
            frame = next(x for x in side if x not in keyed)
            for x in keyed:
                pixels[x, y] = pixels[frame, y]
    return image.convert("RGB")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True)
    client = Client(parser.parse_args().source.resolve())
    path = ASSETS / "manifest.json"
    manifest = json.loads(path.read_text())
    table = client.read("data/num2cardillustnametable.txt").decode("cp949", errors="replace")
    names = {k: v for k, v, *_ in (line.split("#") for line in table.splitlines() if "#" in line)}
    for number, (name, slot, effects) in CARDS.items():
        key = str(number)
        if number == 95103:
            image, metadata = fill_corners(Image.open(MOCHI).convert("RGBA")), None
        else:
            source = f"data/texture/유저인터페이스/cardbmp/{names[key]}.bmp"
            image, metadata = fill_corners(client.image(source, transparent=True).convert("RGBA")), source_metadata(source)
        if image.size != (300, 400):
            raise ValueError("Unexpected card dimensions for " + key)
        save_png(image, ASSETS / f"cards/{key}.png", metadata)
        manifest["cards"][key] = {
            "name": name + " Card", "image": f"cards/{key}.png",
            "description": effects + ["_______________________", "Type: Card", "Compound on: " + slot, "Weight: 1"],
        }
    path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")


if __name__ == "__main__":
    main()
