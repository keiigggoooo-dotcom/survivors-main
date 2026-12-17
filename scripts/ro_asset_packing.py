"""Lossless packing for the web client; no quantization or resampling."""
import hashlib
import io
import math

import numpy as np
from PIL import Image, ImageOps


def save_png(image, path, metadata=None):
    """Use an exact palette only when it is smaller than the original mode."""
    options = {"format": "PNG", "optimize": True}
    if metadata is not None:
        options["pnginfo"] = metadata
    original = io.BytesIO()
    image.save(original, **options)
    encoded = original.getvalue()
    # Counting first avoids a costly full unique/sort on truecolor textures.
    rgba = image.convert("RGBA")
    if rgba.getcolors(256) is not None:
        pixels = np.asarray(rgba)
        colors, indices = np.unique(pixels.reshape(-1, 4), axis=0, return_inverse=True)
        indexed = Image.fromarray(indices.reshape(image.height, image.width).astype(np.uint8))
        indexed.putpalette(bytes(colors[:, :3].flatten()).ljust(768, b"\0"))
        indexed.info["transparency"] = bytes(colors[:, 3])
        candidate = io.BytesIO()
        indexed.save(candidate, **options)
        if len(candidate.getvalue()) < len(encoded):
            encoded = candidate.getvalue()
    # This also catches palette alpha or PNG writer regressions during rebuilds.
    decoded = Image.open(io.BytesIO(encoded)).convert("RGBA")
    if decoded.tobytes() != rgba.tobytes():
        raise ValueError(f"PNG encoding changed pixels: {path}")
    path.write_bytes(encoded)


def pack_sprite_atlas(rendered, share_mirrors=True):
    """Keep logical frames/anchors, sharing identical and mirrored pixels."""
    images, lookup, references = [], {}, []
    for image, anchor in rendered:
        key = (*image.size, hashlib.sha256(image.tobytes()).digest())
        index, mirrored = lookup.get(key), False
        if index is None and share_mirrors:
            mirror = ImageOps.mirror(image)
            mirror_key = (*image.size, hashlib.sha256(mirror.tobytes()).digest())
            index = lookup.get(mirror_key)
            mirrored = index is not None
        if index is None:
            index = len(images)
            images.append(image)
            lookup[key] = index
        references.append((index, anchor, mirrored))

    order = sorted(range(len(images)), key=lambda i: (-images[i].height, -images[i].width, i))
    minimum = max(image.width for image in images)
    area = sum((image.width + 1) * (image.height + 1) for image in images)
    widths = {max(minimum, width) for width in (256, 384, 512, 768, 1024, 1536, 2048)}
    widths.add(max(minimum, math.ceil(math.sqrt(area) / 64) * 64))

    def layout(width):
        rows, positions = [], {}
        for index in order:
            image = images[index]
            available = [row for row in rows if row[2] >= image.height and row[0] + image.width <= width]
            if available:
                row = min(available, key=lambda row: width - row[0] - image.width)
            else:
                row = [0, sum(row[2] + 1 for row in rows), image.height]
                rows.append(row)
            positions[index] = (row[0], row[1])
            row[0] += image.width + 1
        used_width = max(positions[i][0] + image.width for i, image in enumerate(images))
        used_height = max(positions[i][1] + image.height for i, image in enumerate(images))
        return (used_width * used_height, max(used_width, used_height), used_width, used_height, positions)

    layouts = [layout(width) for width in sorted(widths)]
    # Keep every side within what WebGL devices load (2048, else 4096); wider rows are only
    # tried for large native sprites (mounted knights, MVPs) that do not fit 2048 pixels.
    if min(layouts, key=lambda layout: layout[:4])[1] > 2048:
        layouts += [layout(max(minimum, width)) for width in range(2112, 4097, 64) if max(minimum, width) not in widths]
    fitting = [layout for layout in layouts if layout[1] <= 2048] or [layout for layout in layouts if layout[1] <= 4096]
    if not fitting:
        raise ValueError("Sprite atlas does not fit a 4096-pixel texture")
    _, _, width, height, positions = min(fitting, key=lambda layout: layout[:4])
    sheet = Image.new("RGBA", (width, height))
    for index, image in enumerate(images):
        sheet.paste(image, positions[index])
    frames = []
    for original, (index, anchor, mirrored) in zip(rendered, references):
        image, _ = original
        x, y = positions[index]
        frame = [x, y, *image.size, *anchor]
        if mirrored:
            frame.extend((1, 1))  # Existing Pixi loader: scale=1, horizontal mirror.
        frames.append(frame)
        restored = sheet.crop((x, y, x + image.width, y + image.height))
        if mirrored:
            restored = ImageOps.mirror(restored)
        if restored.tobytes() != image.tobytes():
            raise ValueError("Sprite packing changed frame pixels")
    return sheet, frames, len(images)


def shared_sound_files(assets, manifest):
    """Share only byte-identical sound content, never just a matching filename."""
    result = {}
    for relative in sorted(set(manifest["sounds"].values())):
        if not relative.startswith("sounds/pyramid/"):
            path = assets / relative
            result.setdefault(hashlib.sha256(path.read_bytes()).digest(), relative)
    return result
