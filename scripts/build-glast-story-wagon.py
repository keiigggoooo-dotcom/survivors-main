"""Pack the client models used for the Glast Heim story's prison wagon."""

import argparse
import hashlib
from pathlib import Path

import numpy as np

from build_pyramid_assets import ASSETS, dump
from ro_asset_packing import save_png
from ro_client_assets import Client, read_model


CART = "data/model/rockridge/cart_j_01.rsm"
BARS = "data/model/prontera/jail_02.rsm"
DOOR = "data/model/prontera/jail_01.rsm"


def build_wagon(client, output):
    output.mkdir(parents=True, exist_ok=True)
    textures = {}
    data, models = [], []

    def add_model(file, placements):
        batches = read_model(client.read(file))
        meshes = []
        for texture, values in batches.items():
            if texture not in textures:
                index = textures[texture] = len(textures)
                save_png(client.image("data/texture/" + texture, transparent=True),
                         output / f"t{index}.png")
            vertices = np.array(values, dtype=np.float32).reshape(-1, 5)
            offset = len(data)
            for x, y, z, width, height, angle in placements:
                placed = vertices.copy()
                length = placed[:, 0] * width
                depth = placed[:, 2]
                placed[:, 0] = length * np.cos(angle) + depth * np.sin(angle) + x
                placed[:, 1] = placed[:, 1] * height + y
                placed[:, 2] = -length * np.sin(angle) + depth * np.cos(angle) + z
                data.extend(placed.flatten())
            meshes.append({"tex": textures[texture], "offset": offset,
                           "count": len(vertices) * len(placements)})
        models.append({"file": file, "meshes": meshes})

    # Center the usable floor on the actors, then fit the bars to the bed.
    add_model(CART, [(5.0, 0, 0, 1, 1, 0)])
    add_model(BARS, [(0, -7.7, 7.1, .64, .46, 0),
                     (-12, -7.7, 0, .35, .46, np.pi / 2),
                     (12, -7.7, 0, .35, .46, np.pi / 2)])
    add_model(DOOR, [(-12.5, -7.7, 0, .82, .53, np.pi)])

    np.asarray(data, dtype="<f4").tofile(output / "models.bin")
    dump(output / "models.json", {
        "textures": [f"t{i}.png" for i in range(len(textures))],
        "models": models,
    })
    files = [output / "models.bin", output / "models.json",
             *(output / f"t{i}.png" for i in range(len(textures)))]
    dump(output / "import-provenance.json", {
        "sources": list(client.used.values()),
        "outputs": [{"file": p.name, "sha256": hashlib.sha256(p.read_bytes()).hexdigest()}
                    for p in files],
    })


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True)
    args = parser.parse_args()
    build_wagon(Client(args.source.resolve()), ASSETS / "props/glast-wagon")
