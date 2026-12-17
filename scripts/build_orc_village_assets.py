"""Import Orc Village (gef_fild10) terrain, props, monsters and BGM from an extracted RO client.

python3 scripts/build-orc-village-map.py --source /path/to/RAGNAROK_261002-assets
Build dependencies: Pillow and numpy. Runtime needs only the exported web assets.
"""
from build_native_stage import import_native_stage

MAP = "gef_fild10"
FOLDER = "orc_village"
# Native Orc Village residents that the game did not ship yet. The other residents
# (Orc Warrior, Orc Lady, Orc Skeleton, High Orc, Orc Hero) already use client art.
MONSTERS = (("orc_baby", "orc_baby"), ("orc_archer", "orc_archer"))


def main():
    import_native_stage(MAP, FOLDER, MONSTERS, __doc__)


if __name__ == "__main__":
    main()
