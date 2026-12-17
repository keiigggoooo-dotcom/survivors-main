"""Rebuild the Hunter falcon web part from the extracted native client.

python3 scripts/build-falcon-sprite.py --source /path/to/RAGNAROK_261002-assets
Requires Pillow and numpy at build time only.
"""
from build_falcon_assets import main

if __name__ == "__main__":
    main()
