"""Cuts the farm out of a free LINZ aerial photo set into map tiles for the web app.

Needs: pip install rasterio pillow
Run:   python scripts/farm-photo.py
For a newer photo, change SOURCE and OUT, then PHOTO_FOLDER in farm-map-style.ts. Use a new folder
name each time, because phones keep the old tiles. Photo: sourced from LINZ, CC BY 4.0.
"""
import json
import math
import os
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor

os.environ["GDAL_DISABLE_READDIR_ON_OPEN"] = "EMPTY_DIR"
import numpy as np
import rasterio
from PIL import Image
from rasterio.transform import from_bounds
from rasterio.warp import Resampling, reproject, transform_bounds
from rasterio.windows import Window
from rasterio.windows import from_bounds as window_from_bounds

Image.MAX_IMAGE_PIXELS = None  # Our own picture is far over Pillow's safety limit.

SOURCE = "https://nz-imagery.s3.ap-southeast-2.amazonaws.com/tasman/tasman_2024-2025_0.25m/rgb/2193/"
OUT = os.path.join(os.path.dirname(__file__), "../artifacts/farm-planner-web/public/farm-photo-2024")
WEST, SOUTH, EAST, NORTH = 172.8935, -41.2195, 172.919, -41.202  # FARM_BOUNDS in farm-map-style.ts
MIN_ZOOM, MAX_ZOOM = 13, 19
HALF = 20037508.342789244


def load(address):
    for wait in (1, 3, 9, None):
        try:
            with urllib.request.urlopen(SOURCE + address, timeout=30) as response:
                return json.load(response)
        except OSError:
            if wait is None:
                raise
            time.sleep(wait)


def covers_farm(item):
    west, south, east, north = load(item)["bbox"]
    return west < EAST and east > WEST and south < NORTH and north > SOUTH


def tile_x(lon):
    return int((lon + 180) / 360 * 2**MAX_ZOOM)


def tile_y(lat):
    return int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * 2**MAX_ZOOM)


def farm_picture(x0, y0, x1, y1):
    items = [link["href"].removeprefix("./") for link in load("collection.json")["links"] if link["rel"] == "item"]
    with ThreadPoolExecutor(16) as pool:
        sheets = [item for item, wanted in zip(items, pool.map(covers_farm, items)) if wanted]
    size = 2 * HALF / 2**MAX_ZOOM
    box = (-HALF + x0 * size, HALF - (y1 + 1) * size, -HALF + (x1 + 1) * size, HALF - y0 * size)
    width, height = (x1 - x0 + 1) * 256, (y1 - y0 + 1) * 256
    picture = np.zeros((3, height, width), np.uint8)
    for sheet in sheets:
        with rasterio.open("/vsicurl/" + SOURCE + sheet.replace(".json", ".tiff")) as photo:
            wanted = window_from_bounds(*transform_bounds("EPSG:3857", photo.crs, *box), photo.transform)
            window = wanted.round_offsets().round_lengths().intersection(Window(0, 0, photo.width, photo.height))
            part = np.zeros_like(picture)
            reproject(photo.read([1, 2, 3], window=window), part, src_transform=photo.window_transform(window), src_crs=photo.crs,
                      dst_transform=from_bounds(*box, width, height), dst_crs="EPSG:3857", resampling=Resampling.bilinear)
            new = part.any(0) & ~picture.any(0)
            picture[:, new] = part[:, new]
    if not picture.any(0).all():
        raise SystemExit("The photo does not cover the whole farm.")
    return Image.fromarray(picture.transpose(1, 2, 0))


def main():
    x0, x1, y0, y1 = tile_x(WEST), tile_x(EAST), tile_y(NORTH), tile_y(SOUTH)
    # See-through outside the cut, so the map's own background shows there and not black.
    picture = farm_picture(x0, y0, x1, y1).convert("RGBA")

    def save(tile):
        zoom, x, y = tile
        up = MAX_ZOOM - zoom
        left, top, span = ((x << up) - x0) * 256, ((y << up) - y0) * 256, 256 << up
        image = picture.crop((left, top, left + span, top + span))
        if up:
            image = image.resize((256, 256), Image.LANCZOS)
        os.makedirs(f"{OUT}/{zoom}/{x}", exist_ok=True)
        image.save(f"{OUT}/{zoom}/{x}/{y}.webp", quality=70)

    tiles = [(zoom, x, y) for zoom in range(MIN_ZOOM, MAX_ZOOM + 1) for up in [MAX_ZOOM - zoom]
             for x in range(x0 >> up, (x1 >> up) + 1) for y in range(y0 >> up, (y1 >> up) + 1)]
    with ThreadPoolExecutor(8) as pool:
        list(pool.map(save, tiles))
    print(f"{len(tiles)} tiles in {os.path.normpath(OUT)}")


if __name__ == "__main__":
    main()
