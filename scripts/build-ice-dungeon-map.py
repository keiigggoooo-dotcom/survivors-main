"""Build the ice field of Ice Dungeon 3F and its monsters from the local client data.

python3 scripts/build-ice-dungeon-map.py --source /path/to/RAGNAROK_261002-assets
"""
from dataclasses import replace
import math

import numpy as np
from PIL import Image

from build_native_stage import import_native_stage
from build_pyramid_assets import MapCrop, walkable_cells


class IceField:
    """The hall in the middle of ice_dun03 is a ring of narrow paths around five pits. Freeze the
    pits over and cut the hall to one open, eight-sided field with an ice cliff all around it.
    Every tile, light and prop still comes from the native map; only the terrain changes.
    Lengths are in GND tiles (two GAT cells) from the centre of the map."""
    HALF, DIAGONAL = 25, 36
    CLIFF, DEPTH = 4, 52
    BLACK, FACE, PLAIN = 0, 1, 6
    FLOOR = {2, 5, 6, 7, 8}
    note = ("The central hall is reshaped on purpose: its five pits are filled with the map's own ice tiles, "
            "and the floor ends in a cliff made from the map's own cliff texture.")

    def outside(self, x, y):
        """Distance past the edge of the field. The edge wavers like the native ones."""
        dx, dy = x-self.centre, y-self.centre
        turn = math.atan2(dy, dx)
        waver = .7*math.sin(turn*9+1)+.5*math.sin(turn*17+2)
        return max(abs(dx)-self.HALF, abs(dy)-self.HALF, (abs(dx)+abs(dy)-self.DIAGONAL)/math.sqrt(2))+waver+1.2

    def depth(self, x, y):
        t = min(1, max(0, self.outside(x, y)/(self.CLIFF-.5)))
        return self.DEPTH*t*t*(3-2*t)

    def shade(self, x, y):
        soft = math.sin(x*.31+1)*math.sin(y*.27+2)+.6*math.sin(x*.13+y*.17)
        rim = min(1, max(0, (self.outside(x, y)+9)/12))
        return max(70, 208+9*soft-70*rim*rim)

    def apply(self, ground, native, instances):
        size = ground.width
        if (ground.height, size) != (size, 150):
            raise ValueError("Unexpected Ice Dungeon size")
        self.centre = size/2
        walkable = walkable_cells(native)
        surfaces, cubes = list(ground.surfaces), list(ground.cubes)
        tops = {}
        for y in range(size):
            for x in range(size):
                cube = cubes[(size-1-y)*size+x]
                if cube[4] >= 0:
                    tops[x, y] = surfaces[cube[4]]
        # A native tile for every step of the 4 x 4 pattern of the plain ice.
        plain = {(x % 4, y % 4): top for (x, y), top in tops.items() if top[8] == self.PLAIN}
        if len(plain) != 16:
            raise ValueError("Incomplete ice pattern")
        lights = list(ground.lightmaps)

        def lit(x, y):
            """One even light for the whole field, dimmer towards the cliff. The native lights belong
            to the old paths, and would leave a chequered floor. White monsters need the darker ice."""
            steps = (np.arange(8)-.5)/7
            shade = np.array([[self.shade(x+a, y+1-b) for a in steps] for b in steps])
            lights.append(np.concatenate([shade.round().astype(np.uint8).ravel(), np.zeros(192, dtype=np.uint8)]))
            return len(lights)-1

        def add(surface):
            surfaces.append(surface)
            return len(surfaces)-1

        def cliff(x, y):
            u, v = [], []
            # South-west, south-east, north-west and north-east corners, as in the GND.
            for cx, cy in ((x, y+1), (x+1, y+1), (x, y), (x+1, y)):
                dx, dy = cx-self.centre, cy-self.centre
                mx, my = x+.5-self.centre, y+.5-self.centre
                if (abs(mx)+abs(my)-self.DIAGONAL)/math.sqrt(2) > max(abs(mx), abs(my))-self.HALF:
                    along = (dx-math.copysign(1, mx*my)*dy)/math.sqrt(2)
                else:
                    along = dy if abs(mx) > abs(my) else dx
                u.append(abs((along/4) % 2-1))
                v.append(min(.99, max(.01, 1-abs(self.outside(cx, cy))/self.CLIFF)))
            return add((*u, *v, self.FACE, lit(x, y), 255, 255, 255, 255))

        void = add((0, 1, 0, 1, 1, 1, 0, 0, self.BLACK, 0, 255, 255, 255, 255))
        filled, field = 0, np.zeros((size*2, size*2), dtype=bool)
        cells = native.copy()
        for y in range(size):
            for x in range(size):
                corners = [self.depth(cx, cy) for cx, cy in ((x, y+1), (x+1, y+1), (x, y), (x+1, y))]
                past = [self.outside(cx, cy) for cx, cy in ((x, y+1), (x+1, y+1), (x, y), (x+1, y))]
                area = slice(y*2, y*2+2), slice(x*2, x*2+2)
                if max(past) <= 0:
                    field[area] = True
                    top = tops.get((x, y))
                    if top and top[8] in self.FLOOR and walkable[area].all():
                        surface = add((*top[:9], lit(x, y), 255, 255, 255, 255))
                    else:
                        surface = add((*plain[x % 4, y % 4][:9], lit(x, y), 255, 255, 255, 255))
                        filled += 1
                else:
                    surface = cliff(x, y) if min(past) < self.CLIFF else void
                cubes[(size-1-y)*size+x] = (*corners, surface, -1, -1)
                sw, se, nw, ne = corners
                for row in range(2):
                    for column in range(2):
                        def at(cx, cy):
                            a, b = (column+cx)/2, (row+cy)/2
                            return (nw*(1-a)+ne*a)*(1-b)+(sw*(1-a)+se*a)*b
                        cells["heights"][y*2+row, x*2+column] = at(0, 1), at(1, 1), at(0, 0), at(1, 0)
        props = []
        for item in instances:
            x, y = (self.centre+item["pos"][0]/ground.zoom, self.centre-item["pos"][2]/ground.zoom)
            past = self.outside(x, y)
            if "얼음기둥" in item["file"] and past < 3:
                # The great ice pillars would hide the heroes. They move to the cliff in the north, behind the field.
                dx, dy = x-self.centre, y-self.centre
                if dy > -8:
                    continue
                reach = next(k/8 for k in range(8, 200) if self.outside(self.centre+dx*k/8, self.centre+dy*k/8) > 1.2)
                x, y = self.centre+dx*reach, self.centre+dy*reach
                props.append({**item, "pos": ((x-self.centre)*ground.zoom, self.depth(x, y)+1, (self.centre-y)*ground.zoom)})
            elif past <= -.5 and -3 <= item["pos"][1] <= 9 and self.stands(item, x, y, native):
                props.append(item)
            elif -.5 < past < 3:
                # The crystals of the rim now grow out of the cliff.
                props.append({**item, "pos": (item["pos"][0], self.depth(x, y)+1, item["pos"][2])})
        inside = [(2*(self.centre+i["pos"][0]/ground.zoom), 2*(self.centre-i["pos"][2]/ground.zoom)) for i in props]
        blocked = 0
        for y, x in zip(*np.nonzero(field)):
            solid = not walkable[y, x] and abs(native["heights"][y, x].mean()) <= 2 and any(
                math.hypot(px-x-.5, py-y-.5) < 3.2 for px, py in inside)
            cells["type"][y, x] = 1 if solid else 0
            blocked += solid
        cells["type"][~field] = 5
        self.report = {"filledTiles": filled, "blockedCells": int(blocked), "props": len(props), "nativeProps": len(instances),
                       "nativeWalkableCells": int(walkable.sum())}
        return replace(ground, surfaces=surfaces, cubes=cubes, lightmaps=np.stack(lights)), cells, props

    def stands(self, item, x, y, native):
        """Props of the old floor stay. Those of the pits would stick out of the new ice."""
        cx, cy = int(x*2), int(y*2)
        around = native[max(0, cy-3):cy+4, max(0, cx-3):cx+4]
        return walkable_cells(around).any() and (item["pos"][1] <= 3 or "내부기둥" in item["file"])

    def minimap(self, image, mask):
        # The client draws the floor in one flat colour over a transparent background.
        colours = image.convert("RGBA").getcolors(image.width*image.height)
        floor = max((c for c in colours if c[1][3] == 255), key=lambda c: c[0])[1]
        result = Image.new("RGBA", (mask.shape[1], mask.shape[0]))
        result.paste(floor, mask=Image.fromarray(mask*255))
        return result.resize((512, 512), Image.Resampling.NEAREST)


# North-up GAT cells. The battle keeps everyone 14 cells inside the map edge.
FIELD = MapCrop(bounds=(84, 84, 216, 216), rooms=((100, 100, 200, 200),), start=(150, 184))


if __name__ == "__main__":
    actors = tuple((name, name) for name in ("siroma", "gazeti", "sasquatch", "ktullanux"))
    # Snowier and the Ice Titan reuse the sheets of the Snow Festival.
    import_native_stage("ice_dun03", "ice_dun03", actors, __doc__, crop=FIELD, reshape=IceField())
