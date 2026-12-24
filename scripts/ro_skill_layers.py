"""Supplementary PC effect layers rendered for the web game's fixed camera.

EF numbers and timing cues refer to roBrowserLegacy e84d70e, Renderer/Effects/Rag.
Only the supplied client's assets are used. Projection, scale and particle samples
are local adaptations. All randomness is at build time, independent of combat.
"""
from math import cos, sin, tau
from random import Random

import numpy as np
from PIL import Image

from ro_client_assets import read_model


def project(triangles, width, height):
    """Orthographic texture projection. Each vertex is (screen x, y, depth, u, v)."""
    canvas = np.zeros((height, width, 4), dtype=np.uint8)
    depth = np.full((height, width), -np.inf)
    for image, triangle in triangles:
        p = np.array(triangle)
        lo = np.maximum(np.floor(p[:, :2].min(0)).astype(int), 0)
        hi = np.minimum(np.ceil(p[:, :2].max(0)).astype(int), [width, height])
        if (lo >= hi).any():
            continue
        basis = np.column_stack((p[:, :2], np.ones(3)))
        if abs(np.linalg.det(basis)) < 1e-7:
            continue
        y, x = np.mgrid[lo[1]:hi[1], lo[0]:hi[0]]
        weights = np.stack([x+.5, y+.5, np.ones_like(x)], axis=2) @ np.linalg.inv(basis)
        z, u, v = (weights @ p[:, 2:]).transpose(2, 0, 1)
        h, w = image.shape[:2]
        rgba = image[(v*h).astype(int) % h, (u*w).astype(int) % w]
        mask = (weights.min(2) >= -1e-6) & (z > depth[y, x]) & (rgba[:, :, 3] > 0)
        canvas[y[mask], x[mask]] = rgba[mask]
        depth[y[mask], x[mask]] = z[mask]
    return Image.fromarray(canvas)


def trap(client):
    model = read_model(client.read("data/model/외부소품/트랩04.rsm"))
    triangles = []
    for texture, points in model.items():
        image = np.array(client.image("data/texture/" + texture, transparent=True))
        for tri in np.array(points).reshape(-1, 3, 5):
            triangles.append((image, [(x, .8*y+.6*z, .8*z-.6*y, u, v) for x, y, z, u, v in tri]))
    bounds = np.vstack([tri for _, tri in triangles])[:, :2]
    scale = 124 / np.ptp(bounds, axis=0).max()
    offset = 64 - (bounds.min(0) + bounds.max(0)) * scale / 2
    return project(((tex, [(x*scale+offset[0], y*scale+offset[1], z, u, v) for x, y, z, u, v in tri])
                    for tex, tri in triangles), 128, 128)


def pyramid(image):
    base = [(0, 142, 0), (28, 129, -1), (80, 142, 0), (50, 160, 1)]
    return project([(np.array(image), [(40, 0, 0, .5, 0), (*p, 0, 1), (*q, 1, 1)])
                    for p, q in zip(base, base[1:] + base[:1])], 80, 160)


def radial(texture, inside):
    # The ring textures are rectangular strips. Wrap their U axis around
    # the origin instead of drawing a rotated, rectangular billboard.
    y, x = np.mgrid[-96:96, -96:96] + .5
    r = (np.hypot(x, y)/96-inside)/(1-inside)
    h, w = texture.shape[:2]
    u = (np.arctan2(y, x)/tau*4*w).astype(int) % w
    v = np.clip(r*h, 0, h-1).astype(int)
    pixels = texture[v, u]
    pixels[(r < 0) | (r > 1)] = 0
    return Image.fromarray(pixels)


def build_skill_layers(layer, finish, act, client, cache, store_image):
    for name, ratio in (("ring_blue", .38), ("ring_yellow", .55), ("ring_white", .7),
                        ("magic_red", .57), ("alpha_center", .9)):
        img = client.image("data/texture/effect/" + name + ".tga")
        store_image(radial(np.asarray(img), ratio), "model/" + name, cache)
    rng = Random(90)
    store_image(trap(client), "model/claymore", cache)
    layer("model/claymore", (0, 0, 0, 50, 50), (60, 0, 0, 50, 50), add=False)
    finish("claymore_wait")
    act("창", duration=120)
    finish("spear_flight")

    # EF11. The central glyph slows as it shrinks. The stream outlives it.
    layer("endure.tga", (0, 0, -20, 300, 300, 0), (20, 0, -20, 145, 145),
          (35, 0, -20, 91, 91), (45, 0, -20, 80, 80), (54, 0, -20, 80, 80),
          (80, 0, -20, 80, 80, 0))
    for t in range(50):
        a, r = rng.random()*tau, rng.randrange(100, 140)
        angle = 90 + a*360/tau
        layer("alpha_down.tga", (t, r*cos(a), r*sin(a)-20, 5, 60, 0, angle),
              (t+12, .65*r*cos(a), .65*r*sin(a)-20, 5, 55, 155, angle),
              (t+40, 0, -20, 2, 8, 0, angle))
    finish("endure")

    # EF51 is per hit. EF89's ice spikes are a single part of the full cast.
    for i in range(9):
        a, r = tau*i/9, 100 if i % 3 == 0 else 45
        x, y = r*cos(a), r*sin(a)
        layer("ice.tga", (0, 0, -22, 8, 10, 245, 90+40*i),
              (5, .5*x, .5*y-22, 10, r*.55, 245, 90+40*i),
              (15, x, y-22, 4, r*.32, 0, 90+40*i))
    for t in (0, 7):
        layer("smoke.tga", (t, 0, -10, 30, 24, 150), (t+25, 0, -56, 68, 60, 0), tint=0xc6eeff)
    finish("coldhit")

    for kind, texture in (("ice", "ice.tga"), ("stone", "stone.bmp")):
        store_image(pyramid(client.image("data/texture/effect/" + texture)), "model/" + kind, cache)

    def spike(x, y, height, angle, rise, end, start=0, ice=False):
        def pose(t, fraction, opacity=255):
            h = height*fraction
            return (t, x+h*.5*sin(angle*tau/360), y-h*.5, .45*height, h, opacity, angle)
        layer("model/ice" if ice else "model/stone", pose(start, 0), pose(start+rise, 1),
              pose(end-(10 if ice else 30), 1), pose(end, 1 if ice else 0, 0), add=ice)

    for t in (58, 87, 116, 145):
        for _ in range(2):
            a, r = rng.random()*tau, rng.uniform(30, 170)
            spike(cos(a)*r, sin(a)*r*.6, rng.randrange(60, 100), rng.randrange(-16, 17), 3, 215, t, True)
    finish("storm_spikes")
    for i in range(6):
        a = tau*i/6
        spike(cos(a)*16, sin(a)*9, 56, cos(a)*38, 2, 240)
    spike(0, 0, 105, 0, 15, 240)
    finish("earth_spike")
    for j in range(-2, 3):
        for i in range(-2, 3):
            spike(i*40, j*23, rng.randrange(72, 120), rng.randrange(-10, 11), 14, rng.randrange(100, 130))
    finish("heavens_drive")

    # EF318/319. Rise once, then pulse independently of the STR above the field.
    for name, texture, opacity, height, color in (
            ("magnus_floor", "ring_red.tga", 30, 50, 0xffffff),
            ("magnus_floor_min", "ring_red.tga", 30, 10, 0xffffff),
            ("sanctuary_floor", "alpha_down.tga", 120, 16, 0xbeffce)):
        for row in range(-3, 4):
            for column in range(-3, 4):
                if abs(row)+abs(column) > 4:
                    continue
                x, y = column*60, row*36
                poses = [(0, x, y, 60, 1, 0)]
                for t in range(90, 751, 30):
                    h = height*(1 if t % 60 else .72)
                    poses.append((t, x, y-h/2, 60, h, opacity))
                layer(texture, *poses, tint=color)
        finish(name)
    for height in (34, 37, 40):
        layer("alpha_down.tga", (0, 0, 0, 54, 0, 0), (20, 0, -height/2, 54, height, 140),
              (60, 0, -height/2, 54, height, 140), (80, 0, -height, 54, height, 0), tint=0xff88db)
    finish("wall_light")
    for i, height in enumerate((110, 62, 30)):
        size = 32+8*i
        layer("model/magic_red", (0, 0, -height/2, size, height, 240),
              (21, 0, -height/2, size, height, 240, 63))
    finish("pillar_wait")
    for t in range(0, 60, 5):
        act("particle3", .8, rng.randint(-45, 45), rng.randint(-20, 20), 10, t, add=True,
            rise=28, opacity=70)
    finish("poison_mist")

    # EF274, EF121/122.
    for i in range(30):
        x, y, t = rng.randint(-68, 68), rng.randint(-14, 14), rng.randrange(8)
        layer("coin_a.bmp", (t, 0, -30, 10, 10), (t+15, x*.6, -rng.randrange(60, 117), 10, 10),
              (t+34, x, y, 10, 10), (t+43, x, y-12, 10, 10), (t+56, x, y, 10, 10, 0), add=False)
    finish("coins")
    layer("model/alpha_center", (0, 0, -20, 8, 8, 0), (8, 0, -20, 100, 100, 220),
          (25, 0, -20, 236, 236, 110), (40, 0, -20, 280, 280, 0))
    finish("sonic_wave")
    layer("model/magic_red", (0, 0, -24, 56, 56), (6, 0, -24, 56, 56), (12, 0, -24, 56, 56, 0))
    finish("sonic_hit")

    # EF81 and EF73. Subsequent Pierce rings also throw sparks.
    for i in range(3):
        t, size = i*20, 88+16*i
        layer("model/ring_yellow", (t, 0, -25, size, size),
              (t+7, 0, -25, size-20, size-20), (t+15, 0, -25, size-40, size-40, 0))
        if i:
            for j in range(8):
                a = j*tau/8
                layer("lens1.tga", (t, 0, -25, 10, 10), (t+16, 50*cos(a), 50*sin(a)-25, 4, 4, 0))
    finish("pierce_hit")
    for t in (0, 5):
        layer("model/ring_blue", (t, 0, -25, 64, 42, 240-t*7, t*20),
              (10+t, 0, -25, 91, 61, 240-t*7, t*20), (20, 0, -25, 99, 64, 0, t*20))
    layer("model/ring_yellow", (0, 0, -25, 64, 64, 45), (20, 0, -25, 139, 139, 45),
          (50, 0, -25, 158, 158, 0))
    finish("bowling_hit")

    for i in range(6):
        for j in range(4):
            a, t = 60*i+22*j, j*2
            x, y = cos(a*tau/360)*90, sin(a*tau/360)*48
            layer("alpha_center.tga", (t, 0, -22, 12, 15, 0, a), (t+10, x/2, y/2-22, 90, 15, 130, a),
                  (t+30, x, y-22, 180, 4, 0, a))
    finish("moon_beams")
    for i in range(8):
        a = i*90
        layer("cloud11.tga", (0, 0, -22, 96, 96, 0, a), (30, 0, -22, 186, 186, 145, a+150),
              (60, 0, -22, 212, 212, 0, a+300))
    finish("moon_clouds")

    # Guard plates (336), Grand Cross (226), Reflect Shield (252) and Web (404).
    for depth in range(3):
        for j in range(3):
            for i in range(5):
                a = (i-2)*tau/8
                x, y = (32+depth*3)*sin(a), -29+(19+depth*2)*(j-1)+7*cos(a)
                poses = []
                for t, alpha in ((0, 0), (5, 100), (27, 100), (44, 0)):
                    drift = 1.35 if depth == 2 and t == 44 else 1
                    poses.append((t, x*drift, (y+29)*drift-29, 26*max(.24, cos(a)), 22, alpha, (i-2)*8))
                layer("guardk2.tga" if depth == 2 else "guardk.tga", *poses)
    finish("auto_guard")
    # Project the four concave quarter-circles onto the ground. Rise and
    # fade each strip vertically, keeping the lower edge fixed.
    for sx in (-1, 1):
        for sy in (-1, 1):
            for j in range(10):
                a = (j+.5)*tau/40
                x = sx*(23-19.9*cos(a))*7.5
                y = sy*(23-19.9*sin(a))*4.5
                width = 24*sin(a)+2
                poses = []
                for t in (0, 9, 25, 45, 70, 99):
                    height = 220*sin(min(t, 90)*tau/360)
                    poses.append((t, x, y-height/2, width, height, min(10*t, 99-t)))
                layer("ring_white.tga", *poses, tint=0xffb5db, add=False)
    for w, h in ((360, 29), (48, 216)):
        layer("ring_yellow.tga", (0, 0, 0, w, h, 0), (9, 0, 0, w, h, 81),
              (90, 0, 0, w+7, h+4, 0))
        for x, y, width in ((0, h/2, w), (0, -h/2, w), (w/2, 0, 4), (-w/2, 0, 4)):
            poses = []
            for t in (0, 9, 25, 45, 70, 90):
                height = 150*sin(t*tau/360)
                poses.append((t, x, y-height/2, width, height, min(9*t, 90-t)))
            layer("ring_yellow.tga", *poses, add=False)
    finish("grand_cross")
    for i in range(4):
        poses = []
        for t in range(0, 201, 5):
            height = (120-3*i)*(1+.3*sin(t*tau/(35+i*10)))
            poses.append((t, 0, -height/2, 70-i, height, min(t, 80, 5*(200-t))))
        layer("ring_yellow.tga", *poses, add=False)
    finish("reflect_shield")
    layer("spiderweb.tga", (0, 0, 0, 200, 200, 100), (30, 0, 0, 200, 200, 90),
          (60, 0, 0, 200, 200, 100), add=False)
    finish("spider_web")

    # The caster and target have different masters for the monk effects.
    # EF262 / EF266. Four plates per heading. They stay at the impact.
    for clip, count, file, color in (("combo_rays", 20, "alpha_center.tga", 0xe1e150),
                                      ("asura_hit", 24, "lens1.tga", 0xffffff)):
        for _ in range(count):
            t = rng.randrange(10, 35)
            a = rng.random()*tau
            for j in range(4):
                direction = a+.04*j
                x, y = cos(direction), sin(direction)*.75
                angle = direction*360/tau
                layer(file, (t+10, x*20, y*20-22, 44, 4, 0, angle),
                      (t+20, x*50, y*50-22, 76, 4, 150, angle),
                      (t+50, x*140, y*140-22, 92, 1, 0, angle), tint=color)
        finish(clip)
    layer("model/ring_yellow", (0, 0, -24, 12, 12), (25, 0, -24, 130, 130, 0))
    finish("combo_ring")
    for size in (90, 135):
        layer("model/ring_white", (0, 0, 0, size, size*.6, 0), (20, 0, 0, size, size*.6, 220),
              (80, 0, 0, 3, 2, 0))
    for i, glyph in enumerate((3, 2, 1, 4, 5, 6)):
        x = (-1 if i < 3 else 1)*(1+2*(i % 3))*24
        start = (2-i)*20+1 if i < 3 else (i-1)*20+21
        for j in range(10):
            peak = min(247, 70+20*j)
            end = 140 if j == 9 else 20
            def letter(t):
                size = 72+3*j-min(t, 50)*.4+max(0, t-140)*.5
                opacity = min(13*t, peak) if t <= end else max(0, peak-5*(t-end))
                return (start+t, x, -115, size, size, opacity)
            times = sorted({max(0, -start), 20, end, end+50})
            layer(f"asura{glyph}.tga", *(letter(t) for t in times if start+t >= 0), tint=0, add=False)
    finish("asura_strike")

    # EF40. Under the Cross STR, a disc and 20 rotating rays start at tick 30.
    disc = radial(np.asarray(client.image("data/texture/effect/alpha_down.tga")), 0)
    store_image(disc, "model/signum", cache)
    layer("model/signum", (30, 0, -40, 200, 200, 0), (36, 0, -40, 200, 200, 170),
          (57, 0, -40, 200, 200, 170), (70, 0, -40, 200, 200, 0))
    for _ in range(20):
        start = rng.randrange(360)
        turn = rng.randrange(10, 70)/10
        width = rng.randrange(15, 40)/10
        length, speed = rng.randrange(30, 90), rng.randrange(95, 130)/10
        poses = []
        for t in range(0, 36, 5):
            angle = start + turn*t*(1-t/105)
            a, r = angle*tau/360, (length+speed*t)/2
            poses.append((30+t, r*cos(a), r*sin(a)-40, 2*r, width,
                          min(200, 20*t, 20*(35-t)), angle))
        layer("alpha_center.tga", *poses)
    finish("signum_light")
