from fastapi import APIRouter, File, Form, UploadFile
from fastapi import HTTPException

from services.watchlists import (
    CreateWatchlistRequest,
    RenameWatchlistRequest,
    UpsertWatchlistStockRequest,
    create_watchlist,
    import_watchlist_csv_bytes,
    load_watchlists,
    remove_watchlist_stock,
    rename_watchlist,
    select_watchlist,
    upsert_watchlist_stock,
)

router = APIRouter()


@router.get("/api/watchlists")
def get_watchlists():
    return load_watchlists()


@router.post("/api/watchlists")
def create_or_select_watchlist(req: CreateWatchlistRequest):
    return create_watchlist(req.name)


@router.patch("/api/watchlists/{wl_id}")
def update_watchlist(wl_id: str, req: RenameWatchlistRequest):
    return rename_watchlist(wl_id, req.name)


@router.post("/api/watchlists/{wl_id}/select")
def select_watchlist_endpoint(wl_id: str):
    return select_watchlist(wl_id)


@router.post("/api/watchlists/{wl_id}/stocks")
def upsert_watchlist_stock_endpoint(wl_id: str, req: UpsertWatchlistStockRequest):
    return upsert_watchlist_stock(wl_id, req.symbol, req.flag)


@router.post("/api/watchlists/{wl_id}/import-csv")
async def import_watchlist_csv(
    wl_id: str,
    file: UploadFile = File(...),
    flag: str = Form(""),
):
    MAX_CSV_UPLOAD_BYTES = 5 * 1024 * 1024

    content = bytearray()

    while True:
        chunk = await file.read(64 * 1024)
        if not chunk:
            break

        content.extend(chunk)

        if len(content) > MAX_CSV_UPLOAD_BYTES:
            raise HTTPException(
                status_code=413,
                detail="CSV upload exceeds the maximum allowed size of 5 MB",
            )

    return import_watchlist_csv_bytes(wl_id, bytes(content), flag)


@router.delete("/api/watchlists/{wl_id}/stocks/{symbol}")
def remove_watchlist_stock_endpoint(wl_id: str, symbol: str):
    return remove_watchlist_stock(wl_id, symbol)
