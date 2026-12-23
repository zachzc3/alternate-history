#!/usr/bin/env python3
"""Build the map data the site reads.

1. Base maps: downloads real historical borders from aourednik/historical-basemaps
   (GPL-3.0, see data/basemaps/README.md), simplifies them for the web and writes
   data/basemaps/world_<year>.geojson.
2. Scenario regions: for every scenarios/<slug>/world.json that has map.regionDefs,
   cuts each region out of a base map and writes scenarios/<slug>/regions.geojson.

A region definition looks like:
  {"id": "upper-canada", "base": 1815,
   "names": ["Canada"],            # optional: only features with these NAMEs
   "subjects": ["Spain"],          # optional: or features with these SUBJECTOs
   "mask": [[lng, lat], ...],      # optional: polygon to clip to (lng, lat order)
   "minus": ["other-region-id"]}   # optional: cut out regions defined earlier
If you would rather draw regions by hand, draw them on https://geojson.io, give each
feature an "id" property and save the file as scenarios/<slug>/regions.geojson.

Usage:  pip install shapely   then   python3 tools/build_maps.py
"""
import json, os, sys, urllib.request
from pathlib import Path
from shapely.geometry import shape, mapping, Polygon
from shapely.ops import unary_union
from shapely.validation import make_valid

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / 'tools' / '.cache'
OUT = ROOT / 'data' / 'basemaps'
SRC = 'https://raw.githubusercontent.com/aourednik/historical-basemaps/master/geojson/world_{}.geojson'
YEARS = ['bc1', '100', '1783', '1800', '1815', '1880', '1900', '1914', '1920', '1938', '1945', '1960', '1994', '2010']
TOL = 0.07  # degrees; enough detail for a world or continent view


def key(y):
    y = str(y)
    return 'bc' + y[1:] if y.startswith('-') else y


def raw(y):
    CACHE.mkdir(parents=True, exist_ok=True)
    p = CACHE / f'world_{key(y)}.geojson'
    if not p.exists():
        print('downloading', p.name)
        urllib.request.urlretrieve(SRC.format(key(y)), p)
    return json.loads(p.read_text())


def rnd(obj, nd=2):
    if isinstance(obj, dict):
        return {k: (rnd(v, nd) if k == 'coordinates' else v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        if obj and isinstance(obj[0], (int, float)):
            return [round(obj[0], nd), round(obj[1], nd)]
        return [rnd(o, nd) for o in obj]
    return obj


def polys_only(g):
    g = make_valid(g)
    if g.geom_type in ('Polygon', 'MultiPolygon'):
        return g
    parts = [p for p in getattr(g, 'geoms', []) if p.geom_type in ('Polygon', 'MultiPolygon')]
    return unary_union(parts) if parts else None


def simplify(g, tol=TOL):
    g = polys_only(g)
    if g is None or g.is_empty:
        return None
    s = polys_only(g.simplify(tol, preserve_topology=True))
    if s is None or s.is_empty:
        return None
    # drop tiny specks
    if s.geom_type == 'MultiPolygon':
        keep = [p for p in s.geoms if p.area > tol * tol * 2]
        if not keep:
            keep = [max(s.geoms, key=lambda p: p.area)]
        s = unary_union(keep)
    return s


def build_basemaps():
    OUT.mkdir(parents=True, exist_ok=True)
    for y in YEARS:
        feats = []
        for f in raw(y)['features']:
            if not f.get('geometry'):
                continue
            g = simplify(shape(f['geometry']))
            if g is None:
                continue
            p = f['properties']
            name = (p.get('NAME') or '').strip()
            subj = (p.get('SUBJECTO') or '').strip()
            feats.append({'type': 'Feature', 'properties': {'n': name, 's': subj},
                          'geometry': rnd(mapping(g))})
        out = OUT / f'world_{y}.geojson'
        out.write_text(json.dumps({'type': 'FeatureCollection', 'features': feats}, separators=(',', ':')))
        print(f'{out.relative_to(ROOT)}: {len(feats)} shapes, {out.stat().st_size // 1024} KB')


def build_regions():
    for wj in sorted(ROOT.glob('scenarios/*/world.json')):
        world = json.loads(wj.read_text())
        defs = (world.get('map') or {}).get('regionDefs')
        if not defs:
            continue
        done, feats = {}, []
        for d in defs:
            base = raw(d['base'])['features']
            names, subs = set(d.get('names', [])), set(d.get('subjects', []))
            geoms = []
            for f in base:
                if not f.get('geometry'):
                    continue
                p = f['properties']
                n, s = (p.get('NAME') or '').strip(), (p.get('SUBJECTO') or '').strip()
                if (names or subs) and n not in names and s not in subs:
                    continue
                geoms.append(polys_only(shape(f['geometry'])))
            g = unary_union([x for x in geoms if x is not None])
            if d.get('mask'):
                g = g.intersection(Polygon(d['mask']).buffer(0))
            for m in d.get('minus', []):
                if m in done:
                    g = g.difference(done[m])
            g = polys_only(g)
            if g is None or g.is_empty:
                print(f'  !! {wj.parent.name}/{d["id"]}: empty region, check its names or mask')
                continue
            done[d['id']] = g
            s = simplify(g)
            feats.append({'type': 'Feature', 'properties': {'id': d['id'], 'name': d.get('name', d['id'])}, 'geometry': rnd(mapping(s))})
        out = wj.parent / 'regions.geojson'
        out.write_text(json.dumps({'type': 'FeatureCollection', 'features': feats}, separators=(',', ':')))
        print(f'{out.relative_to(ROOT)}: {len(feats)} regions, {out.stat().st_size // 1024} KB')


if __name__ == '__main__':
    if 'regions' not in sys.argv[1:]:
        build_basemaps()
    build_regions()
