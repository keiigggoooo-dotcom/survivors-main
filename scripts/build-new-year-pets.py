"""Pack the New Year Festival's four companions and their eggs from the original client.

python3 scripts/build-new-year-pets.py --source /path/to/RAGNAROK_261002-assets

Run after build-new-year-map.py: the companions share the bosses' sounds.
"""
import argparse
import json
from pathlib import Path

from PIL import Image

from build_pyramid_assets import ASSETS, build_sprite, source_metadata
from ro_asset_packing import save_png, shared_sound_files
from ro_client_assets import Client

UI = "data/texture/유저인터페이스/"
# Companion, monster sprite, egg item, English egg name and the client's egg picture. The client has
# eggs for the first three (idnum2itemresnametable.txt). It has none for the Samurai Specter, so the
# number is ours and it uses the shadow egg, like the other two shadow monsters.
SHADOW, NEUTRAL = "암속성알", "무속성알"
PETS = (("miyabi_ningyo", "miyabi_ningyo", "9048", "Miyabi Doll", SHADOW),
        ("shinobi", "shinobi", "9044", "Shinobi", SHADOW),
        ("event_ricecake", "event_ricecake", "9028", "Rice Cake", NEUTRAL),
        ("incantation_samurai", "incantation_samurai", "9152", "Samurai Specter", SHADOW))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True)
    client = Client(parser.parse_args().source.resolve())
    path = ASSETS / "manifest.json"
    manifest = json.loads(path.read_text())

    pictures = {}
    for name, monster, egg, title, picture in PETS:
        large = name == "incantation_samurai"
        # Only the companion's two actions, so the town never needs the full battle atlas. The
        # samurai is 276 px tall, and a companion never shows that size.
        manifest["sprites"][f"{name}_pet"] = f"sprites/{name}_pet.json"
        report = build_sprite(client, f"{name}_pet", ASSETS / "sprites", manifest,
                              source=f"data/sprite/몬스터/{monster}", folder="new_year",
                              sound_files=shared_sound_files(ASSETS, manifest), states=("idle", "walk"),
                              shrink=2 if large else 1)
        print(json.dumps(report, ensure_ascii=False))
        if large:
            # Shrinking blends the ghost's colours; 256 of them take a quarter of the space.
            sheet = ASSETS / f"sprites/{name}_pet.png"
            colours = Image.open(sheet).convert("RGBA").quantize(256, method=Image.Quantize.FASTOCTREE)
            save_png(colours.convert("RGBA"), sheet, source_metadata(f"data/sprite/몬스터/{monster}"))
        if picture not in pictures:
            pictures[picture] = f"items/{egg}.png", f"items/{egg}_art.png"
            for kind, target in zip(("item", "collection"), pictures[picture]):
                source = f"{UI}{kind}/{picture}.bmp"
                save_png(client.image(source, transparent=kind == "item"), ASSETS / target, source_metadata(source))
        icon, art = pictures[picture]
        manifest["items"][egg] = {
            "name": f"{title} Egg", "slots": 0, "icon": icon, "art": art,
            "description": [f"An egg in which a {title} rests. It drops in the New Year Festival.", "Type: Monster Egg"],
        }
    path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")


if __name__ == "__main__":
    main()
