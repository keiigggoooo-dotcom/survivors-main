"""Pack the seven Turtle Island cards.

python3 scripts/build-turtle-island-cards.py --source /path/to/RAGNAROK_261002-assets
"""
import argparse
import json
from pathlib import Path

from build_pyramid_assets import ASSETS, source_metadata
from ro_asset_packing import save_png
from ro_client_assets import Client

CARDS = {
    4220: ("Solider", "Armor", ["Armor +3.", "VIT +1."]),
    4246: ("Assulter", "Weapon", ["STR +2.", "Critical chance +6%."]),
    4305: ("Turtle General", "Weapon", ["Physical damage +12%."]),
    4311: ("Permeter", "Headgear", ["Armor +2."]),
    4315: ("Pest", "Armor", ["INT +2.", "Max HP +40."]),
    4319: ("Freezer", "Shoes", ["Max HP +100."]),
    4331: ("Heater", "Accessory", ["Critical chance +4%."]),
}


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
        source = f"data/texture/유저인터페이스/cardbmp/{names[key]}.bmp"
        image = client.image(source)
        if image.size != (300, 400):
            raise ValueError("Unexpected card dimensions for " + key)
        save_png(image, ASSETS / f"cards/{key}.png", source_metadata(source))
        manifest["cards"][key] = {
            "name": name + " Card", "image": f"cards/{key}.png",
            "description": effects + ["_______________________", "Type: Card", "Compound on: " + slot, "Weight: 1"],
        }
    path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")


if __name__ == "__main__":
    main()
