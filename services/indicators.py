import importlib.util
import inspect
import logging
from pathlib import Path
from typing import Any, Dict, Optional
from fastapi import HTTPException
import pandas as pd

from services.market_data import BASE_DIR, get_index_daily_data, resample_ohlcv


logger = logging.getLogger(__name__)

IND_DIR = BASE_DIR / "indicators"
IND_DIR.mkdir(exist_ok=True)

_INDICATOR_CACHE: dict[str, Any] = {"signature": None, "registry": {}}


def load_indicators() -> dict[str, dict[str, Any]]:
    py_files = sorted(
        p for p in IND_DIR.glob("*.py") if not p.name.startswith("_")
    )
    signature = tuple((p.name, p.stat().st_mtime_ns) for p in py_files)

    if _INDICATOR_CACHE["signature"] == signature:
        return _INDICATOR_CACHE["registry"]

    registry: dict[str, dict[str, Any]] = {}

    for py_file in py_files:
        try:
            spec = importlib.util.spec_from_file_location(py_file.stem, py_file)
            if spec is None or spec.loader is None:
                logger.error("Unable to load indicator module: %s", py_file.name)
                continue

            mod = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(mod)

            if hasattr(mod, "INDICATOR_META") and hasattr(mod, "calculate"):
                registry[py_file.stem] = {
                    "id": py_file.stem,
                    "meta": mod.INDICATOR_META,
                    "func": mod.calculate,
                }
            else:
                logger.warning(
                    "Skipping indicator %s: missing INDICATOR_META or calculate",
                    py_file.name,
                )

        except Exception:
            logger.exception("Failed to load indicator: %s", py_file.name)

    _INDICATOR_CACHE["signature"] = signature
    _INDICATOR_CACHE["registry"] = registry
    return registry


def invoke_indicator(
    func,
    meta: Dict[str, Any],
    df: pd.DataFrame,
    timeframe: str,
    params: Dict[str, Any],
    closed_sessions: bool = True,
):
    call_kwargs = dict(params or {})
    sig = inspect.signature(func)

    if meta.get("requires_benchmark"):
        bench_name = (
            call_kwargs.get("benchmark")
            or meta.get("params", {}).get("benchmark", {}).get("default", "Nifty 500")
        )
        try:
            bench_daily = get_index_daily_data(
                bench_name, closed_sessions=closed_sessions
            )
            bench_resampled = resample_ohlcv(bench_daily, timeframe)
        except HTTPException:
            bench_resampled = pd.DataFrame()

        if "benchmark_df" in sig.parameters:
            call_kwargs["benchmark_df"] = bench_resampled

    return func(df.copy(), **call_kwargs)



def compute_active_indicators(
    df: pd.DataFrame,
    timeframe: str,
    active_indicators: Optional[Dict[str, Dict[str, Any]]],
    closed_sessions: bool = True,
) -> list[dict[str, Any]]:
    if not active_indicators:
        return []

    reg = load_indicators()
    outputs: list[dict[str, Any]] = []

    for ind_id, params in active_indicators.items():
        if ind_id not in reg:
            continue

        entry = reg[ind_id]

        try:
            result = invoke_indicator(
                entry["func"],
                entry["meta"],
                df,
                timeframe,
                params,
                closed_sessions=closed_sessions,
            )

            if not isinstance(result, list):
                logger.error(
                    "Indicator %s returned an invalid result type: %s",
                    ind_id,
                    type(result).__name__,
                )
                continue

            outputs.extend(result)

        except Exception:
            logger.exception(
                "Failed to calculate indicator: %s",
                ind_id,
            )

    return outputs
