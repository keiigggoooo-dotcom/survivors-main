"""Compose the client's loose textures, partial STRs and ACT layers.

The client supplies artwork and sprite poses. For skills without a complete
timeline the placement and timing here are authored for the web game's casts.
All coordinates below are sprite pixels around the existing STR origin.
"""
from math import cos, sin, tau

from ro_client_assets import read_actions, read_sprite
from ro_skill_layers import build_skill_layers

ROOT = "data/texture/effect/"
WHITE = 0xffffff
GOLD = 0xffdc83
ICE = 0x96e4ff
SPIRIT = 0xc5acff
MINT = 0x92ffb9


def key(frame, x, y, width, height, alpha=255, angle=0, *, tint=WHITE, add=True, index=0):
    w, h = width/2, height/2
    return dict(f=frame, t=0, pos=[320+x, 320+y], xy=[-w, w, w, -w, -h, -h, h, h],
                a=angle, c=[tint >> 16, tint >> 8 & 255, tint & 255, alpha], add=add, af=index)


def tween(poses, step=0):
    """The STR player consumes a pose and an optional per-frame delta."""
    for start, end in zip(poses, poses[1:]):
        yield start
        frames = end["f"] - start["f"]
        assert frames > 0
        delta = dict(f=start["f"], t=1, a=(end["a"]-start["a"])/frames)
        for field in ("pos", "xy", "c"):
            delta[field] = [round((b-a)/frames, 5) for a, b in zip(start[field], end[field])]
        if step:
            delta.update(ani=3, d=1/step)
        yield delta
    yield poses[-1]


def build_composites(client, cache, texture, store_image, convert):
    clips, sprites = {}, {}
    layers = []

    def finish(name):
        last = max(layer["keys"][-1]["f"] for layer in layers)
        assert name not in clips
        clips[name] = dict(fps=60, maxKey=last, layers=layers.copy())
        layers.clear()

    def art(file):
        if file.startswith("item/"):
            path = "data/texture/유저인터페이스/" + file
            return cache.get(path) or store_image(client.image(path, transparent=True), path, cache)
        if file.startswith("model/"):
            return cache[file]
        # These sprites are also used as additive STR light maps. Keep the
        # original indexed colours in the existing standalone sprite layers.
        if file in ("melody_a.bmp", "melody_b.bmp", "cross1.bmp"):
            key = "indexed/" + file
            return cache.get(key) or store_image(client.image(ROOT + file, transparent=True), key, cache)
        path = ROOT + file
        if path in cache:
            return cache[path]
        if file.endswith(".bmp"):
            image = client.image(path, transparent=True)
            if image.getchannel("A").getextrema()[0] == 0:
                # Indexed item/character art uses magenta transparency. Keep
                # shaded pixels opaque, unlike light maps on black.
                return store_image(image, path, cache)
        return texture(client, path, cache)

    def layer(file, *poses, tint=WHITE, add=True, step=0):
        tex = [art(f) for f in (file if step else [file])]
        keys = [key(*p, tint=tint, add=add) for p in poses]
        layers.append(dict(tex=tex, keys=list(tween(keys, step))))

    def part(name, scale=1, x=0, y=0, delay=0):
        data = convert(client, ROOT + name + ".str", cache)
        assert data["fps"] == 60
        for item in data["layers"]:
            if not item["keys"] or not item["tex"]:
                continue
            for k in item["keys"]:
                k["f"] += delay
                origin = 0 if k["t"] else 320
                k["pos"] = [round(origin + (v-origin)*scale + (d if origin else 0), 4)
                            for v, d in zip(k["pos"], (x, y))]
                k["xy"] = [round(v*scale, 4) for v in k["xy"]]
            layers.append(item)

    def act(name, scale=1, x=0, y=0, duration=None, delay=0, action=0, add=False,
            rise=0, opacity=255):
        path = "data/sprite/이팩트/" + name
        if name not in sprites:
            sprites[name] = (read_sprite(client.read(path+".spr"), True),
                             read_actions(client.read(path+".act"))[0])
        images, actions = sprites[name]
        frames = actions[action]["frames"]
        length = duration or round(len(frames)*actions[action]["delay"]*.06)
        for slot in range(max(len(frame[0]) for frame in frames)):
            tex, keys = [], []
            for i, (parts, *_) in enumerate(frames):
                f = delay + round(length*i/len(frames))
                if slot >= len(parts) or parts[slot]["index"] < 0:
                    keys.append(key(f, 0, 0, 0, 0, 0))
                    continue
                p = parts[slot]
                kind, ix = p["kind"], p["index"]
                image = images[kind][ix]
                src = f"{path}.spr#{kind}:{ix}"
                file = cache.get(src) or store_image(image, src, cache)
                if file not in tex:
                    tex.append(file)
                r, g, b, alpha = p["color"]
                w = image.width*scale*p["sx"]*(-1 if p["mirror"] else 1)
                h = image.height*scale*p["sy"]
                keys.append(key(f, x+scale*p["x"], y+scale*p["y"]-(rise*i/len(frames) if rise else 0), round(w, 3), round(h, 3),
                                round(alpha*opacity/255), p["angle"], tint=(r << 16)+(g << 8)+b, add=add, index=tex.index(file)))
            if tex:
                # Hold each exact ACT pose, including invisible frames.
                held = []
                for k in keys:
                    held.extend([k, dict(f=k["f"], t=1, xy=[0]*8, pos=[0, 0], c=[0]*4, a=0)])
                held.append(key(delay+length, 0, 0, 0, 0, 0))
                layers.append(dict(tex=tex, keys=held))

    def flash(file, width, height=None, x=0, y=-25, tint=WHITE, start=0, life=22, angle=0, alpha=255):
        h = height or width
        layer(file, (start, x, y, width*.35, h*.4, alpha*.65, angle),
              (start+life//4, x, y, width, h, alpha, angle),
              (start+life, x, y, width*1.25, h*.8, 0, angle), tint=tint)

    def wave(radius, tint, life=28, y=-2, start=0, flat=.45, file="ring_b.bmp"):
        layer(file, (start, 0, y, 20, 20*flat, 90),
              (start+life//2, 0, y, radius*1.7, radius*1.7*flat, 180),
              (start+life, 0, y, radius*2, radius*2*flat, 0), tint=tint)

    def sparks(count, radius, tint, start=0, y=-25, file="pika02.bmp", size=18, rise=False):
        for i in range(count):
            angle = tau*i/count + .3
            x = round(radius*cos(angle))
            dy = round(radius*sin(angle))
            t = start+i%5*2
            dx = x if rise else 0
            end = y-radius*2+i%3*12 if rise else y+dy
            layer(file, (t, dx, y, 3, 3, 0), (t+6, (dx+x)/2, (y+end)/2, size, size, 240),
                  (t+(35 if rise else 20)+i%4, x, end, 4, 4, 0, 75), tint=tint)

    def seal(file, size=76, tint=WHITE, y=-54, height=None):
        h = height or size
        layer(file, (0, 0, -17, size*.55, h*.55, 0),
              (12, 0, y, size, h, 255), (42, 0, y-6, size, h, 245),
              (64, 0, y-18, size*.7, h*.7, 0), tint=tint, add=False)

    def bolt(tint, length=155, start=0, x=0, y=-20, width=28, angle=0):
        flash("lens_w.bmp", width, length, x, y, tint, start, 22, angle)

    # Sword skills
    flash("spark.bmp", 122, tint=GOLD)
    flash("slash_b_.bmp", 172, 48, angle=-42, life=16)
    part("hit", .45)
    finish("bash")

    wave(120, GOLD, file="firering.tga")
    for i in range(8):
        x, y = round(cos(i*tau/8)*85), round(sin(i*tau/8)*36)
        layer("fire_a.bmp", (0, 0, -12, 32, 35), (8, x, y-28, 100, 102, 255, 55*i),
              (25, x*1.1, y-64, 80, 100, 0, 55*i+80))
    flash("blast.bmp", 138, 138, life=32)
    finish("magnum")

    # Ghost / holy magic. Retain the original sprite explosion for Napalm.
    flash("구체14.bmp", 70, tint=SPIRIT)
    flash("pokjuk_a.bmp", 92, tint=ICE)
    finish("soul_strike")
    wave(90, SPIRIT, 25, -22, flat=1)
    act("soule", 1.35, duration=29)
    finish("napalm")
    for i in range(3):
        wave(37, MINT, 46, -6-i*24, 7*i)
    sparks(14, 48, MINT, y=-8, rise=True, size=26)
    flash("glow04.bmp", 110, 168, y=-53, alpha=135, life=61)
    finish("heal")
    for file, size, opacity in [("thunder_center.bmp", 36, 255), ("glow11.bmp", 65, 170)]:
        layer(file, (0, 0, 0, size, size, opacity), (12, 0, 0, size*1.22, size*1.22, opacity*.8),
              (24, 0, 0, size, size, opacity), tint=ICE)
    layer("pika02.bmp", (0, 0, 0, 42, 42), (24, 0, 0, 42, 42, 235, 90))
    finish("ruwach")
    # Directional skills face right. The renderer applies the actual shot or
    # cone direction, projecting the travelling arrows independently of hits.
    for skill, tint, width in [("double_strafe", GOLD, 68), ("arrow_shower", WHITE, 56),
                               ("arrow_repel", ICE, 122), ("arrow_vulcan", 0xffa8c2, 74)]:
        layer("allow_a.bmp", (0, -width*.45, 0, width, 12, 170, 180),
              (6, -width*.45, 0, width*1.25, 16, 240, 180),
              (12, -width*.45, 0, width, 12, 170, 180), tint=tint)
        if skill == "arrow_repel":
            layer("ring_b.bmp", (0, 32, 0, 3, 14, 200), (12, -40, 0, 36, 70, 0), tint=ICE)
        finish(skill+"_flight")
        flash("spark.bmp", width, tint=tint, life=15)
        flash("pika02.bmp", width*1.3, 34, tint=tint, life=11, angle=-23)
        if skill == "arrow_vulcan":
            layer("melody_b.bmp", (0, 0, -23, 14, 14), (25, 18, -68, 24, 24, 0, 30), add=False)
        finish(skill)

    for i in range(4):
        side = (i-1.5)*24
        layer(f"sand{i+1}.bmp", (i, 8, 0, 12, 10, 255), (i+10, 65, side, 72, 59, 245, i*37),
              (i+22, 80, side, 53, 38, 0, i*50), tint=0xffcb82, add=False)
        flash("dust_part.bmp", 58, 44, 58, side, GOLD, i*2, alpha=210)
    finish("sand_attack")
    part("earthhit", .65)
    flash("stone_part.bmp", 83, y=-20, life=16)
    finish("throw_stone")
    for name, tint, height in [("hiding", 0xb2a69a, 24), ("cloaking", 0x9579ee, 80)]:
        wave(54, tint, 24, file="smoke_doughnut.bmp")
        for i in range(5):
            x = (i-2)*15
            layer("smoke2.bmp", (0, 0, -6, 24, 20, 85), (8, x, -height*.4, 46, 36, 225, i*39),
                  (33, x*1.5, -height, 69, 65, 0, i*53), tint=tint, add=False)
        finish(name)

    # Shield, cross and wizard effects
    layer("shield_boomerang.bmp", (0, 0, 0, 56, 56), (14, 0, 0, 56, 56), add=False)
    finish("shield_flight")

    files = [f"thunder_ball_{i:04}.bmp" for i in range(1, 7)]
    layer(files, (0, 0, 0, 66, 66), (12, 0, 0, 66, 66, 255, 60), step=2)
    layer("lightningorb.bmp", (0, 0, 0, 31, 31), (12, 0, 0, 31, 31, 255, -90), add=False)
    finish("thunder_flight")
    for i, file in enumerate(("shockwave_a.bmp", "shockwave_b.bmp", "shockwave_c.bmp")):
        flash(file, 116, 95, start=i*3, angle=122*i, life=16)
    flash("thunder_center.bmp", 75)
    finish("jupitel_thunder")
    wave(120, ICE, 33, file="freezing_circle.bmp")
    for i in range(10):
        x, y = round(cos(i*tau/10)*94), round(sin(i*tau/10)*44)
        layer("freeze_ice.bmp", (0, 0, 0, 20, 12, 80), (15, x, y-21, 62, 78, 250, x*.26),
              (37, x, y-37, 53, 55, 0, x*.32))
    flash("freeze.bmp", 200, 160, life=46)
    finish("frost_nova")

    # Ground fields loop independently of their scheduled damage ticks.
    for skill, file, tint in [("volcano", "dust01.bmp", 0xff884a), ("deluge", "water_out_a.bmp", ICE)]:
        layer(file, (0, 0, 0, 196, 196, 160), (60, 0, 0, 201, 201, 190, 10),
              (120, 0, 0, 196, 196, 160))
        for i in range(3):
            wave(100, tint, 40, 0, i*40, 1, "firering.tga" if skill == "volcano" else "ring_b.bmp")
        for i in range(9):
            x, y = round(71*cos(i*tau/9)), round(71*sin(i*tau/9))
            flash("fire_a.bmp" if skill == "volcano" else "water_out_a.bmp", 52, 53, x, y,
                  tint, i*10, 40, i*25, 185)
        finish(skill)
    for i in range(3):
        layer(f"magictext_0{i+1}.bmp", (i*6, 0, -11, 77, 17, 0),
              (15+i*6, 0, -40, 90, 22, 255), (46+i*6, 0, -101, 82, 18, 0), tint=ICE)
    wave(50, SPIRIT, 45)
    sparks(9, 40, ICE, y=-10, rise=True)
    finish("hindsight")

    # Falcon motion comes from the hunter's eight-direction ACT. These are
    # local dive impacts and sight marks, including repeated Falcon Assault.
    for name, dives in [("blitz_beat", 1), ("falcon_assault", 5)]:
        for i in range(dives):
            for j in range(3):
                flash("slash_b_.bmp", 103, 25, (j-1)*13, -25, GOLD, i*7+j, 11, 53 if i%2 else -53)
            flash("spark.bmp", 73, start=i*7, life=14)
        finish(name)
    layer("target3.bmp", (0, 0, -28, 111, 111, 0), (10, 0, -28, 49, 49, 255),
          (33, 0, -28, 53, 53, 245), (45, 0, -28, 62, 62, 0), add=False)
    wave(39, GOLD, 31)
    finish("detecting")

    # Ensemble music. Use the actual floating notes rather than buff icons.
    for name, tint, file, count in [
            ("dissonance", 0xffbd82, "ws2.bmp", 5), ("lullaby", SPIRIT, "ws1.bmp", 9),
            ("lokis_veil", 0xab72ff, "melody_a.bmp", 9), ("drum_battlefield", GOLD, "ws3.bmp", 7),
            ("siegfried", ICE, "ws4.bmp", 7)]:
        for i in range(count):
            t = i*3
            x, y = round(cos(tau*i/count)*84), round(sin(tau*i/count)*37)
            layer(file, (t, 0, -25, 12, 12, 0), (t+10, x*.6, y-37, 28, 28, 255, -22),
                  (t+27, x, y-51, 27, 26, 240, 20), (t+45, x*.85, y-86, 18, 18, 0), add=False)
        if name == "lokis_veil":
            layer("twirl.bmp", (0, 0, -10, 184, 92, 170), (69, 0, -10, 184, 92, 170, -180), tint=tint)
        if name == "siegfried":
            seal("guardk.tga", 56)
        if name == "drum_battlefield":
            wave(98, tint, 21, start=13)
        if name == "lullaby":
            part("note_1", .72)
        wave(100, tint, 29)
        finish(name)

    # Spirits and consecutive blows
    for name, size in [("call_spirits", 28), ("finger_flight", 38)]:
        layer("구체15.bmp", (0, 0, 0, size, size), (12, 0, 0, size+4, size+4, 245, 55),
              (24, 0, 0, size, size, 255, 120))
        layer("구체12.bmp", (0, 0, 0, size*1.4, size*1.4, 185),
              (24, 0, 0, size*1.4, size*1.4, 185, -90))
        finish(name)
    flash("구체12.bmp", 88)
    sparks(6, 40, ICE)
    finish("finger_offensive")
    act("침투경_", .82, y=-20)
    part("yunta_5", .95)
    wave(88, GOLD)
    finish("combo_finish")
    for i in range(5):
        x, t = 15+i*18, i*2
        layer("e9_dagger.tga", (t, x, 2, 6, 6, 0, -33), (t+5, x, -10, 39, 39, 255, -34),
              (t+16, x+8, -13, 36, 36, 0, -26), add=False)
        flash("dust_part.bmp", 32, 23, x, 0, SPIRIT, t, 16)
    finish("grimtooth")
    seal("swordshort.bmp", 62)
    wave(51, 0xbaff71, file="smoke_doughnut.bmp")
    flash("poison_smoke.bmp", 89, 115, y=-41, life=53, alpha=191)
    finish("enchant_poison")
    layer("item/베넘나이프.bmp", (0, 0, 0, 30, 30, 255, 45), (12, 0, 0, 30, 30, 255, 45), add=False)
    finish("knife_flight")
    act("그림자베기", 1, y=-21)
    flash("slash_b_.bmp", 118, 29, tint=SPIRIT, angle=-30)
    finish("back_stab")
    flash("twirl.bmp", 119, 110, tint=SPIRIT)
    flash("smoke_doughnut.bmp", 106, 95, life=30)
    finish("intimidate")
    for i in range(5):
        angle = i*tau/5
        x, y = round(69*cos(angle)), round(36*sin(angle))
        flash("purpleslash.tga", 68, 128, x, y-23, start=i*2, life=22, angle=i*72+180)
    wave(100, SPIRIT)
    finish("raid")

    # The three bottles share no timing with the effect on landing.
    for name, item in [("acid", "염산병"), ("fire", "화염병"), ("potion", "하얀포션")]:
        layer(f"item/{item}.bmp", (0, 0, 0, 24, 24), (15, 0, 0, 24, 24), add=False)
        finish(name + "_flight")
    flash("poison_smoke.bmp", 117, 114, life=34)
    sparks(9, 69, 0xb8ff6d, file="pok3.tga", size=23)
    wave(52, MINT)
    finish("acid_terror")
    act("데몬스트레이션", 1.2)
    finish("demonstration")
    part("하얀포션", .94)
    sparks(9, 41, MINT, y=0, rise=True)
    finish("potion_pitcher")
    seal("guardk.tga", 62)
    sparks(9, 40, GOLD, y=0, rise=True, file="pok3.tga")
    wave(52, MINT, 44)
    finish("chemical_protection")

    for name, tint, texture_name in [("tornado_kick", SPIRIT, "purpleslash.tga"),
                                     ("roundhouse", GOLD, "yellowslash.tga")]:
        for i in range(2):
            angle = i*180
            layer(texture_name, (0, 0, -23, 70, 70, 80, angle),
                  (9, 0, -23, 204, 204, 255, angle+112),
                  (22, 0, -23, 218, 218, 0, angle+286))
        wave(100, tint)
        finish(name)
    layer("yellowslash.tga", (0, -4, -78, 62, 86, 150, 45),
          (6, 0, -30, 93, 114, 255, -40), (17, 0, 0, 107, 82, 0, -90))
    flash("spark.bmp", 95, y=-10, start=4)
    finish("heel_drop")
    flash("e9_counter_slash.tga", 204, 60, angle=-18)
    seal("counter.bmp", 86, y=-75, height=43)
    finish("counter_kick")
    for i in range(6):
        x, y, t = (i%2-.5)*14, 32-i*9, i*4
        file = "foot_r.tga" if i%2 else "foot_l.tga"
        layer(file, (t, x, y, 18, 25, 255), (t+25, x, y+8, 16, 22, 0))
        flash("dust_part.bmp", 46, 25, x, y, start=t, life=20)
    finish("sprint")

    for name, tint, file in [("esma", ICE, "구체14.bmp"), ("estin", MINT, "구체4.bmp"),
                             ("estun", GOLD, "구체5.bmp")]:
        start = 10 if name == "esma" else 0
        flash(file, 98, tint=tint, start=start)
        sparks(6, 61, tint, start=start, file="pika02.bmp", size=21)
        if name == "estin":
            wave(84, MINT, 23, -25, flat=.75, file="270바람.tga")
        elif name == "estun":
            bolt(GOLD, 112, 2, angle=45)
        else:
            bolt(ICE, 146, 0, y=-58)
        finish(name)
    for name, tint, file in [("kaizel", GOLD, "priest_angel_ring.bmp"),
                             ("kaahi", MINT, "cross1.bmp"), ("kaupe", ICE, "구체15.bmp")]:
        if name == "kaizel":
            for sign in (-1, 1):
                layer("wing4.bmp", (0, 0, -27, sign*19, 30, 0), (18, sign*34, -49, sign*68, 65),
                      (54, sign*41, -62, sign*65, 60, 0), add=False)
        if name == "kaupe":
            flash("round_sphere.bmp", 91, 97, y=-38, tint=tint, life=55, alpha=149)
        seal(file, 46, y=-75)
        wave(51, tint, 37)
        sparks(8, 39, tint, y=-8, rise=True, size=17)
        finish(name)

    build_skill_layers(layer, finish, act, client, cache, store_image)
    # One face per existing combat roll. Keep the chosen card above the target.
    layer("tarot01.tga", *((t, 0, -75, 50*k, 100*k, min(220, t*10, (244-t)*5))
          for t in (0, 22, 45, 90, 135, 180, 200, 225, 244)
          for k in (1 + .05*sin(t*tau/180),)), add=False)
    layers[-1]["tex"] = [art(f"tarot{i:02}.tga") for i in range(1, 15)]
    finish("tarot")
    return clips
