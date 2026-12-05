import numpy as np
import pandas as pd

INDICATOR_META = {
    "name": "Darvas Box",
    "default_enabled": True,
    "overlay": True,
    "default_style": {
        "color": "#26a69a",
        "opacity": 100,
        "lineWidth": 2,
        "lineStyle": 0,  # 0 = Solid, 2 = Dashed, 1 = Dotted
    },
    "series_defaults": {
        "top": {
            "label": "Top Box (TBbox)",
            "color": "#26a69a",
            "opacity": 40,
            "lineWidth": 3,
            "lineStyle": 0,
        },
        "bottom": {
            "label": "Bottom Box (BBbox)",
            "color": "#ef5350",
            "opacity": 40,
            "lineWidth": 3,
            "lineStyle": 0,
        },
    },
    "params": {
        "length": {
            "type": "int",
            "default": 5,
            "min": 3,
            "max": 200,
        },
    },
}


def _valuewhen(condition: pd.Series, source: pd.Series) -> pd.Series:
    """Equivalent to Pine Script ta.valuewhen(condition, source, 0)."""
    matched = source.where(condition.fillna(False))
    return matched.ffill()


def _barssince(condition: pd.Series) -> pd.Series:
    """Equivalent to Pine Script ta.barssince(condition) (0 on trigger bar)."""
    cond = condition.fillna(False).to_numpy(dtype=bool)
    out = np.full(len(cond), np.nan, dtype=float)
    last_true_idx = None
    for i, flag in enumerate(cond):
        if flag:
            last_true_idx = i
            out[i] = 0.0
        elif last_true_idx is not None:
            out[i] = float(i - last_true_idx)
    return pd.Series(out, index=condition.index)


def calculate(df: pd.DataFrame, length: int = 5):
    boxp = max(3, int(length))
    high = pd.to_numeric(df["High"], errors="coerce")
    low = pd.to_numeric(df["Low"], errors="coerce")

    ll = low.rolling(window=boxp, min_periods=boxp).min()
    k1 = high.rolling(window=boxp, min_periods=boxp).max()
    k2 = high.rolling(window=boxp - 1, min_periods=boxp - 1).max()
    k3 = high.rolling(window=boxp - 2, min_periods=boxp - 2).max()

    k1_prev = k1.shift(1)
    nh_cond = (high > k1_prev) & k1_prev.notna()
    nh = _valuewhen(nh_cond, high)
    bars_since_nh = _barssince(nh_cond)

    box1 = k3 < k2
    trigger = (bars_since_nh == (boxp - 2)) & box1.fillna(False)

    top_box = _valuewhen(trigger, nh)
    bottom_box = _valuewhen(trigger, ll)

    top_data = [
        {"time": idx.strftime("%Y-%m-%d"), "value": round(float(val), 2)}
        for idx, val in top_box.dropna().items()
    ]
    bottom_data = [
        {"time": idx.strftime("%Y-%m-%d"), "value": round(float(val), 2)}
        for idx, val in bottom_box.dropna().items()
    ]

    return [
        {
            "id": "darvas_box",
            "subId": "top",
            "type": "Line",
            "name": f"TBbox ({boxp})",
            "overlay": True,
            "data": top_data,
        },
        {
            "id": "darvas_box",
            "subId": "bottom",
            "type": "Line",
            "name": f"BBbox ({boxp})",
            "overlay": True,
            "data": bottom_data,
        },
    ]
