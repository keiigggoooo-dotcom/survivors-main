"""Import original advanced job bodies and Peco variants from the extracted RO client.

Requires Pillow and numpy. Run npm run build:startup afterwards to refresh
the character selection palettes.
"""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
from PIL import Image
from PIL.PngImagePlugin import PngInfo

from build_pyramid_assets import ASSETS, dump, source_metadata
from ro_asset_packing import pack_sprite_atlas, save_png
from ro_character_sprites import ACTIONS, render_pose
from ro_client_assets import Client, read_actions, read_sprite_indexed


JOBS = {
    "lord_knight": "로드나이트",
    "lord_knight_peco": "로드페코",
    "paladin_peco": "페코팔라딘",
    "high_wizard": "하이위저드",
    "clown": "클라운",
    "gypsy": "집시",
    "champion": "챔피온",
    "assassin_cross": "어쌔신크로스",
    "stalker": "스토커",
    "whitesmith": "화이트스미스",
    "creator": "크리에이터",
}

# These bodies already ship with the base game. Keep their atlases and ACT data.
PALETTE_ONLY = {
    "paladin": "팔라딘", "professor": "프로페서", "high_priest": "하이프리스트", "sniper": "스나이퍼",
}
NATIVE_COLORS = 4


def build_palette(client, job, source_name, gender, target, ramps):
    sex = "남" if gender == "m" else "여"
    # Clown is called 클라운 in sprites and 크라운 in palettes.
    name = "크라운" if job == "clown" else source_name
    native = np.stack([
        np.frombuffer(client.read(f"data/palette/몸/{name}_{sex}_{number}.pal"), dtype=np.uint8).reshape(256, 4)
        for number in range(NATIVE_COLORS)
    ])
    native[:, :, 3] = 255
    native[:, 0, 3] = 0

    # Both alternate palettes change the main fabric. Keep the trim, skin,
    # outlines and Peco separate even when they share RGB values with it.
    changed = (native[2:, :, :3] != native[0, :, :3]).any(axis=2)
    cloth = changed.all(axis=0)
    # Color 3 also includes the Lord Knight breastplate (visible from the
    # front on a Peco) and the Whitesmith trim (the trousers start ash blue).
    if job in ("lord_knight", "lord_knight_peco", "whitesmith"):
        cloth = changed[1].copy()
    cloth[:3] = False
    cloth[192:] = False
    # Transfer the existing game's light-to-dark dye ramps by brightness,
    # since the location of each fabric in the palette varies by job and sex.
    brightness = native[0, cloth, :3] @ [0.299, 0.587, 0.114]
    shade = np.clip(np.rint((245 - brightness) / 30), 0, 7).astype(int)
    colors = np.repeat(native[:1], max(ramps) + 1, axis=0)
    colors[:NATIVE_COLORS] = native
    for row, ramp in ramps.items():
        colors[row, cloth, :3] = ramp[shade]
    metadata = PngInfo()
    metadata.add_text("Source", f"RO {job}_{gender} native palettes 0-3 and game dyes from body_knight_m.pal.png")
    save_png(Image.fromarray(colors), target / f"body_{job}_{gender}.pal.png", metadata)


def build_body(client, job, source_name, gender, target):
    sex = "남" if gender == "m" else "여"
    source = f"data/sprite/인간족/몸통/{sex}/{source_name}_{sex}"
    indices, _ = read_sprite_indexed(client.read(source + ".spr"))
    actions, _ = read_actions(client.read(source + ".act"), include_anchors=True)
    if len(actions) != len(ACTIONS) * 8:
        raise ValueError(f"Unexpected character action count: {source}")
    # Red stores the original SPR index. The existing loader resolves the palette.
    images = []
    for pixels in indices:
        rgba = np.zeros((*pixels.shape, 4), dtype=np.uint8)
        rgba[:, :, 0] = pixels
        rgba[:, :, 3] = np.where(pixels > 0, 255, 0)
        images.append(Image.fromarray(rgba))
    rendered, lookup, exported = [], {}, {}
    for group, name in enumerate(ACTIONS):
        directions = []
        for direction in range(8):
            action = actions[group * 8 + direction]
            poses = []
            for (layers, _), anchors in zip(action["frames"], action["anchors"]):
                image, origin = render_pose(images, layers)
                key = (image.size, origin, hashlib.sha256(image.tobytes()).digest())
                if key not in lookup:
                    lookup[key] = len(rendered)
                    rendered.append((image, origin))
                if len(anchors) != 1:
                    raise ValueError(f"Expected one head attachment: {source}, {name}")
                _, x, y, _ = anchors[0]
                poses.append([lookup[key], x, y])
            directions.append(poses)
        exported[name] = {"delay": actions[group * 8]["delay"], "dirs": directions}

    sheet, frames, _ = pack_sprite_atlas(rendered, share_mirrors=False)
    name = f"body_{job}_{gender}"
    meta = source_metadata(source + ".spr / .act")
    save_png(sheet, target / f"{name}.png", meta)
    dump(target / f"{name}.json", {
        "image": f"{name}.png", "palette": f"{name}.pal.png", "palettes": NATIVE_COLORS,
        "frames": frames, "actions": exported,
    })
    return {"job": job, "gender": gender, "source": source, "frames": len(frames),
            "atlasSize": list(sheet.size), "palettes": NATIVE_COLORS}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True)
    args = parser.parse_args()
    client = Client(args.source.resolve())
    manifest_path = ASSETS / "manifest.json"
    manifest = json.loads(manifest_path.read_text())
    target = ASSETS / "parts"
    # The knight's armor uses a complete eight-shade ramp for each dye.
    # Shadow's dark purple is on the cape, with silver highlights on the armor.
    reference = np.asarray(Image.open(target / "body_knight_m.pal.png").convert("RGB"))
    ramps = {}
    for dye in manifest["characters"]["dyes"]:
        start = 8 if dye["name"] == "Shadow" else 40
        ramps[dye["row"]] = reference[dye["row"], start:start + 8]
    reports = []
    for job, name in {**JOBS, **PALETTE_ONLY}.items():
        genders = ("m",) if job == "clown" else ("f",) if job == "gypsy" else ("m", "f")
        for gender in genders:
            if job in JOBS:
                reports.append(build_body(client, job, name, gender, target))
            else:
                path = target / f"body_{job}_{gender}.json"
                part = json.loads(path.read_text())
                if part["palettes"] != NATIVE_COLORS:
                    part["palettes"] = NATIVE_COLORS
                    dump(path, part)
            build_palette(client, job, name, gender, target, ramps)
            manifest["characters"]["bodies"].setdefault(job, {})[gender] = {
                "json": f"parts/body_{job}_{gender}.json", "palettes": NATIVE_COLORS,
            }
    # Equipment has its own importer. Advanced shields can have job-specific ACT files.
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")
    outputs = []
    for report in reports:
        for suffix in (".json", ".png", ".pal.png"):
            path = target / f"body_{report['job']}_{report['gender']}{suffix}"
            outputs.append({"file": path.relative_to(ASSETS).as_posix(),
                            "sha256": hashlib.sha256(path.read_bytes()).hexdigest()})
    dump(target / "advanced-jobs-provenance.json", {
        "bodies": reports, "sources": client.used, "outputs": outputs,
        "notes": "Native SPR indices, palettes 0-3, ACT timing, transforms and head attachments. "
                 "Named game dyes use body_knight_m.pal.png ramps on native clothing indices. "
                 "Clown uses the male body and Gypsy the female body in the original client.",
    })
    print(json.dumps(reports, ensure_ascii=False))


if __name__ == "__main__":
    main()
