"""Import Amatsu Field (ama_fild01) terrain, props, monsters and BGM from an extracted RO client.

python3 scripts/build-new-year-map.py --source /path/to/RAGNAROK_261002-assets
Build dependencies: Pillow and numpy. Runtime needs only the exported web assets.
"""
from dataclasses import replace
import math

from build_native_stage import import_native_stage
from build_pyramid_assets import MapCrop, walkable_cells

# Amatsu Field: a shrine on the lake, torii, bamboo and cherry trees.
MAP = "ama_fild01"
FOLDER = "new_year"
# Amatsu residents from the client's navigation data (navi_mob_tw.lub), with Mi Gao, the Blazer and
# the rice cake that Japan's server pounds in Amatsu every New Year's Eve (モチリン).
# The Kapha is already in the game (sprites/kapha).
MONSTERS = (("karakasa", "karakasa"), ("increase_soil", "increase_soil"), ("poison_toad", "poison_toad"),
            ("blazzer", "blazzer"), ("antique_firelock", "antique_firelock"),
            ("miyabi_ningyo", "miyabi_ningyo"), ("shinobi", "shinobi"), ("tengu", "tengu"),
            ("event_ricecake", "event_ricecake"), ("kasa", "kasa"), ("incantation_samurai", "incantation_samurai"))
NPCS = (("npc_shrine_maiden", "4_f_jpnmu"),)
# Night lights: the stone lanterns along the paths and at the shrine.
LIGHTS = ("일본_석탑.rsm",)


# North-up GAT cells: the lake shrine, its bridge and the shore at its foot. The rest of the field is
# gone; the meadow in the north-east corner is cut off by the lake.
BLOCK = (94, 42, 248, 208)
# The camera sees past the block, so the lake goes on around it. The start is the foot of the bridge.
LAKE = MapCrop(bounds=(34, 2, 308, 268), rooms=(BLOCK,), start=(174, 191))


class LakeIsland:
    """Cut the field down to BLOCK and let its borders slope into the lake, which surrounds it.
    Inside the block every tile, light and prop is native. Lengths are in GND tiles (two GAT cells)."""
    BANK, DEPTH = 3, 22
    # A lake floor tile west of the bridge.
    FLOOR = (66, 60)
    minimap_bounds = BLOCK
    note = ("The field is cut down on purpose to the shrine, its lake and the shore: outside that block "
            "the land sinks into the lake, using the map's own tiles.")

    def apply(self, ground, native, instances):
        size = ground.width
        if (ground.height, size) != (200, 200):
            raise ValueError("Unexpected Amatsu Field size")
        x0, y0, x1, y1 = (v//2 for v in BLOCK)
        cubes, cells = list(ground.cubes), native.copy()
        original = ground.cubes
        cube = lambda x, y: original[(size-1-y)*size+x]
        floor = cube(*self.FLOOR)[4]

        def height(cx, cy):
            """The ground at a tile corner: the block's own border, sinking to the lake floor."""
            bx, by = min(x1, max(x0, cx)), min(y1, max(y0, cy))
            tx, ty = min(x1-1, bx), min(y1-1, by)
            # South-west, south-east, north-west and north-east corners, as in the GND.
            edge = cube(tx, ty)[(0 if by > ty else 2)+(1 if bx > tx else 0)]
            t = min(1, math.hypot(cx-bx, cy-by)/self.BANK)
            t = t*t*(3-2*t)
            return edge*(1-t)+self.DEPTH*t

        for y in range(size):
            for x in range(size):
                if x0 <= x < x1 and y0 <= y < y1:
                    # The walls between the block and the land that is gone.
                    if x == x1-1 or y == y0:
                        c = cube(x, y)
                        cubes[(size-1-y)*size+x] = (*c[:5], -1 if y == y0 else c[5], -1 if x == x1-1 else c[6])
                    continue
                sw, se, nw, ne = corners = [height(cx, cy) for cx, cy in ((x, y+1), (x+1, y+1), (x, y), (x+1, y))]
                near = min(x1-1, max(x0, x)), min(y1-1, max(y0, y))
                bank = max(abs(x-near[0]), abs(y-near[1])) <= 1
                cubes[(size-1-y)*size+x] = (*corners, cube(*near)[4] if bank else floor, -1, -1)
                cells["heights"][y*2:y*2+2, x*2:x*2+2] = sum(corners)/4
                cells["type"][y*2:y*2+2, x*2:x*2+2] = 5
        props = [item for item in instances if x0 <= size/2+item["pos"][0]/ground.zoom < x1
                 and y0 <= size/2-item["pos"][2]/ground.zoom < y1]
        self.report = {"block": BLOCK, "props": len(props), "nativeProps": len(instances),
                       "nativeWalkableCells": int(walkable_cells(native).sum())}
        return replace(ground, cubes=cubes), cells, props

    def minimap(self, image, mask):
        # Only the block, cut from the client's own minimap.
        return image.crop([round(v*image.width/400) for v in BLOCK])


def main():
    # The shrine maiden stands still facing the plaza: one direction keeps her startup sheet small.
    import_native_stage(MAP, FOLDER, MONSTERS, __doc__, npcs=NPCS, light_models=LIGHTS,
                        front_npcs=("npc_shrine_maiden",), crop=LAKE, water=True, reshape=LakeIsland())


if __name__ == "__main__":
    main()
