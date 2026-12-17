"""Import Glast Heim (gl_chyard) terrain, props, monsters and BGM from an extracted RO client.

python3 scripts/build-glast-heim-map.py --source /path/to/RAGNAROK_261002-assets
Build dependencies: Pillow and numpy. Runtime needs only the exported web assets.
"""
import json
import shutil

from build_native_stage import import_native_stage
from build_pyramid_assets import ASSETS

# The Churchyard is Dark Lord's own floor and home to Ghoul and Wraith. Of the Glast Heim
# maps it is the open one: a ring of wide paths around a central cross, 56,878 walkable
# cells in one component and no rooms that close on narrow doors. glast_01 (the outer
# city) is larger but cut up by the moat and gardens; gl_cas01, gl_knt01/02 and gl_cas02
# are corridors and small halls; gl_step is a maze.
MAP = "gl_chyard"
FOLDER = "glast_heim"
# (asset id, client sprite name). The game's own monsters with native 8-direction art
# replace the borrowed, recoloured Zombie, Whisper, Soldier Skeleton and Osiris sprites.
MONSTERS = (("ghoul", "ghoul"), ("wraith", "wraith"), ("khalitzburg", "khalitzburg"),
            ("abysmal_knight", "knight_of_abyss"), ("dark_lord", "dark_lord"))
# The earlier stand-in: Prontera's castle district recoloured as glast_01.
RETIRED_MAP = "glast_01"


def main():
    import_native_stage(MAP, FOLDER, MONSTERS, __doc__)
    manifest_path = ASSETS/"manifest.json"
    manifest = json.loads(manifest_path.read_text())
    if manifest["maps"].pop(RETIRED_MAP, None):
        manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2)+"\n")
    shutil.rmtree(ASSETS/f"maps/{RETIRED_MAP}", ignore_errors=True)


if __name__ == "__main__":
    main()
