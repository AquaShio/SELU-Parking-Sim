import json
from pathlib import Path
import urllib.request
from fastapi import APIRouter, HTTPException, Response
from typing import List, Dict, Any
from app.schemas.map import MapOut, MapStallsUpdate
from app.services.map_loader import MAPS_DIR, _map_cache, _map_mtime, load_map, list_maps, load_permits, load_difficulty

router = APIRouter(prefix="/maps", tags=["Maps"])

# Directory paths for raw rendering tiles, collision mask tiles, and tree canopy tiles
RAW_TILES_DIR = Path(__file__).resolve().parent.parent.parent / "data" / "raw_tiles"
COLLISION_TILES_DIR = Path(__file__).resolve().parent.parent.parent / "data" / "collision_tiles"
TREE_TILES_DIR = Path(__file__).resolve().parent.parent.parent / "data" / "tree_tiles"

RAW_TILES_DIR.mkdir(parents=True, exist_ok=True)
COLLISION_TILES_DIR.mkdir(parents=True, exist_ok=True)
TREE_TILES_DIR.mkdir(parents=True, exist_ok=True)


@router.get("", response_model=List[Dict[str, Any]])
def get_map_list():
    return list_maps()


@router.get("/config/permits")
def get_permits_config():
    return load_permits()


@router.get("/config/difficulty")
def get_difficulty_config():
    return load_difficulty()


# 1. Collision tile mask endpoint (RESTORED LEGACY ROUTE)
@router.get("/collision_tile/{tile_name}")
def get_collision_tile(tile_name: str):
    if not tile_name.endswith(".webp"):
        tile_name = f"{tile_name}.webp"

    cache_file = COLLISION_TILES_DIR / tile_name

    if not cache_file.exists():
        raise HTTPException(
            status_code=404,
            detail=f"Collision tile missing at: {cache_file.resolve()}"
        )

    data = cache_file.read_bytes()
    return Response(
        content=data,
        media_type="image/webp",
        headers={
            "Cache-Control": "no-cache, no-store, must-revalidate",
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "GET, OPTIONS",
        },
    )


# 1b. Overhead tree canopy tile endpoint (cherry-picked from Walter's tree-tiles branch)
@router.get("/tree_tile/{tile_name}")
def get_tree_tile(tile_name: str):
    if not tile_name.endswith(".webp"):
        tile_name = f"{tile_name}.webp"

    cache_file = TREE_TILES_DIR / tile_name

    if not cache_file.exists():
        raise HTTPException(
            status_code=404,
            detail=f"Tree tile missing at: {cache_file.resolve()}"
        )

    data = cache_file.read_bytes()
    return Response(
        content=data,
        media_type="image/webp",
        headers={
            "Cache-Control": "no-cache, no-store, must-revalidate",
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "GET, OPTIONS",
        },
    )


# 2. Visual rendering map tiles endpoint
@router.get("/tiles/{z}/{x}/{y_xyz}")
def get_concept3d_tile(z: int, x: int, y_xyz: int):
    if z < 14 or z > 21:
        raise HTTPException(status_code=400, detail="Invalid zoom level")

    # Serve visual map tiles directly from raw_tiles
    cache_file = RAW_TILES_DIR / f"{z}_{x}_{y_xyz}.webp"
    if cache_file.exists():
        data = cache_file.read_bytes()
        return Response(
            content=data,
            media_type="image/webp",
            headers={
                "Cache-Control": "public, max-age=604800",
                "Access-Control-Allow-Origin": "*",
                "Access-Control-Allow-Methods": "GET, OPTIONS",
            },
        )

    y_tms = (2**z - 1) - y_xyz
    url = f"https://assets.concept3d.com/assets/2329/2329_Map_2_6a7e2bd2bd4ad/{z}/{x}/{y_tms}"
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=8) as resp:
            data = resp.read()
            cache_file.write_bytes(data)
            return Response(
                content=data,
                media_type="image/webp",
                headers={
                    "Cache-Control": "public, max-age=604800",
                    "Access-Control-Allow-Origin": "*",
                    "Access-Control-Allow-Methods": "GET, OPTIONS",
                },
            )
    except Exception as exc:
        raise HTTPException(status_code=404, detail="Tile not found") from exc


@router.put("/{map_id}/stalls")
def update_map_stalls(map_id: str, payload: MapStallsUpdate):
    file_path = MAPS_DIR / f"{map_id}.json"
    if not file_path.exists():
        raise HTTPException(status_code=404, detail=f"Map '{map_id}' not found")

    with open(file_path, "r", encoding="utf-8") as f:
        raw_data = json.load(f)

    stalls_by_lot = {lot.id: [s.model_dump(exclude_none=True) for s in lot.stalls] for lot in payload.lots}
    updated_lots = 0
    total_stalls = 0
    for lot in raw_data.get("lots", []):
        lid = lot.get("id")
        if lid in stalls_by_lot:
            lot["stalls"] = stalls_by_lot[lid]
            updated_lots += 1
            total_stalls += len(stalls_by_lot[lid])

    with open(file_path, "w", encoding="utf-8") as f:
        json.dump(raw_data, f, indent=2)

    _map_cache.pop(map_id, None)
    _map_mtime.pop(map_id, None)
    return {"status": "saved", "map_id": map_id, "lots_updated": updated_lots, "total_stalls": total_stalls}


# 3. Dynamic map details route (MUST be defined last)
@router.get("/{map_id}", response_model=MapOut)
def get_map_details(map_id: str, response: Response):
    map_data = load_map(map_id)
    if not map_data:
        raise HTTPException(status_code=404, detail=f"Map '{map_id}' not found")
    response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
    return map_data