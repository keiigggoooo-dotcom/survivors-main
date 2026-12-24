"""Pack the eight Nameless Island Abbey cards.

python3 scripts/build-nameless-abbey-cards.py --source /path/to/RAGNAROK_261002-assets
"""
import argparse
import json
from pathlib import Path

from build_pyramid_assets import ASSETS, source_metadata
from ro_asset_packing import save_png
from ro_client_assets import Client

CARDS = {
    4145: ("Beelzebub", "Accessory", ["Cast speed +15%.", "Magic damage +5%."]),
    4435: ("Zombie Slaughter", "Shoes", ["Damage to Demi-Human monsters and players +3%.", "Recover 3 HP on killing a monster.", "Max HP +3%."]),
    4436: ("Ragged Zombie", "Accessory", ["Damage to Demi-Human monsters and players +5%.", "Critical chance +3%."]),
    4437: ("Hell Poodle", "Accessory", ["Critical chance +2%.", "Healing from meat +20%."]),
    4438: ("Banshee", "Headgear", ["Soul Strike, Napalm Beat and Napalm Vulcan damage +15%."]),
    4439: ("Flame Skull", "Shield", ["-30% duration of enemy stuns, silence, slows and petrification."]),
    4440: ("Necromancer", "Weapon", ["INT +1.", "Magic damage +5%."]),
    4441: ("Fallen Bishop Hibram", "Shoes", ["Magic damage +6%."]),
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
