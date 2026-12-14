"""Refresh compact, version-controlled snapshots. Run explicitly, never on a client."""
from collections import defaultdict
from pathlib import Path
import json
from hashlib import sha256
from urllib.parse import urlencode
from urllib.request import urlopen
from xml.etree import ElementTree

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / '.data-cache'
CACHE.mkdir(exist_ok=True)
OUT = ROOT / 'data'
sources = {}


def record(name, url, raw):
    sources[name] = dict(source=url, sha256=sha256(raw).hexdigest())


def city(dataset, fields, count):
    query = urlencode({'$limit': 60000, '$order': ':id', '$select': fields})
    url = f'https://data.cityofchicago.org/resource/{dataset}.geojson'
    if fields:
        url += '?' + query
    path = CACHE / dataset
    if not path.exists():
        with urlopen(url, timeout=120) as response:
            path.write_bytes(response.read())
    raw = path.read_bytes()
    record(dataset, url, raw)
    features = json.loads(raw)['features']
    if len(features) != count:
        raise ValueError(f'Review {dataset} count change from {count} to {len(features)}')
    return features


def path(points, scale):
    # The first pair is absolute, remaining coordinates are deltas.
    x = y = 0
    result = []
    for lon, lat in points:
        if not (-89 < lon < -86 and 41 < lat < 44):
            raise ValueError((lon, lat))
        u, v = round(lon * scale), round(lat * scale)
        if (u, v) != (x, y):
            result.extend((u - x, v - y))
        x, y = u, v
    return result


def region(name, rings):
    xs, ys = zip(*rings[0])
    for ring in rings:
        if len(ring) < 4 or ring[0] != ring[-1]:
            raise ValueError(f'Invalid ring in {name}')
    return [name, [min(xs), min(ys), max(xs), max(ys)],
            [path(r, 1_000_000) for r in rings]]


def kml():
    raw = (ROOT / 'xml/chicago.kml').read_bytes()
    record('neighborhoods', 'https://chicagomap.zolk.com/sources/neighborhoods/source.kml', raw)
    regions = []
    for place in ElementTree.fromstring(raw).findall('.//{*}Placemark'):
        for poly in place.findall('.//{*}Polygon'):
            rings = []
            for coord in poly.findall('.//{*}coordinates'):
                rings.append([tuple(map(float, pt.split(',')[:2])) for pt in coord.text.split()])
            regions.append(region(place.findtext('{*}name'), rings))
    if len(regions) != 228 or sum(len(r[2]) for r in regions) != 233:
        raise ValueError('Review neighborhood or hole count change')
    return regions


def community_areas():
    for f in city('igwz-8jzy', '', 77):
        name = f['properties']['community'].title().replace('Mckinley', 'McKinley').replace('Ohare', "O'Hare")
        for rings in f['geometry']['coordinates']:
            yield region(name, rings)


def artwork():
    # Decorative detail only. A single citywide file avoids location-specific requests.
    layers = {}
    for name, source, count in [('parks', 'ejsh-fztr', 617), ('water', 'knfe-65pw', 605)]:
        layers[name] = [[path(ring, 100000) for ring in polygon]
                        for f in city(source, 'the_geom', count)
                        for polygon in f['geometry']['coordinates']]
    # Group nearby street segments to skip off-screen streets at draw time.
    streets = defaultdict(list)
    for f in city('pr57-gg9e', 'the_geom,class,street_nam', 56338):
        kind = f['properties'].get('class')
        if kind in ('RIV', '9'):
            continue
        layer = 2 if kind in ('1', '2', 'E') else 1 if kind == '3' else 0
        for line in f['geometry']['coordinates']:
            encoded = path(line, 100000)
            if len(encoded) >= 4:
                x, y = encoded[:2]
                streets[x // 1000, y // 1000, layer].append(encoded)
    layers['streets'] = [[layer, lines] for (_, _, layer), lines in sorted(streets.items())]
    return layers


def write(name, obj):
    (OUT / name).write_text(json.dumps(obj, separators=(',', ':')) + '\n')


write('neighborhoods.json', kml())
write('communities.json', list(community_areas()))
write('map.json', artwork())
(OUT / 'sources.json').write_text(json.dumps(sources, indent=2) + '\n')
