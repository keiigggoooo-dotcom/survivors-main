"""Import Labyrinth Forest (prt_maze02) terrain, props, monsters and BGM from an extracted RO client.

python3 scripts/build-labyrinth-map.py --source /path/to/RAGNAROK_261002-assets
Build dependencies: Pillow and numpy. Runtime needs only the exported web assets.
"""
from build_native_stage import import_native_stage

# prt_maze03 (Baphomet's floor) is split by tree walls into rooms of at most 692 walkable
# cells that the server joins with warps the client does not ship. prt_maze02 is one
# connected forest (~9,500 cells) with the same BGM, so the stage plays there.
MAP = "prt_maze02"
FOLDER = "labyrinth"
# prt_maze03 (Baphomet floor) residents listed in the client's navigation data (navi_mob_tw.lub) that
# the game did not ship yet. Baphomet, Ghostring and Vagabond Wolf already use client art.
MONSTERS = (("side_winder", "side_winder"), ("hunter_fly", "hunter_fly"), ("mantis", "mantis"),
            ("stem_worm", "stem_worm"), ("killer_mantis", "killer_mantis"), ("baphomet_jr", "baphomet_"))


def main():
    import_native_stage(MAP, FOLDER, MONSTERS, __doc__)


if __name__ == "__main__":
    main()
