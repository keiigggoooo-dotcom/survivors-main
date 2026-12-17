"""Rebuild the Orc Village web assets from the extracted native client.

python3 scripts/build-orc-village-map.py --source /path/to/RAGNAROK_261002-assets
Requires Pillow and numpy at build time only.
"""
from build_orc_village_assets import main

if __name__ == "__main__":
    main()
