"""Bounded readers for native RO resources used by the Pyramid importer.

Build dependencies: Pillow, numpy. No client code is executed.
Format references: https://ragnarokresearchlab.github.io/file-formats/
"""
from collections import defaultdict
import hashlib
import io
import math
from pathlib import PurePosixPath
import struct

import numpy as np
from PIL import Image


class Reader:
    def __init__(self, data):
        self.data, self.at = data, 0

    def take(self, size):
        if size < 0 or self.at + size > len(self.data):
            raise ValueError(f"Truncated resource at {self.at}, length {size}")
        result = self.data[self.at:self.at + size]
        self.at += size
        return result

    def unpack(self, fmt):
        return struct.unpack("<" + fmt, self.take(struct.calcsize("<" + fmt)))

    def one(self, fmt="I"):
        return self.unpack(fmt)[0]

    def string(self, size):
        return self.take(size).split(b"\0")[0].decode("cp949")


class Client:
    def __init__(self, root):
        self.root, self.files, self.used = root, {}, {}
        # Preserve the client overlay order: base < data.grf < event.grf.
        for prefix in ("grf-content/data0", "grf-content/data", "event-content"):
            folder = root / prefix
            for path in folder.rglob("*"):
                if path.is_file():
                    self.files[path.relative_to(folder).as_posix().casefold()] = path

    def read(self, name):
        key = str(PurePosixPath(name.replace("\\", "/"))).casefold()
        path = self.files[key]
        data = path.read_bytes()
        self.used[key] = {"file": path.relative_to(self.root).as_posix(), "bytes": len(data),
                          "sha256": hashlib.sha256(data).hexdigest()}
        return data

    def image(self, name, transparent=False):
        image = Image.open(io.BytesIO(self.read(name))).convert("RGBA")
        if transparent:
            pixels = np.array(image)
            pixels[(pixels[:, :, :3] == [255, 0, 255]).all(axis=2), 3] = 0
            image = Image.fromarray(pixels)
        return image


def rotation(angle, axis):
    axis = np.asarray(axis, dtype=float)
    if not np.linalg.norm(axis) or not angle:
        return np.eye(4)
    x, y, z = axis / np.linalg.norm(axis)
    c, s, t = math.cos(angle), math.sin(angle), 1 - math.cos(angle)
    result = np.eye(4)
    result[:3, :3] = [[t*x*x+c, t*x*y-s*z, t*x*z+s*y], [t*x*y+s*z, t*y*y+c, t*y*z-s*x],
                      [t*x*z-s*y, t*y*z+s*x, t*z*z+c]]
    return result


def translate(vector):
    result = np.eye(4)
    result[:3, 3] = vector
    return result


def read_model(data):
    """Flatten RSM 1.x node transforms; keep native positions and texture UVs."""
    r = Reader(data)
    if r.take(4) != b"GRSM":
        raise ValueError("Not an RSM model")
    version = r.unpack("BB")
    if not (1, 2) <= version <= (1, 5):
        raise ValueError(f"Unsupported RSM version {version}")
    r.take(8)
    if version >= (1, 4):
        r.take(1)
    r.take(16)
    textures = [r.string(40) for _ in range(r.one())]
    r.string(40)
    nodes = []
    for _ in range(r.one()):
        name, parent = r.string(40), r.string(40)
        tex = [r.one() for _ in range(r.one())]
        basis = np.eye(4)
        basis[:3, :3] = np.array(r.unpack("9f")).reshape(3, 3, order="F")
        offset, pos = r.unpack("3f"), r.unpack("3f")
        angle, axis, scale = r.one("f"), r.unpack("3f"), r.unpack("3f")
        vertices = np.array([(*r.unpack("3f"), 1) for _ in range(r.one())])
        uv = []
        for _ in range(r.one()):
            r.take(4)
            uv.append(r.unpack("2f"))
        faces = []
        for _ in range(r.one()):
            vi, ti = r.unpack("3H"), r.unpack("3H")
            texture, _padding, _two_sided = r.unpack("HHI")
            r.take(4)
            faces.append((vi, ti, texture))
        keys = [r.unpack("I4f") for _ in range(r.one())]
        rot = rotation(angle, axis)
        if keys:
            _frame, x, y, z, w = keys[0]
            rot = rotation(2 * math.atan2(math.sqrt(x*x+y*y+z*z), w), [x, y, z])
        local = translate(pos) @ rot @ np.diag([*scale, 1])
        nodes.append(dict(name=name, parent=parent, tex=tex, basis=basis, offset=offset,
                          local=local, vertices=vertices, uv=uv, faces=faces))
    by_name = {node["name"]: node for node in nodes}

    def world(node, trail=()):
        if node["name"] in trail:
            raise ValueError("Cyclic RSM hierarchy")
        parent = by_name.get(node["parent"])
        return (world(parent, (*trail, node["name"])) if parent and parent is not node else np.eye(4)) @ node["local"]

    for node in nodes:
        matrix = world(node)
        if len(nodes) > 1:
            matrix = matrix @ translate(node["offset"])
        node["positions"] = (matrix @ node["basis"] @ node["vertices"].T).T[:, :3]
    points = np.concatenate([node["positions"] for node in nodes])
    low, high = points.min(axis=0), points.max(axis=0)
    origin = [(low[0]+high[0])/2, high[1], (low[2]+high[2])/2]
    batches = defaultdict(list)
    for node in nodes:
        for vi, ti, texture in node["faces"]:
            name = textures[node["tex"][texture]]
            for vertex, texcoord in zip(vi, ti):
                batches[name].extend([*(node["positions"][vertex] - origin), *node["uv"][texcoord]])
    return batches


def read_world(data):
    r = Reader(data)
    if r.take(4) != b"GRSW" or r.unpack("BB") != (2, 1):
        raise ValueError("Expected RSW 2.1")
    r.take(160 + 24)
    longitude, latitude = r.unpack("II")
    diffuse, ambient = r.unpack("3f"), r.unpack("3f")
    r.take(20)
    models, fires = [], []
    for _ in range(r.one()):
        kind = r.one()
        if kind == 1:
            r.take(52)
            file = r.string(80)
            r.take(80)
            models.append({"file": file, "pos": r.unpack("3f"), "rot": r.unpack("3f"), "scale": r.unpack("3f")})
        elif kind == 2:
            r.take(108)
        elif kind == 3:
            r.take(192)
        elif kind == 4:
            r.take(80)
            pos, effect = r.unpack("3f"), r.one()
            r.take(20)
            if effect == 47:
                fires.append(pos)
        else:
            raise ValueError(f"Unsupported RSW object {kind}")
    return models, fires, dict(longitude=longitude, latitude=latitude, diffuse=diffuse, ambient=ambient)


def read_water(data):
    """The water plane of an RSW 2.1 world. Heights grow downwards, as in the terrain."""
    r = Reader(data)
    if r.take(4) != b"GRSW" or r.unpack("BB") != (2, 1):
        raise ValueError("Expected RSW 2.1")
    r.take(160)
    level, kind, height, speed, pitch, frames = r.unpack("fi3fi")
    return {"level": level, "type": kind, "waveHeight": height, "waveSpeed": speed, "wavePitch": pitch, "animSpeed": frames}


def read_sprite(data, truecolor=False):
    """Return indexed frames; with truecolor, also the RGBA frames (ACT layer kind 1)."""
    r = Reader(data)
    if r.take(2) != b"SP" or r.unpack("BB") != (1, 2):
        raise ValueError("Expected SPR 2.1")
    indexed, rgba = r.unpack("HH")
    if rgba and not truecolor:
        raise ValueError("Unexpected truecolor sprite")
    palette = np.frombuffer(data[-1024:], dtype=np.uint8).reshape(256,4).copy()
    palette[:,3] = 255
    palette[0,3] = 0
    images = []
    for _ in range(indexed):
        w, h, size = r.unpack("HHH")
        packed, pixels = Reader(r.take(size)), bytearray()
        while packed.at < len(packed.data):
            value = packed.one("B")
            pixels.extend(bytes(packed.one("B")) if value == 0 else bytes([value]))
        if len(pixels) != w*h:
            raise ValueError("SPR RLE length mismatch")
        images.append(Image.fromarray(palette[np.frombuffer(pixels,dtype=np.uint8).reshape(h,w)]))
    colour = []
    for _ in range(rgba):
        w, h = r.unpack("HH")
        # Stored bottom-up as ABGR.
        abgr = np.frombuffer(r.take(w*h*4), dtype=np.uint8).reshape(h, w, 4)[::-1]
        colour.append(Image.fromarray(np.ascontiguousarray(abgr[:, :, ::-1])))
    if r.at != len(data)-1024:
        raise ValueError("SPR data/palette boundary mismatch")
    return (images, colour) if truecolor else images


def read_sprite_indexed(data):
    """Return the raw palette indices of each indexed frame and the 256-colour palette."""
    r = Reader(data)
    if r.take(2) != b"SP" or r.unpack("BB") != (1, 2):
        raise ValueError("Expected SPR 2.1")
    indexed, rgba = r.unpack("HH")
    if rgba:
        raise ValueError("Unexpected truecolor sprite")
    palette = np.frombuffer(data[-1024:], dtype=np.uint8).reshape(256, 4).copy()
    frames = []
    for _ in range(indexed):
        w, h, size = r.unpack("HHH")
        packed, pixels = Reader(r.take(size)), bytearray()
        while packed.at < len(packed.data):
            value = packed.one("B")
            pixels.extend(bytes(packed.one("B")) if value == 0 else bytes([value]))
        if len(pixels) != w*h:
            raise ValueError("SPR RLE length mismatch")
        frames.append(np.frombuffer(bytes(pixels), dtype=np.uint8).reshape(h, w))
    if r.at != len(data)-1024:
        raise ValueError("SPR data/palette boundary mismatch")
    return frames, palette


def read_actions(data, include_anchors=False):
    r = Reader(data)
    if r.take(2) != b"AC":
        raise ValueError("Expected ACT")
    minor, major = r.unpack("BB")
    version = (major, minor)
    if not (2,0) <= version <= (2,5):
        raise ValueError(f"Unsupported ACT {version}")
    count = r.one("H")
    r.take(10)
    actions = []
    for _ in range(count):
        frames = []
        anchors = []
        for _ in range(r.one()):
            r.take(32)
            layers = []
            for _ in range(r.one()):
                x,y,index,mirror = r.unpack("4i")
                color = r.unpack("4B")
                # ACT 2.0-2.3 store one uniform scale; 2.4+ store x and y separately.
                sx, = r.unpack("f")
                sy = r.one("f") if version >= (2,4) else sx
                angle,kind = r.unpack("2i")
                if version >= (2,5):
                    r.take(8)
                layers.append(dict(x=x,y=y,index=index,mirror=mirror,color=color,sx=sx,sy=sy,angle=angle,kind=kind))
            sound = r.one("i")
            attached = [r.unpack("4i") for _ in range(r.one())] if version >= (2,3) else []
            if include_anchors:
                anchors.append(attached)
            frames.append((layers,sound))
        actions.append({"frames": frames, **({"anchors": anchors} if include_anchors else {})})
    sounds = [r.string(40) for _ in range(r.one())] if version >= (2,1) else []
    for action in actions:
        # Before ACT 2.2 the client used its default 4 ticks (100 ms) per frame.
        action["delay"] = r.one("f")*25 if version >= (2,2) else 100
    if r.at != len(data):
        raise ValueError("ACT trailing data")
    return actions, sounds
