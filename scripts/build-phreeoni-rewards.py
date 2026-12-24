"""Pack Phreeoni's rewards: the pet's native idle and walk actions, its egg icon and the card.

python3 scripts/build-phreeoni-rewards.py --source /path/to/RAGNAROK_261002-assets

Run after build-phreeoni-map.py: the pet shares the boss's sounds.
"""
import argparse
import json
from pathlib import Path

from build_pyramid_assets import ASSETS, build_sprite, source_metadata
from ro_asset_packing import save_png, shared_sound_files
from ro_client_assets import Client

CARD, EGG = "4121", "9151"  # The egg has no item in the original game's server data, so the number is ours.
UI = "data/texture/유저인터페이스/"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True)
    client = Client(parser.parse_args().source.resolve())
    path = ASSETS / "manifest.json"
    manifest = json.loads(path.read_text())

    manifest["sprites"]["phreeoni_pet"] = "sprites/phreeoni_pet.json"
    target = ASSETS / manifest["sprites"]["phreeoni_pet"]
    report = build_sprite(client, target.stem, target.parent, manifest,
                          source="data/sprite/몬스터/phreeoni", folder="sograt_desert",
                          sound_files=shared_sound_files(ASSETS, manifest),
                          truecolor=True, states=("idle", "walk"))
    print(json.dumps(report, ensure_ascii=False))

    source = UI + "item/phreeoni_egg.bmp"
    save_png(client.image(source, transparent=True), ASSETS / f"items/{EGG}.png", source_metadata(source))
    manifest["items"][EGG] = {
        "name": "Phreeoni Egg", "slots": 0, "icon": f"items/{EGG}.png",
        "description": ["Join a successful dungeon boss hunt in Sograt Desert to receive Phreeoni’s egg at settlement if you do not own one yet.", "Type: Monster Egg"],
    }

    source = UI + "cardbmp/프리오니카드.bmp"
    image = client.image(source)
    if image.size != (300, 400):
        raise ValueError("Unexpected card dimensions")
    save_png(image, ASSETS / f"cards/{CARD}.png", source_metadata(source))
    manifest["cards"][CARD] = {
        "name": "Phreeoni Card", "image": f"cards/{CARD}.png",
        "description": ["Damage +10%.", "DEX +5.", "_______________________", "Type: Card", "Compound on: Weapon", "Weight: 1"],
    }
    path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")


if __name__ == "__main__":
    main()
