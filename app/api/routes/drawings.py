from typing import Optional

from fastapi import APIRouter, Query

from services.drawings import (
    CreateDrawingRequest,
    ReplaceDrawingsRequest,
    UpdateDrawingRequest,
    clear_drawings,
    create_drawing,
    delete_drawing,
    load_drawings,
    replace_all_drawings,
    update_drawing,
)

router = APIRouter()


@router.get("/api/drawings/{symbol}")
def get_symbol_drawings(
    symbol: str,
    timeframe: Optional[str] = Query(None, pattern="^(D|W|M)$"),
):
    return load_drawings(symbol, timeframe=timeframe)


@router.post("/api/drawings/{symbol}")
def create_symbol_drawing(symbol: str, req: CreateDrawingRequest):
    return create_drawing(symbol, req)


@router.put("/api/drawings/{symbol}")
def replace_symbol_drawings(symbol: str, req: ReplaceDrawingsRequest):
    return replace_all_drawings(symbol, req)


@router.patch("/api/drawings/{symbol}/{drawing_id}")
def update_symbol_drawing(symbol: str, drawing_id: str, req: UpdateDrawingRequest):
    return update_drawing(symbol, drawing_id, req)


@router.delete("/api/drawings/{symbol}/{drawing_id}")
def delete_symbol_drawing(symbol: str, drawing_id: str):
    return delete_drawing(symbol, drawing_id)


@router.delete("/api/drawings/{symbol}")
def clear_symbol_drawings(
    symbol: str,
    timeframe: Optional[str] = Query(None, pattern="^(D|W|M)$"),
):
    return clear_drawings(symbol, timeframe=timeframe)
