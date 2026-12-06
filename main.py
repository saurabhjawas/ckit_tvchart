import json
import math
from typing import Any, Dict, Optional

from fastapi import FastAPI, File, Form, Query, UploadFile
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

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
from services.indicators import compute_active_indicators, load_indicators
from services.market_data import (
    BASE_DIR,
    get_daily_data,
    load_nse_symbols,
    normalize_symbol,
    resample_ohlcv,
)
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

CONFIG_FILE = BASE_DIR / "config.json"

app = FastAPI()
app.mount("/static", StaticFiles(directory=BASE_DIR / "static"), name="static")


def load_app_config() -> Dict[str, Any]:
    if not CONFIG_FILE.exists():
        return {}
    try:
        data = json.loads(CONFIG_FILE.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def _finite_float(val: Any, default: float = 0.0) -> float:
    try:
        num = float(val)
        return num if math.isfinite(num) else default
    except (TypeError, ValueError):
        return default


@app.get("/api/config")
def get_config():
    return load_app_config()


# --- Watchlist API Endpoints ---
@app.get("/api/watchlists")
def get_watchlists():
    return load_watchlists()


@app.post("/api/watchlists")
def create_or_select_watchlist(req: CreateWatchlistRequest):
    return create_watchlist(req.name)


@app.patch("/api/watchlists/{wl_id}")
def update_watchlist(wl_id: str, req: RenameWatchlistRequest):
    return rename_watchlist(wl_id, req.name)


@app.post("/api/watchlists/{wl_id}/select")
def select_watchlist_endpoint(wl_id: str):
    return select_watchlist(wl_id)


@app.post("/api/watchlists/{wl_id}/stocks")
def upsert_watchlist_stock_endpoint(wl_id: str, req: UpsertWatchlistStockRequest):
    return upsert_watchlist_stock(wl_id, req.symbol, req.flag)


@app.post("/api/watchlists/{wl_id}/import-csv")
async def import_watchlist_csv(
    wl_id: str,
    file: UploadFile = File(...),
    flag: str = Form(""),
):
    raw_bytes = await file.read()
    return import_watchlist_csv_bytes(wl_id, raw_bytes, flag)


@app.delete("/api/watchlists/{wl_id}/stocks/{symbol}")
def remove_watchlist_stock_endpoint(wl_id: str, symbol: str):
    return remove_watchlist_stock(wl_id, symbol)


# --- Drawing Persistence Endpoints ---
@app.get("/api/drawings/{symbol}")
def get_symbol_drawings(
    symbol: str,
    timeframe: Optional[str] = Query(None, pattern="^(D|W|M)$"),
):
    return load_drawings(symbol, timeframe=timeframe)


@app.post("/api/drawings/{symbol}")
def create_symbol_drawing(symbol: str, req: CreateDrawingRequest):
    return create_drawing(symbol, req)


@app.put("/api/drawings/{symbol}")
def replace_symbol_drawings(symbol: str, req: ReplaceDrawingsRequest):
    return replace_all_drawings(symbol, req)


@app.patch("/api/drawings/{symbol}/{drawing_id}")
def update_symbol_drawing(symbol: str, drawing_id: str, req: UpdateDrawingRequest):
    return update_drawing(symbol, drawing_id, req)


@app.delete("/api/drawings/{symbol}/{drawing_id}")
def delete_symbol_drawing(symbol: str, drawing_id: str):
    return delete_drawing(symbol, drawing_id)


@app.delete("/api/drawings/{symbol}")
def clear_symbol_drawings(
    symbol: str,
    timeframe: Optional[str] = Query(None, pattern="^(D|W|M)$"),
):
    return clear_drawings(symbol, timeframe=timeframe)


# --- Market & Indicator Endpoints ---
@app.get("/api/symbols")
def search_symbols(q: str = Query("", min_length=0)):
    symbols = load_nse_symbols()
    if not q:
        return symbols[:30]
    q_up = q.upper()
    matches = [
        s for s in symbols if q_up in s["symbol"] or q_up in s["name"].upper()
    ]
    return matches[:30]


@app.get("/api/indicators")
def list_indicators():
    reg = load_indicators()
    return {k: v["meta"] for k, v in reg.items()}


@app.post("/api/chart/{symbol}")
def get_chart_data(
    symbol: str,
    timeframe: str = Query("D", pattern="^(D|W|M)$"),
    closed_sessions: bool = Query(True),
    active_indicators: Optional[Dict[str, Dict[str, Any]]] = None,
):
    clean_symbol = normalize_symbol(symbol)
    daily_df = get_daily_data(clean_symbol, closed_sessions=closed_sessions)
    df = resample_ohlcv(daily_df, timeframe)

    candles = []
    volumes = []
    valid_rows = []

    for idx, row in df.iterrows():
        o_val = _finite_float(row["Open"], float("nan"))
        h_val = _finite_float(row["High"], float("nan"))
        l_val = _finite_float(row["Low"], float("nan"))
        c_val = _finite_float(row["Close"], float("nan"))
        if not (
            math.isfinite(o_val)
            and math.isfinite(h_val)
            and math.isfinite(l_val)
            and math.isfinite(c_val)
        ):
            continue

        vol_val = _finite_float(row.get("Volume", 0.0), 0.0)
        date_str = idx.strftime("%Y-%m-%d")

        candles.append(
            {
                "time": date_str,
                "open": round(o_val, 2),
                "high": round(h_val, 2),
                "low": round(l_val, 2),
                "close": round(c_val, 2),
            }
        )
        volumes.append(
            {
                "time": date_str,
                "value": vol_val,
                "color": "rgba(38, 166, 154, 0.4)"
                if c_val >= o_val
                else "rgba(239, 83, 80, 0.4)",
            }
        )
        valid_rows.append(row)

    clean_df = df.loc[[r.name for r in valid_rows]] if valid_rows else df.iloc[0:0]
    indicator_outputs = compute_active_indicators(
        clean_df,
        timeframe,
        active_indicators,
        closed_sessions=closed_sessions,
    )

    return {
        "symbol": clean_symbol,
        "timeframe": timeframe,
        "candles": candles,
        "volumes": volumes,
        "indicators": indicator_outputs,
    }


@app.get("/")
def serve_ui():
    return FileResponse(BASE_DIR / "static" / "index.html")