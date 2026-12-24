"""Import the New Year Festival's gacha items from an extracted RO client: New Year and Amatsu
headgear as cosmetics (male and female character parts), the festival balls and their fragments.

python3 scripts/build-new-year-cosmetics.py --source /path/to/RAGNAROK_261002-assets
Build dependencies: Pillow and numpy. Runtime needs only the exported web assets.

Sprite resource names come from the client's idnum2itemresnametable.txt and the zh-TW names
from its idnum2itemdisplaynametable.txt. The parts are exported like the Snow Festival's
(build_xmas_cosmetics.py).
"""
import argparse
import hashlib
import json
import re
from pathlib import Path

from build_pyramid_assets import ASSETS, dump
from build_xmas_cosmetics import build_icon, build_part
from ro_client_assets import Client

# (item id, slot, English name). Names in other languages live in extensions/new-year/texts.js.
COSMETICS = (
    # Wish Capsule: the shrine's foxes, cherry blossoms and festival stalls.
    (20262, "head_top", "Fox Ear Bell Ribbon"), (5458, "head_top", "Pinwheel Hat"), (5575, "head_top", "Rice Ball Hat"),
    (5673, "head_top", "Hometown Cherry Blossom"), (5768, "head_top", "Cherry Blossom Crown"),
    (18834, "head_top", "Cherry Blossom Hairpin"), (19804, "head_top", "Red Pinwheel Hairpin"),
    (20284, "head_top", "Cherry Blossom Hat"), (18712, "head_low", "Folding Fan in Mouth"),
    # New Year Capsule: fireworks and Amatsu masks.
    (18940, "head_top", "Lifelike Fireworks Hat"), (19806, "head_top", "Flashy Romantic Hairpin"),
    (5069, "head_top", "Fox Mask"), (5933, "head_mid", "Crow Tengu Mask"), (20047, "head_mid", "Wishing Cherry Blossom"),
    (19112, "head_low", "Tengu Scroll"),
    # Sealed Capsule: the Samurai Specter's armour, and the hood of those who call the dead.
    (18661, "head_top", "Japanese Samurai Helm"), (5502, "head_top", "Necromancer's Hood"), (5767, "head_low", "Samurai Mask"),
)
# Gacha materials: the balls, the fragments a duplicate cosmetic leaves and the amulet they make.
MATERIALS = ((14712, "Wish Capsule"), (14408, "New Year Capsule"), (22891, "Sealed Capsule"),
             (12311, "Large Cherry Blossom Branch"), (12018, "Firecracker"), (7023, "Blade Lost in Darkness"),
             (6499, "Shrine Amulet"))
TABLES = "grf-content/data/data/"
RESOURCES, NAMES = TABLES + "idnum2itemresnametable.txt", TABLES + "idnum2itemdisplaynametable.txt"


def read_table(data, encoding):
    return {int(key): value for key, value in re.findall(r"(?m)^(\d+)#([^#\r\n]*)#", data.decode(encoding, "replace"))}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True)
    root = parser.parse_args().source.resolve()
    client = Client(root)
    tables = {name: (root / name).read_bytes() for name in (RESOURCES, NAMES)}
    resources, names = read_table(tables[RESOURCES], "cp949"), read_table(tables[NAMES], "cp950")
    manifest_path = ASSETS / "manifest.json"
    manifest = json.loads(manifest_path.read_text())
    target = ASSETS / "parts/equip"
    report, outputs = [], []
    for item_id, slot, name in COSMETICS:
        resource = resources[item_id]
        parts = {g: build_part(client, resource, g, target, f"acc_{item_id}_{g}") for g in ("m", "f")}
        icon = build_icon(client, resource, item_id)
        position = {"head_top": "Upper", "head_mid": "Middle", "head_low": "Lower"}[slot]
        manifest["equipment"]["headgear"][str(item_id)] = {g: f"parts/equip/acc_{item_id}_{g}.json" for g in ("m", "f")}
        manifest["items"][str(item_id)] = {"name": name, "slots": 0, "icon": f"items/{item_id}.png", "description": [
            "A New Year costume from the festival in Amatsu.", "_______________________",
            "Type: Costume", f"Position: {position}", "Weight: 0"]}
        report.append({"id": item_id, "slot": slot, "resource": resource, "zh": names[item_id], "icon": icon, **parts})
        for g in ("m", "f"):
            exts = (".json", ".png") if parts[g].get("fullColour") else (".json", ".png", ".pal.png")
            outputs += [f"parts/equip/acc_{item_id}_{g}{ext}" for ext in exts]
        outputs.append(f"items/{item_id}.png")
    for item_id, name in MATERIALS:
        icon = build_icon(client, resources[item_id], item_id)
        manifest["items"][str(item_id)] = {"name": name, "slots": 0, "icon": f"items/{item_id}.png", "description": [
            "From the New Year Festival in Amatsu: open it with the Shrine Maiden in the plaza.",
            "_______________________", "Weight: 0"]}
        report.append({"id": item_id, "material": name, "zh": names[item_id], "icon": icon})
        outputs.append(f"items/{item_id}.png")
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")
    files = [{"file": f, "bytes": (ASSETS / f).stat().st_size, "sha256": hashlib.sha256((ASSETS / f).read_bytes()).hexdigest()}
             for f in sorted(outputs)]
    sources = [*client.used.values(), *({"file": name, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}
                                        for name, data in tables.items())]
    dump(target / "new-year-import-provenance.json", {
        "installer": "RAGNAROK_261002.exe", "installerSHA256": "3d4202eb52b885b94b4e84b40ae5669b97d0c3649a8302f2246d0d1af0e1dc71",
        "items": report, "sources": sources, "outputs": files,
        "notes": "Native SPR palette and pixel indices with ACT offsets and anchors (full-colour parts, without a palette, "
                 "for headgear with truecolor frames); client item icons with the magenta key made transparent. "
                 "No generated artwork or recoloring."})
    print(json.dumps({"cosmetics": len(COSMETICS), "materials": len(MATERIALS), "outputs": len(files)}))


if __name__ == "__main__":
    main()
