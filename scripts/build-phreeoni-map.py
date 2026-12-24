"""Import the Sograt Desert field (moc_fild17), Phreeoni and its neighbours from an extracted RO client.

python3 scripts/build-phreeoni-map.py --source /path/to/RAGNAROK_261002-assets
Build dependencies: Pillow and numpy. Runtime needs only the exported web assets.
"""
from build_native_stage import import_native_stage
from build_pyramid_assets import MapCrop

# North-up GAT cells. Only the open sand in the middle of the desert, so the boss
# is never far away. The land goes on around it as scenery, darker, because
# nothing else shows where the arena ends.
DESERT = MapCrop(
    bounds=(94, 76, 286, 274),
    rooms=((134, 128, 246, 234),),
    start=(174, 191),
    outside=.45,
)
MONSTERS = tuple((name, name) for name in ("phreeoni", "hode", "scorpion", "frilldora", "magnolia"))
# Phreeoni's sixth native action opens his mouth and then spins his tongue like a
# disc. The swallow and the whirlwind each loop their own part of it.
CLIPS = {"phreeoni": {"inhale": (5, 5, 10), "whirl": (5, 11, 18)}}

if __name__ == "__main__":
    import_native_stage("moc_fild17", "sograt_desert", MONSTERS, __doc__, crop=DESERT, clips=CLIPS)
