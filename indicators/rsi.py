import numpy as np
import pandas as pd

INDICATOR_META = {
    "name": "Relative Strength Index (RSI)",
    "default_enabled": True,
    "overlay": False,
    "default_style": {
        "color": "#9C27B0",
        "opacity": 100,
        "lineWidth": 2,
        "lineStyle": 0,  # 0 = Solid, 2 = Dashed, 1 = Dotted
    },
    "params": {
        "length": {"type": "int", "default": 14, "min": 2, "max": 100},
        "level_30": {"type": "bool", "default": True, "label": "Horizontal Line 30"},
        "level_40": {"type": "bool", "default": True, "label": "Horizontal Line 40"},
        "level_50": {"type": "bool", "default": True, "label": "Horizontal Line 50"},
        "level_60": {"type": "bool", "default": True, "label": "Horizontal Line 60"},
        "level_70": {"type": "bool", "default": True, "label": "Horizontal Line 70"},
    },
}


def calculate(
    df: pd.DataFrame,
    length: int = 14,
    level_30: bool = True,
    level_40: bool = True,
    level_50: bool = True,
    level_60: bool = True,
    level_70: bool = True,
):
    n = max(2, int(length))
    close = pd.to_numeric(df["Close"], errors="coerce")
    delta = close.diff()
    gain = delta.clip(lower=0).ewm(alpha=1 / n, adjust=False).mean()
    loss = (-delta.clip(upper=0)).ewm(alpha=1 / n, adjust=False).mean()

    rsi = pd.Series(np.nan, index=close.index, dtype=float)
    valid_mask = gain.notna() & loss.notna()

    zero_loss_mask = valid_mask & np.isclose(loss, 0.0, atol=1e-12)
    zero_gain_mask = valid_mask & (~zero_loss_mask) & np.isclose(gain, 0.0, atol=1e-12)
    normal_mask = valid_mask & (~zero_loss_mask) & (~zero_gain_mask)

    rsi.loc[zero_loss_mask] = 100.0
    rsi.loc[zero_gain_mask] = 0.0
    if normal_mask.any():
        rs = gain.loc[normal_mask] / loss.loc[normal_mask]
        rsi.loc[normal_mask] = 100.0 - (100.0 / (1.0 + rs))

    series_data = [
        {"time": idx.strftime("%Y-%m-%d"), "value": round(float(val), 2)}
        for idx, val in rsi.dropna().items()
    ]

    level_specs = [
        (30, bool(level_30), "#26a69a", "30"),
        (40, bool(level_40), "#787b86", "40"),
        (50, bool(level_50), "#9598a1", "50"),
        (60, bool(level_60), "#787b86", "60"),
        (70, bool(level_70), "#ef5350", "70"),
    ]
    levels = [
        {
            "price": price,
            "enabled": True,
            "color": color,
            "lineWidth": 1,
            "lineStyle": 2,
            "axisLabelVisible": True,
            "title": title,
        }
        for price, enabled, color, title in level_specs
        if enabled
    ]

    return [
        {
            "id": "rsi",
            "type": "Line",
            "name": f"RSI ({n})",
            "overlay": False,
            "data": series_data,
            "levels": levels,
        }
    ]
