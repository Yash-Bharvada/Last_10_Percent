"""Download verified CC0 and CC-BY vehicle GLB models locally into public/assets/models/vehicles/
and record provenance + byte sizes in ASSET_MANIFEST.json.
"""
from pathlib import Path
import io
import json
import zipfile
import requests

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / "public" / "assets" / "models" / "vehicles"
DEST.mkdir(parents=True, exist_ok=True)
MANIFEST = ROOT / "ASSET_MANIFEST.json"
HEADERS = {"User-Agent": "TheLast10Percent/1.0 (offline browser game asset acquisition)"}

KENNEY_CAR_KIT_URL = "https://opengameart.org/sites/default/files/kenney_car-kit_3.1.zip"
KENNEY_CAR_KIT_PAGE = "https://opengameart.org/content/car-kit"
KENNEY_CAR_FILES = [
    ("sedan.glb", "Kenney Car Kit - Sedan"),
    ("sedan-sports.glb", "Kenney Car Kit - Sports Sedan"),
    ("hatchback-sports.glb", "Kenney Car Kit - Hatchback"),
    ("suv.glb", "Kenney Car Kit - SUV"),
    ("suv-luxury.glb", "Kenney Car Kit - Luxury SUV"),
    ("delivery.glb", "Kenney Car Kit - Delivery Van"),
    ("van.glb", "Kenney Car Kit - Van"),
    ("taxi.glb", "Kenney Car Kit - Taxi"),
    ("wheel-default.glb", "Kenney Car Kit - Wheel"),
]

DIRECT_MODELS = [
    {
        "filename": "racing/motorcycle.glb",
        "name": "Kenney Racing Kit - Motorcycle",
        "author": "Kenney",
        "sourceUrl": "https://github.com/KenneyNL/Starter-Kit-Racing",
        "license": "CC0-1.0",
        "url": "https://raw.githubusercontent.com/KenneyNL/Starter-Kit-Racing/main/models/vehicle-motorcycle.glb",
    },
    {
        "filename": "racing/Textures/colormap.png",
        "name": "Kenney Racing Kit - Texture",
        "author": "Kenney",
        "sourceUrl": "https://github.com/KenneyNL/Starter-Kit-Racing",
        "license": "CC0-1.0",
        "url": "https://raw.githubusercontent.com/KenneyNL/Starter-Kit-Racing/main/models/Textures/colormap.png",
    },
    {
        "filename": "bus.glb",
        "name": "City Bus",
        "author": "Poly by Google",
        "sourceUrl": "https://poly.pizza/m/4CPpvEmrMoF",
        "license": "CC-BY-3.0",
        "url": "https://static.poly.pizza/635a02b7-4260-42a5-bd52-987511d6e3e0.glb",
    },
    {
        "filename": "scooter.glb",
        "name": "Vespa Scooter",
        "author": "Jasmine Roberts",
        "sourceUrl": "https://poly.pizza/m/blGLclvvdEM",
        "license": "CC-BY-3.0",
        "url": "https://static.poly.pizza/b771a0df-3c43-42a9-b0dd-6e3d10a83b31.glb",
    },
]


def main():
    rows = {r["localPath"]: r for r in json.loads(MANIFEST.read_text("utf8"))} if MANIFEST.exists() else {}

    # Remove old flat motorcycle path if present
    old_moto = DEST / "motorcycle.glb"
    if old_moto.is_file():
        old_moto.unlink()
    rows.pop("public/assets/models/vehicles/motorcycle.glb", None)

    # 1. Extract Kenney Car Kit 3.1 GLBs + colormap.png from OpenGameArt CC0 archive
    car_files = KENNEY_CAR_FILES + [("Textures/colormap.png", "Kenney Car Kit - Texture")]
    need_kenney = [f for f, _ in car_files if not (DEST / f).is_file()]
    if need_kenney:
        print("Downloading Kenney Car Kit 3.1 (CC0) from OpenGameArt...", flush=True)
        resp = requests.get(KENNEY_CAR_KIT_URL, headers=HEADERS, timeout=45)
        resp.raise_for_status()
        with zipfile.ZipFile(io.BytesIO(resp.content)) as zf:
            for fname, label in car_files:
                zpath = f"Models/GLB format/{fname}"
                out = DEST / fname
                out.parent.mkdir(parents=True, exist_ok=True)
                out.write_bytes(zf.read(zpath))
                print(f"  extracted {fname} ({out.stat().st_size} bytes)", flush=True)

    for fname, label in car_files:
        out = DEST / fname
        key = out.relative_to(ROOT).as_posix()
        rows[key] = {
            "assetId": f"vehicle_{out.stem}",
            "name": label,
            "author": "Kenney",
            "sourceUrl": KENNEY_CAR_KIT_PAGE,
            "license": "CC0-1.0",
            "localPath": key,
            "fileSize": out.stat().st_size,
        }

    # 2. Direct GLB downloads (Kenney Motorcycle CC0 + Poly Pizza Bus & Scooter CC-BY-3.0)
    for item in DIRECT_MODELS:
        out = DEST / item["filename"]
        out.parent.mkdir(parents=True, exist_ok=True)
        if not out.is_file():
            print(f"Downloading {item['filename']}...", flush=True)
            resp = requests.get(item["url"], headers=HEADERS, timeout=45)
            resp.raise_for_status()
            out.write_bytes(resp.content)
            print(f"  saved {item['filename']} ({out.stat().st_size} bytes)", flush=True)
        key = out.relative_to(ROOT).as_posix()
        rows[key] = {
            "assetId": f"vehicle_{out.stem}",
            "name": item["name"],
            "author": item["author"],
            "sourceUrl": item["sourceUrl"],
            "license": item["license"],
            "localPath": key,
            "fileSize": out.stat().st_size,
        }

    MANIFEST.write_text(
        json.dumps(sorted(rows.values(), key=lambda r: r["localPath"]), ensure_ascii=False, indent=2) + "\n",
        "utf8",
    )
    print("Vehicle assets ready and ASSET_MANIFEST.json updated.")


if __name__ == "__main__":
    main()
