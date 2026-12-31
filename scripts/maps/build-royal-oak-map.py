#!/usr/bin/env python3
"""Build public/maps/royal-oak*.json from US Census TIGER/Line files.

TIGER/Line is a US government work (public domain). Download, then run:

  B=https://www2.census.gov/geo/tiger/TIGER2024
  curl -O $B/ROADS/tl_2024_26125_roads.zip        # Oakland County roads
  curl -O $B/ADDRFEAT/tl_2024_26125_addrfeat.zip  # street address ranges
  curl -O $B/PLACE/tl_2024_26_place.zip           # Michigan city limits
  python3 -I scripts/maps/build-royal-oak-map.py <folder with the zips> public/maps

The map covers the city limits plus one mile. Standard library only.
"""
import io
import json
import math
import struct
import sys
import zipfile

MILE = 1609.344
# TIGER road classes drawn: highway, main road, street, ramp.
ROAD_CLASS = {"S1100": 1, "S1200": 2, "S1400": 3, "S1630": 4}


def read(path, stem):
    with zipfile.ZipFile(f"{path}/{stem}.zip") as z:
        shp, dbf = z.read(f"{stem}.shp"), z.read(f"{stem}.dbf")
    return zip(shapes(shp), rows(dbf))


def shapes(data):
    f = io.BytesIO(data[100:])
    while head := f.read(8):
        body = f.read(struct.unpack(">ii", head)[1] * 2)
        if struct.unpack("<i", body[:4])[0] == 0:
            yield []
            continue
        parts, points = struct.unpack("<ii", body[36:44])
        starts = list(struct.unpack(f"<{parts}i", body[44 : 44 + 4 * parts]))
        at = 44 + 4 * parts
        xy = struct.unpack(f"<{2 * points}d", body[at : at + 16 * points])
        pts = list(zip(xy[::2], xy[1::2]))
        yield [pts[a:b] for a, b in zip(starts, starts[1:] + [points])]


def rows(data):
    count, header, size = struct.unpack("<IHH", data[4:12])
    fields = []
    for at in range(32, header - 1, 32):
        name = data[at : at + 11].split(b"\0")[0].decode()
        fields.append((name, data[at + 16]))
    for i in range(count):
        at = header + i * size + 1
        row = {}
        for name, width in fields:
            row[name] = data[at : at + width].decode("utf-8", "replace").strip()
            at += width
        yield row


def simplify(points, tolerance):
    """Douglas-Peucker, in metres."""
    if len(points) < 3:
        return points
    (ax, ay), (bx, by) = points[0], points[-1]
    dx, dy = bx - ax, by - ay
    length = math.hypot(dx, dy)

    def off(p):
        if not length:
            return math.hypot(p[0] - ax, p[1] - ay)
        return abs(dy * (p[0] - ax) - dx * (p[1] - ay)) / length

    worst = max(range(1, len(points) - 1), key=lambda i: off(points[i]))
    if off(points[worst]) <= tolerance:
        return [points[0], points[-1]]
    return simplify(points[: worst + 1], tolerance)[:-1] + simplify(
        points[worst:], tolerance
    )


def main(source, target):
    city = next(
        parts
        for parts, row in read(source, "tl_2024_26_place")
        if row["NAME"] == "Royal Oak" and row["NAMELSAD"] == "Royal Oak city"
    )
    lons = [x for ring in city for x, _ in ring]
    lats = [y for ring in city for _, y in ring]
    mid = math.radians((min(lats) + max(lats)) / 2)
    ky = 111_132.0
    kx = 111_320.0 * math.cos(mid)
    west = min(lons) - MILE / kx
    north = max(lats) + MILE / ky
    width = round((max(lons) - min(lons)) * kx + 2 * MILE)
    height = round((max(lats) - min(lats)) * ky + 2 * MILE)

    def metres(line):
        return [((x - west) * kx, (north - y) * ky) for x, y in line]

    def inside(line):
        return any(0 <= x <= width and 0 <= y <= height for x, y in line)

    def flat(line, tolerance=5):
        return [round(v) for p in simplify(line, tolerance) for v in p]

    names, roads = [], []
    for parts, row in read(source, "tl_2024_26125_roads"):
        kind = ROAD_CLASS.get(row["MTFCC"])
        if not kind:
            continue
        for line in map(metres, parts):
            if not inside(line):
                continue
            name = row["FULLNAME"]
            if name and name not in names:
                names.append(name)
            roads.append([kind, names.index(name) if name else -1, flat(line)])

    streets = {}
    for parts, row in read(source, "tl_2024_26125_addrfeat"):
        name = row["FULLNAME"]
        if not name or not parts:
            continue
        sides = []
        for side in "LR":
            a, b = row[side + "FROMHN"], row[side + "TOHN"]
            if a.isdigit() and b.isdigit():
                sides.append([int(a), int(b), row["ZIP" + side]])
        line = metres(parts[0])
        if sides and inside(line):
            streets.setdefault(name.upper(), []).append([sides, flat(line)])

    def save(file, value):
        with open(f"{target}/{file}", "w") as out:
            json.dump(value, out, separators=(",", ":"))
            out.write("\n")

    save(
        "royal-oak.json",
        {
            "source": "US Census Bureau TIGER/Line 2024",
            "width": width,
            "height": height,
            "boundary": [flat(metres(ring), 8) for ring in city],
            "names": names,
            "roads": roads,
        },
    )
    save("royal-oak-addresses.json", {"streets": streets})


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
