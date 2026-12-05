import pandas as pd

INDICATOR_META = {
    "name": "Pocket Pivot",
    "default_enabled": False,
    "overlay": True,
    "default_style": {
        "color": "#00E676",
        "opacity": 100,
        "lineWidth": 2,
        "lineStyle": 0,
    },
    "params": {
        "lookback": {
            "type": "int",
            "default": 10,
            "min": 1,
            "max": 200,
            "label": "Lookback Days",
        },
        "day_basis": {
            "type": "select",
            "label": "Up/Down Day Basis",
            "default": "candle",
            "options": [
                {"value": "candle", "label": "Close > Open / Close < Open"},
                {"value": "prev_close", "label": "Close > Prev Close / Close < Prev Close"},
            ],
        },
    },
}


def calculate(df: pd.DataFrame, lookback: int = 10, day_basis: str = "candle"):
    window = max(1, int(lookback))
    close = pd.to_numeric(df["Close"], errors="coerce")
    open_px = pd.to_numeric(df["Open"], errors="coerce")
    volume = pd.to_numeric(df["Volume"], errors="coerce").fillna(0.0)

    basis = str(day_basis or "candle").strip().lower()
    if basis == "prev_close":
        prev_close = close.shift(1)
        is_up_day = close > prev_close
        is_down_day = close < prev_close
    else:
        is_up_day = close > open_px
        is_down_day = close < open_px

    # Highest volume among down days strictly preceding the current bar
    prior_down_vol = volume.shift(1).where(is_down_day.shift(1).fillna(False))
    max_prior_down_vol = prior_down_vol.rolling(window=window, min_periods=1).max()

    pocket_pivot_mask = (
        is_up_day
        & max_prior_down_vol.notna()
        & (volume > max_prior_down_vol)
    )

    markers = [
        {
            "time": idx.strftime("%Y-%m-%d"),
            "position": "belowBar",
            "shape": "arrowUp",
            "color": "#00E676",
            "text": "PP",
        }
        for idx, triggered in pocket_pivot_mask.items()
        if bool(triggered)
    ]

    return [
        {
            "id": "pocket_pivot",
            "type": "Markers",
            "name": f"Pocket Pivot ({window})",
            "overlay": True,
            "data": [],
            "markers": markers,
        }
    ]
