"""Export the guild's Sun God Helm and its crafting material from the local RO client."""
import argparse
import json
from pathlib import Path

from build_xmas_cosmetics import ASSETS, Client, build_icon, build_part


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True)
    client = Client(parser.parse_args().source.resolve())
    manifest_path = ASSETS / "manifest.json"
    manifest = json.loads(manifest_path.read_text())
    parts = {}
    for gender in ("m", "f"):
        name = f"acc_5022_{gender}"
        build_part(client, "태양신의모자", gender, ASSETS / "parts/equip", name)
        parts[gender] = f"parts/equip/{name}.json"
    build_icon(client, "태양신의모자", 5022)
    build_icon(client, "태양신의상징", 7086)
    manifest["equipment"]["headgear"]["5022"] = parts
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")


if __name__ == "__main__":
    main()
