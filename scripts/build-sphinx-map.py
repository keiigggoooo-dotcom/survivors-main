"""Build the Pharaoh's chamber of Sphinx Dungeon B5 and its monsters from the local client data."""
from build_native_stage import import_native_stage
from build_pyramid_assets import MapCrop


# North-up GAT cells. Keep the walled chamber in the middle of in_sphinx5: the
# gallery around it, the inner hall and the ramp down to the throne. The rings
# of the maze outside stay as scenery: the battle keeps the hero and the monsters
# 14 cells inside the map edge, so the crop leaves 16 around the chamber.
CHAMBER = MapCrop(
    bounds=(46, 46, 154, 154),
    rooms=((62, 62, 138, 138),),
    start=(100, 64),
)


if __name__ == "__main__":
    actors = tuple((name, name) for name in ("zerom", "requiem", "pasana", "marduk", "minorous", "anubis", "pharaoh"))
    # The extracted data has no external BGM directory. Share the theme of the Pyramid.
    import_native_stage("in_sphinx5", "in_sphinx5", actors, __doc__, crop=CHAMBER, shared_bgm="glast")
