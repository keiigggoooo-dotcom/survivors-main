"""Pack the four new Ice Dungeon cards. Snowier and the Ice Titan keep their Snow Festival cards.

python3 scripts/build-ice-dungeon-cards.py --source /path/to/RAGNAROK_261002-assets
"""
import argparse
import json
from pathlib import Path

from build_pyramid_assets import ASSETS, source_metadata
from ro_asset_packing import save_png
from ro_client_assets import Client

CARDS = {
    4216: ("Sasquatch", "Armor", ["VIT +2.", "Max HP +60."]),
    4416: ("Siroma", "Accessory", ["INT +3."]),
    4418: ("Gazeti", "Accessory", ["DEX +2.", "Cooldowns -3%."]),
    4419: ("Ktullanux", "Armor", ["INT +4.", "Cooldowns -6%."]),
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
