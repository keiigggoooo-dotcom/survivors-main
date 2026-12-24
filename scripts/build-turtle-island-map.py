"""Build Turtle Island (tur_dun01) and its monsters from the local client data."""
from build_native_stage import import_native_stage


if __name__ == "__main__":
    actors = tuple((name, name) for name in ("pest", "permeter", "solider", "heater", "freezer", "assulter", "turtle_general"))
    # The whole island, from the pier in the south to the cave in the north, with its own theme.
    import_native_stage("tur_dun01", "tur_dun01", actors, __doc__, start=(154, 254), water=True,
                        # Palm leaves hid the hero and the attack warnings on a fifth of the floor.
                        canopy_models=("거북_나무잎.rsm",))
