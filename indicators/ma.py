import numpy as np
import pandas as pd

DEFAULT_SLOTS = [
    {"id": "ma1", "label": "MA 1", "enabled": True, "ma_type": "ema", "length": 10, "color": "#EE4B2B"},
    {"id": "ma2", "label": "MA 2", "enabled": False, "ma_type": "sma", "length": 50, "color": "#FF9800"},
    {"id": "ma3", "label": "MA 3", "enabled": False, "ma_type": "sma", "length": 100, "color": "#26A69A"},
    {"id": "ma4", "label": "MA 4", "enabled": False, "ma_type": "sma", "length": 200, "color": "#E91E63"},
    {"id": "ma5", "label": "MA 5", "enabled": False, "ma_type": "ema", "length": 14, "color": "#AB47BC"},
]

MA_TYPE_OPTIONS = [
    {"value": "sma", "label": "Simple (SMA)"},
    {"value": "ema", "label": "Exponential (EMA)"},
    {"value": "wma", "label": "Weighted (WMA)"},
]


def _build_params():
    params = {}
    for slot in DEFAULT_SLOTS:
        sid = slot["id"]
        label = slot["label"]
        params[f"{sid}_enabled"] = {
            "type": "bool",
            "label": f"{label} Enabled",
            "default": slot["enabled"],
        }
        params[f"{sid}_type"] = {
            "type": "select",
            "label": f"{label} Type",
            "default": slot["ma_type"],
            "options": MA_TYPE_OPTIONS,
        }
        params[f"{sid}_length"] = {
            "type": "int",
            "label": f"{label} Length",
            "default": slot["length"],
            "min": 1,
            "max": 500,
        }
    return params


def _build_series_defaults():
    defaults = {}
    for slot in DEFAULT_SLOTS:
        defaults[slot["id"]] = {
            "label": slot["label"],
            "color": slot["color"],
            "opacity": 100,
            "lineWidth": 1,
            "lineStyle": 0,  # 0 = Solid, 2 = Dashed, 1 = Dotted
        }
    return defaults


INDICATOR_META = {
    "name": "Moving Averages (Up to 5)",
    "default_enabled": True,
    "overlay": True,
    "default_style": {
        "color": "#2962FF",
        "opacity": 100,
        "lineWidth": 2,
        "lineStyle": 0,
    },
    "series_defaults": _build_series_defaults(),
    "params": _build_params(),
}


def _wma(series: pd.Series, length: int) -> pd.Series:
    n = max(1, int(length))
    s = pd.to_numeric(series, errors="coerce").astype(float)
    if len(s) < n:
        return pd.Series(np.nan, index=s.index, dtype=float)

    # Vectorized linearly weighted moving average:
    # sum_{k=1..n} k * x_{t-n+k} / (n*(n+1)/2)
    # Using rolling sum identity:
    # S_t = sum_{j=0..n-1} x_{t-j}
    # W_t = W_{t-1} + n * x_t - S_{t-1}  (where S_{t-1} is sum of prior n bars)
    weights = np.arange(1, n + 1, dtype=float)
    denom = weights.sum()

    valid = s.dropna()
    if len(valid) < n:
        return pd.Series(np.nan, index=s.index, dtype=float)

    # Compute on contiguous non-null float array via sliding_window_view for exact parity & speed
    arr = s.to_numpy(dtype=float)
    out = np.full(len(arr), np.nan, dtype=float)
    windows = np.lib.stride_tricks.sliding_window_view(arr, window_shape=n)
    # windows has shape (len(arr) - n + 1, n); valid only if no NaNs in window
    not_nan_mask = ~np.isnan(windows).any(axis=1)
    if np.any(not_nan_mask):
        weighted_vals = windows[not_nan_mask] @ weights / denom
        out[n - 1 :][not_nan_mask] = weighted_vals

    return pd.Series(out, index=s.index, dtype=float)


def _compute_single_ma(close: pd.Series, ma_type: str, length: int):
    n = max(1, int(length))
    kind = str(ma_type).lower().strip()

    if kind == "sma":
        series = close.rolling(window=n).mean()
        prefix = "SMA"
    elif kind == "wma":
        series = _wma(close, n)
        prefix = "WMA"
    else:
        series = close.ewm(span=n, adjust=False).mean()
        prefix = "EMA"

    return prefix, n, series


def calculate(df: pd.DataFrame, **kwargs):
    close = df["Close"]
    outputs = []

    for slot in DEFAULT_SLOTS:
        sid = slot["id"]
        label = slot["label"]

        enabled = bool(kwargs.get(f"{sid}_enabled", slot["enabled"]))
        if not enabled:
            continue

        ma_type = kwargs.get(f"{sid}_type", slot["ma_type"])
        length = kwargs.get(f"{sid}_length", slot["length"])

        prefix, n, ma_series = _compute_single_ma(close, ma_type, length)
        series_data = [
            {"time": idx.strftime("%Y-%m-%d"), "value": round(float(val), 2)}
            for idx, val in ma_series.dropna().items()
        ]

        outputs.append(
            {
                "id": "ma",
                "subId": sid,
                "type": "Line",
                "name": f"{label}: {prefix} ({n})",
                "overlay": True,
                "data": series_data,
            }
        )

    return outputs
