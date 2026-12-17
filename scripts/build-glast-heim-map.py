"""Rebuild the Glast Heim Castle web assets from the extracted native client.

python3 scripts/build-glast-heim-map.py --source /path/to/RAGNAROK_261002-assets
Requires Pillow and numpy at build time only.
"""
from build_glast_heim_assets import main

if __name__ == "__main__":
    main()
