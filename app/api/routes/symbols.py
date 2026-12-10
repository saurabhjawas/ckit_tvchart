from fastapi import APIRouter, Query

from services.market_data import load_nse_symbols

router = APIRouter()


@router.get("/api/symbols")
def search_symbols(q: str = Query("", min_length=0)):
    symbols = load_nse_symbols()
    if not q:
        return symbols[:30]
    q_up = q.upper()
    matches = [s for s in symbols if q_up in s["symbol"] or q_up in s["name"].upper()]
    return matches[:30]
