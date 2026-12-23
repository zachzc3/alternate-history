# Base maps

Real historical borders used by the year slider maps.

These files are simplified copies of the world maps in
[aourednik/historical-basemaps](https://github.com/aourednik/historical-basemaps) by André Ourednik,
licensed under the GNU GPL v3 (see `LICENSE` in this folder). They are approximate, so treat them as a
backdrop rather than an authority.

Rebuild or add years with `python3 tools/build_maps.py` (edit `YEARS` in that script first).
Each feature keeps two properties: `n` (the original `NAME`) and `s` (the original `SUBJECTO`, the
power in charge of it, which is what the map colors by).
