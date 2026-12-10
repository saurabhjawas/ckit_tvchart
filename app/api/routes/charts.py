import math
from typing import Any, Optional

from fastapi import APIRouter, Query

from services.indicators import compute_active_indicators
from services.market_data import (
    get_daily_data,
    normalize_symbol,
    resample_ohlcv,
)

router = APIRouter()


def _finite_float(value: Any, default: float = 0.0) -> float:
    try:
        number = float(value)
        return number if math.isfinite(number) else default
    except (TypeError, ValueError):
        return default


@router.post("/api/chart/{symbol}")
def get_chart_data(
    symbol: str,
    timeframe: str = Query("D", pattern="^(D|W|M)$"),
    closed_sessions: bool = Query(True),
    active_indicators: Optional[dict[str, dict[str, Any]]] = None,
):
    clean_symbol = normalize_symbol(symbol)
    daily_df = get_daily_data(clean_symbol, closed_sessions=closed_sessions)
    df = resample_ohlcv(daily_df, timeframe)

    candles = []
    volumes = []
    valid_rows = []

    for idx, row in df.iterrows():
        open_value = _finite_float(row["Open"], float("nan"))
        high_value = _finite_float(row["High"], float("nan"))
        low_value = _finite_float(row["Low"], float("nan"))
        close_value = _finite_float(row["Close"], float("nan"))

        if not all(map(math.isfinite, (open_value, high_value, low_value, close_value))):
            continue

        volume_value = _finite_float(row.get("Volume", 0.0), 0.0)
        date_string = idx.strftime("%Y-%m-%d")

        candles.append({
            "time": date_string,
            "open": round(open_value, 2),
            "high": round(high_value, 2),
            "low": round(low_value, 2),
            "close": round(close_value, 2),
        })
        volumes.append({
            "time": date_string,
            "value": volume_value,
            "color": "rgba(38, 166, 154, 0.4)"
            if close_value >= open_value
            else "rgba(239, 83, 80, 0.4)",
        })
        valid_rows.append(row)

    clean_df = df.loc[[row.name for row in valid_rows]] if valid_rows else df.iloc[0:0]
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
