"""Build the three floors of Nameless Island Abbey and its undead from the local client data."""
from build_native_stage import import_native_stage
from build_pyramid_assets import FloorPlan


if __name__ == "__main__":
    # The three native maps share one canvas, 20 GAT cells apart and clear of the camera margin. ABBEY_FLOORS in
    # standalone-nameless-abbey.js uses the same GAT corners. Each floor is only part of the native map: the four rooms in the
    # south of floor 1, the pillared hall south of the crossing on floor 2, and the altar rooms in the south-west
    # corner of Beelzebub's floor. The crop shuts off the two rooms beside the stairs of the hall. The hero starts
    # where the halls of floor 1 meet.
    plan = FloorPlan(500, 210, (("abbey01", 103, 116), ("abbey02", 259, 96), ("abbey03", 375, 40)), (287, 298),
                     crops={"abbey01": (196, 232, 332, 392), "abbey02": (88, 142, 212, 294), "abbey03": (0, 120, 70, 190)},
                     cuts={"abbey02": ((88, 260, 122, 294), (178, 260, 212, 294))})
    # The extracted data has no external BGM directory. Share the Glast Heim theme.
    actors = (("zombie_slaughter", "zombie_slaughter"), ("ragged_zombie", "ragged_zombie"),
              ("hell_poodle", "hell_poodle"), ("banshee", "banshee"), ("flame_skull", "flame_skull"),
              ("necromancer", "necromancer"), ("fallen_bishop", "fallingbishop"), ("beelzebub", "beelzebub_"))
    import_native_stage("nameless_abbey", "abbey_03", actors, __doc__, shared_bgm="glast_heim", drop_black=True, plan=plan)
