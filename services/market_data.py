from app.core.config import load_app_config
from app.core.paths import BASE_DIR

from datetime import date, datetime, timedelta
import io
import json
import os
from pathlib import Path
import re
import tempfile
import threading
from typing import Optional
from zoneinfo import ZoneInfo

from dateutil.relativedelta import relativedelta
from fastapi import HTTPException
import numpy as np
import pandas as pd
import requests
import yfinance as yf

DATA_DIR = BASE_DIR / "data"
DATA_DIR.mkdir(exist_ok=True)

SYMBOLS_CACHE = DATA_DIR / "nse_symbols.json"
ADJ_VERSION = 3
DEFAULT_HISTORY_MONTHS = 180
IST_TZ = ZoneInfo("Asia/Kolkata")

_FETCH_LOCKS: dict[str, threading.Lock] = {}
_FETCH_LOCKS_GUARD = threading.Lock()
_MAX_FETCH_LOCKS = 256

# Known Yahoo Finance symbols for NSE benchmark indices
INDEX_TICKER_MAP = {
    "Nifty 50": ["^NSEI"],
    "Nifty 100": ["^CNX100"],
    "Nifty 200": ["^CNX200"],
    "Nifty 500": ["^CNX500", "^CRSLDX"],
    "Nifty Midcap 50": ["^NSEMDCP50"],
    "Nifty Midcap 100": ["NIFTY_MIDCAP_100.NS", "^NSEMDCP100"],
    "Nifty Midcap 150": ["NIFTYMIDCAP150.NS", "^NSMIDCP"],
    "Nifty Smallcap 50": ["NIFTYSMLCAP50.NS"],
    "Nifty Smallcap 100": ["^CNXSC", "NIFTYSMLCAP100.NS"],
    "Nifty Smallcap 250": ["NIFTYSMLCAP250.NS"],
    "Nifty Smallcap 500": ["NIFTYSMALLCAP500.NS"],
    "Nifty Auto": ["^CNXAUTO"],
    "Nifty Bank": ["^NSEBANK"],
    "Nifty Cement": ["NIFTY_CEMENT.NS"],
    "Nifty Capital Goods": ["NIFTY_CAPITAL_GOODS.NS"],
    "Nifty Chemicals": ["NIFTY_CHEMICALS.NS"],
    "Nifty Commercial & Transport Services": ["NIFTY_COMM_TRANS.NS"],
    "Nifty Construction": ["NIFTY_CONSTRUCTION.NS"],
    "Nifty Consumer Durables": ["NIFTY_CONSM_DURBL.NS"],
    "Nifty Consumer Services": ["NIFTY_CONSM_SRVC.NS"],
    "Nifty Financial Services": ["^CNXFIN", "NIFTY_FIN_SERVICE.NS"],
    "Nifty Financial Services 25/50": ["NIFTY_FIN_SERV25_50.NS"],
    "Nifty Financial Services Ex-Bank": ["NIFTY_FIN_EX_BANK.NS"],
    "Nifty FMCG": ["^CNXFMCG"],
    "Nifty Healthcare": ["NIFTY_HEALTHCARE.NS"],
    "Nifty Hospitals": ["NIFTY_HOSPITALS.NS"],
    "Nifty Housing Finance": ["NIFTY_HOUSING_FIN.NS"],
    "Nifty Insurance": ["NIFTY_INSURANCE.NS"],
    "Nifty IT": ["^CNXIT"],
    "Nifty Media": ["^CNXMEDIA"],
    "Nifty Metal": ["^CNXMETAL"],
    "Nifty NBFC": ["NIFTY_NBFC.NS"],
    "Nifty Oil & Gas": ["^CNXOIL_AND_GAS.NS", "NIFTY_OIL_AND_GAS.NS"],
    "Nifty Pharma": ["^CNXPHARMA"],
    "Nifty Power": ["^CNXENERGY"],
    "Nifty Private Bank": ["NIFTY_PVT_BANK.NS"],
    "Nifty PSU Bank": ["^CNXPSUBANK"],
    "Nifty Realty": ["^CNXREALTY"],
    "Nifty REITs & Realty": ["NIFTY_REITS_REALTY.NS"],
    "Nifty Retail": ["NIFTY_RETAIL.NS"],
    "Nifty Telecommunications": ["NIFTY_TELECOM.NS"],
    "Nifty500 Healthcare": ["NIFTY500_HEALTHCARE.NS"],
    "Nifty MidSmall Financial Services": ["NIFTY_MIDSML_FIN.NS"],
    "Nifty MidSmall Healthcare": ["NIFTY_MIDSML_HLTH.NS"],
    "Nifty MidSmall IT & Telecom": ["NIFTY_MIDSML_IT_TEL.NS"],
    "Nifty AI Catalysts": ["NIFTY_AI_CATALYSTS.NS"],
    "Nifty Capital Markets": ["NIFTY_CAP_MARKETS.NS"],
    "Nifty Commodities": ["^CNXCOMMODITIES"],
    "Nifty Conglomerate 50": ["NIFTY_CONGLOM_50.NS"],
    "Nifty Core Housing": ["NIFTY_CORE_HOUSING.NS"],
    "Nifty CPSE": ["^CNXCPSE"],
    "Nifty EV & New Age Automotive": ["NIFTY_EV_NEW_AGE.NS"],
    "Nifty Energy": ["^CNXENERGY"],
    "Nifty Housing": ["NIFTY_HOUSING.NS"],
    "Nifty India Consumption": ["^CNXCONSUMPTION"],
    "Nifty India Defence": ["NIFTY_INDIA_DEFENCE.NS"],
    "Nifty India Defence Equal Weight": ["NIFTY_DEFENCE_EW.NS"],
    "Nifty India Digital": ["NIFTY_INDIA_DIGITAL.NS"],
    "Nifty India Infrastructure & Logistics": ["NIFTY_INFRA_LOG.NS"],
    "Nifty India Internet": ["NIFTY_INDIA_INTERNET.NS"],
    "Nifty India Manufacturing": ["^CNXMFG", "NIFTY_INDIA_MFG.NS"],
    "Nifty India New Age Consumption": ["NIFTY_NEW_AGE_CONSM.NS"],
    "Nifty India Railways PSU": ["NIFTY_RAILWAYS_PSU.NS"],
    "Nifty India Tourism": ["NIFTY_INDIA_TOURISM.NS"],
    "Nifty Infrastructure": ["^CNXINFRA"],
    "Nifty IPO": ["NIFTY_IPO.NS"],
    "Nifty Midcap Liquid 15": ["NIFTY_MID_LIQ_15.NS"],
    "Nifty MidSmall India Consumption": ["NIFTY_MIDSML_CONSM.NS"],
    "Nifty MNC": ["^CNXMNC"],
    "Nifty Mobility": ["NIFTY_MOBILITY.NS"],
    "Nifty PSE": ["^CNXPSE"],
    "Nifty REITs & InvITs": ["NIFTY_REITS_INVITS.NS"],
    "Nifty REITs & InvITs 90:10": ["NIFTY_REITS_INVITS_90_10.NS"],
    "Nifty Rural": ["NIFTY_RURAL.NS"],
    "Nifty Non-Cyclical Consumer": ["NIFTY_NON_CYC_CONSM.NS"],
    "Nifty Services Sector": ["^CNXSERVICE"],
    "Nifty Shariah 25": ["NIFTY_SHARIAH_25.NS"],
    "Nifty Small Finance Banks & Microfinance Institutions": ["NIFTY_SFB_MFI.NS"],
    "Nifty Sugar & Ethanol": ["NIFTY_SUGAR_ETHANOL.NS"],
    "Nifty100 Liquid 15": ["NIFTY100_LIQ_15.NS"],
    "Nifty50 Shariah": ["^CNXSHARIAH"],
    "Nifty500 Shariah": ["NIFTY500_SHARIAH.NS"],
    "Nifty500 Multicap India Manufacturing 50:30:20": ["NIFTY500_MC_MFG.NS"],
    "Nifty500 Multicap Infrastructure 50:30:20": ["NIFTY500_MC_INFRA.NS"],
    "Nifty500 Ahimsa": ["NIFTY500_AHIMSA.NS"],
    "Nifty SME Emerge": ["NIFTY_SME_EMERGE.NS"],
    "Nifty Transportation & Logistics": ["NIFTY_TRANS_LOG.NS"],
    "Nifty Waves": ["NIFTY_WAVES.NS"],
    "Nifty100 ESG": ["NIFTY100_ESG.NS"],
    "Nifty100 Enhanced ESG": ["NIFTY100_ENH_ESG.NS"],
    "Nifty100 ESG Sector Leaders": ["NIFTY100_ESG_SL.NS"],
}


def _get_history_months() -> int:
    cfg = load_app_config()
    chart_cfg = cfg.get("chart", {})
    raw_months = (
        chart_cfg.get("history_months", DEFAULT_HISTORY_MONTHS)
        if isinstance(chart_cfg, dict)
        else DEFAULT_HISTORY_MONTHS
    )

    try:
        return max(1, int(raw_months))
    except (TypeError, ValueError):
        return DEFAULT_HISTORY_MONTHS


def _history_start_date(today_ist: date, months: int) -> date:
    """Return date `months` back from today_ist plus a 4-day lookback buffer."""
    return today_ist - relativedelta(months=max(1, int(months))) - timedelta(days=4)


def _sanitize_ohlcv_df(df: pd.DataFrame) -> pd.DataFrame:
    """Ensure finite numeric OHLCV values and drop rows with missing/invalid OHLC."""
    if df is None or df.empty:
        return pd.DataFrame(columns=["Open", "High", "Low", "Close", "Volume"])

    out = df.copy()
    for col in ["Open", "High", "Low", "Close", "Volume"]:
        if col in out.columns:
            out[col] = pd.to_numeric(out[col], errors="coerce").replace([np.inf, -np.inf], np.nan)

    price_cols = [c for c in ["Open", "High", "Low", "Close"] if c in out.columns]
    if price_cols:
        out = out.dropna(subset=price_cols)

    if "Volume" in out.columns:
        out["Volume"] = out["Volume"].fillna(0.0)

    return out


def atomic_write_text(target: Path, content: str, encoding: str = "utf-8") -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_path = tempfile.mkstemp(dir=str(target.parent), prefix=f".{target.name}.", suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding=encoding) as f:
            f.write(content)
            f.flush()
            os.fsync(f.fileno())
        Path(tmp_path).replace(target)
    except Exception:
        try:
            os.unlink(tmp_path)
        except OSError:
            pass
        raise


def atomic_write_parquet(df: pd.DataFrame, target: Path) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_path = tempfile.mkstemp(dir=str(target.parent), prefix=f".{target.name}.", suffix=".tmp")
    os.close(fd)
    try:
        df.to_parquet(tmp_path)
        Path(tmp_path).replace(target)
    except Exception:
        try:
            os.unlink(tmp_path)
        except OSError:
            pass
        raise


def normalize_symbol(symbol: str) -> str:
    clean = (symbol or "").upper().strip()
    if clean.endswith(".NS"):
        clean = clean[:-3].strip()
    if not clean or not re.fullmatch(r"[A-Z0-9&._-]+", clean):
        raise HTTPException(status_code=400, detail="Invalid NSE symbol")
    return clean


def _get_fetch_lock(key: str) -> threading.Lock:
    with _FETCH_LOCKS_GUARD:
        lock = _FETCH_LOCKS.get(key)

        if lock is None:
            if len(_FETCH_LOCKS) >= _MAX_FETCH_LOCKS:
                # Remove unused locks only; never remove an active lock.
                for existing_key, existing_lock in list(_FETCH_LOCKS.items()):
                    if not existing_lock.locked():
                        del _FETCH_LOCKS[existing_key]

                    if len(_FETCH_LOCKS) < _MAX_FETCH_LOCKS:
                        break

            # If all locks are active, allow temporary growth rather
            # than creating duplicate locks for an existing key.
            lock = threading.Lock()
            _FETCH_LOCKS[key] = lock

        return lock


def _slugify(name: str) -> str:
    return re.sub(r"[^A-Z0-9]+", "_", name.upper()).strip("_")


def _candidate_index_tickers(index_name: str) -> list[str]:
    clean = index_name.strip()
    candidates = list(INDEX_TICKER_MAP.get(clean, []))
    slug_ns = _slugify(clean) + ".NS"
    if slug_ns not in candidates:
        candidates.append(slug_ns)
    return candidates


def _is_today_session_ended_ist(now_ist: datetime) -> bool:
    """Return True if today's NSE cash session (Mon-Fri, ending at 15:30 IST) has ended."""
    if now_ist.weekday() >= 5:
        return False
    return (now_ist.hour, now_ist.minute) >= (15, 30)


def _effective_target_end_date(now_ist: datetime, closed_sessions: bool) -> tuple[date, bool]:
    """
    Determine the latest date allowed for Yahoo Finance data and whether today's
    session is eligible to be fetched/included.
    """
    today_ist = now_ist.date()
    session_ended_today = _is_today_session_ended_ist(now_ist)
    can_use_today = (not closed_sessions) or session_ended_today
    target_end_date = today_ist if can_use_today else (today_ist - timedelta(days=1))
    return target_end_date, can_use_today


def load_nse_symbols():
    cached_symbols = None

    if SYMBOLS_CACHE.exists():
        try:
            cached = json.loads(SYMBOLS_CACHE.read_text(encoding="utf-8"))
            if isinstance(cached, list) and cached:
                cached_symbols = cached

                age = datetime.now().timestamp() - SYMBOLS_CACHE.stat().st_mtime
                if age < 7 * 86400:
                    return cached
        except (OSError, json.JSONDecodeError):
            pass

    url = "https://archives.nseindia.com/content/equities/EQUITY_L.csv"
    headers = {"User-Agent": "Mozilla/5.0"}

    try:
        resp = requests.get(url, headers=headers, timeout=10)
        resp.raise_for_status()
        df = pd.read_csv(io.StringIO(resp.text))

        symbols = [
            {"symbol": str(row["SYMBOL"]).strip(),
             "name": str(row["NAME OF COMPANY"]).strip()}
            for _, row in df.iterrows()
            if pd.notna(row.get("SYMBOL"))
            and pd.notna(row.get("NAME OF COMPANY"))
        ]

        if symbols:
            atomic_write_text(SYMBOLS_CACHE, json.dumps(symbols))
            return symbols

    except Exception:
        pass

    if cached_symbols is not None:
        return cached_symbols

    return [
        {"symbol": "RELIANCE", "name": "Reliance Industries Limited"},
        {"symbol": "TCS", "name": "Tata Consultancy Services Limited"},
        {"symbol": "HDFCBANK", "name": "HDFC Bank Limited"},
        {"symbol": "INFY", "name": "Infosys Limited"},
        {"symbol": "ICICIBANK", "name": "ICICI Bank Limited"},
    ]


def valid_nse_symbol_set() -> set[str]:
    return {
        item["symbol"].upper().strip()
        for item in load_nse_symbols()
        if item.get("symbol")
    }


def _to_naive_date_index(idx: pd.Index) -> pd.DatetimeIndex:
    dt_idx = pd.to_datetime(idx)
    if getattr(dt_idx, "tz", None) is not None:
        dt_idx = dt_idx.tz_convert("Asia/Kolkata").tz_localize(None)
    return dt_idx.normalize()


def _fetch_ticker_splits_map(ticker: str) -> dict[pd.Timestamp, float]:
    """Fetch split / bonus / consolidation ratios from yf.Ticker(ticker).splits."""
    events: dict[pd.Timestamp, float] = {}
    try:
        splits = yf.Ticker(ticker).splits
        if splits is not None and not splits.empty:
            dt_idx = _to_naive_date_index(splits.index)
            vals = pd.to_numeric(splits.values, errors="coerce")
            for dt, ratio in zip(dt_idx, vals):
                if pd.notna(ratio) and float(ratio) > 0 and not np.isclose(float(ratio), 1.0):
                    events[dt] = float(ratio)
    except Exception:
        pass
    return events


def _normalize_yf_with_splits(
    raw_df: pd.DataFrame, extra_splits: Optional[dict[pd.Timestamp, float]] = None
) -> tuple[pd.DataFrame, dict[str, float]]:
    """
    Normalize OHLCV and apply split / bonus / consolidation adjustments consistently.
    - ratio > 1.0: forward split or bonus issue (e.g., 2.0 for 1:1 bonus / 2:1 split).
    - 0.0 < ratio < 1.0: share consolidation / reverse split (e.g., 0.1 for 10-into-1).
    """
    if raw_df is None or raw_df.empty:
        return pd.DataFrame(), {}

    df = raw_df.copy()
    if isinstance(df.columns, pd.MultiIndex):
        df.columns = df.columns.get_level_values(0)

    df.index = _to_naive_date_index(df.index)
    df = df[~df.index.duplicated(keep="last")].sort_index()

    combined_events: dict[pd.Timestamp, float] = {}
    if extra_splits:
        for dt, ratio in extra_splits.items():
            if float(ratio) > 0 and not np.isclose(float(ratio), 1.0):
                combined_events[_to_naive_date_index(pd.DatetimeIndex([dt]))[0]] = float(
                    ratio
                )

    if "Stock Splits" in df.columns:
        split_series = pd.to_numeric(df["Stock Splits"], errors="coerce").fillna(0.0)
        for dt, ratio in split_series.items():
            if float(ratio) > 0 and not np.isclose(float(ratio), 1.0):
                combined_events[dt] = float(ratio)

    splits_map = {
        dt.strftime("%Y-%m-%d"): float(ratio)
        for dt, ratio in sorted(combined_events.items(), key=lambda x: x[0])
    }

    ohlcv_cols = [c for c in ["Open", "High", "Low", "Close", "Volume"] if c in df.columns]
    out = _sanitize_ohlcv_df(df[ohlcv_cols])
    if out.empty:
        return pd.DataFrame(), splits_map

    price_cols = [c for c in ["Open", "High", "Low", "Close"] if c in out.columns]
    has_close = "Close" in out.columns
    has_vol = "Volume" in out.columns

    for split_dt, ratio in sorted(combined_events.items(), key=lambda x: x[0]):
        pre_mask = out.index < split_dt
        post_rows = out.loc[out.index >= split_dt]
        pre_rows = out.loc[pre_mask]

        if not pre_mask.any() or not has_close or pre_rows.empty or post_rows.empty:
            continue

        last_pre_close = float(pre_rows["Close"].iloc[-1])
        first_post_close = float(post_rows["Close"].iloc[0])

        if first_post_close <= 0:
            continue

        observed_ratio = last_pre_close / first_post_close

        should_adjust = False
        if ratio > 1.0:
            should_adjust = observed_ratio > (ratio * 0.75)
        elif 0.0 < ratio < 1.0:
            should_adjust = observed_ratio < (ratio * 1.35)

        if should_adjust:
            for col in price_cols:
                out.loc[pre_mask, col] = out.loc[pre_mask, col].astype(float) / ratio
            if has_vol:
                out.loc[pre_mask, "Volume"] = (
                    out.loc[pre_mask, "Volume"].astype(float) * ratio
                )

    return _sanitize_ohlcv_df(out), splits_map


def _fetch_yf_split_adjusted_daily(
    tickers: list[str], start_date, end_date
) -> tuple[pd.DataFrame, Optional[str], dict[str, float]]:
    if start_date > end_date:
        return pd.DataFrame(), None, {}
    for tkr in tickers:
        df = yf.download(
            tkr,
            start=start_date.strftime("%Y-%m-%d"),
            end=(end_date + timedelta(days=1)).strftime("%Y-%m-%d"),
            interval="1d",
            auto_adjust=False,
            actions=True,
            progress=False,
        )
        if df is not None and not df.empty:
            ticker_splits = _fetch_ticker_splits_map(tkr)
            adj_df, splits_map = _normalize_yf_with_splits(df, ticker_splits)
            if not adj_df.empty:
                adj_df = adj_df[adj_df.index.date <= end_date]
                if not adj_df.empty:
                    return adj_df, tkr, splits_map
    return pd.DataFrame(), None, {}


def _write_cache_atomic(
    df: pd.DataFrame,
    cache_file: Path,
    meta_file: Path,
    ticker: Optional[str],
    splits: dict[str, float],
) -> None:
    atomic_write_parquet(df, cache_file)
    atomic_write_text(
        meta_file,
        json.dumps(
            {
                "adj_version": ADJ_VERSION,
                "ticker": ticker,
                "splits": splits,
            }
        ),
    )


def _get_15y_daily_cached(
    cache_file: Path,
    tickers: list[str],
    label: str,
    closed_sessions: bool = True,
) -> pd.DataFrame:
    lock = _get_fetch_lock(str(cache_file.resolve()))
    with lock:
        now_ist = datetime.now(IST_TZ)
        today_ist = now_ist.date()
        history_months = _get_history_months()
        history_start = _history_start_date(today_ist, history_months)
        target_end_date, can_use_today = _effective_target_end_date(
            now_ist, closed_sessions
        )
        meta_file = cache_file.with_suffix(".meta.json")

        saved_ticker = None
        saved_splits: dict[str, float] = {}
        saved_version = 0

        if meta_file.exists():
            try:
                meta = json.loads(meta_file.read_text(encoding="utf-8"))
                saved_ticker = meta.get("ticker")
                saved_splits = meta.get("splits", {})
                saved_version = int(meta.get("adj_version", 0))
            except Exception:
                saved_version = 0

        probe_tickers = (
            [saved_ticker] + [t for t in tickers if t != saved_ticker]
            if saved_ticker
            else tickers
        )

        if cache_file.exists() and saved_version == ADJ_VERSION:
            try:
                df = pd.read_parquet(cache_file)
                df.index = _to_naive_date_index(df.index)
                df = df[~df.index.duplicated(keep="last")].sort_index()
                df = _sanitize_ohlcv_df(df)
            except Exception:
                df = pd.DataFrame()

            if not df.empty:
                last_cached_date = df.index[-1].date()
                first_cached_date = df.index[0].date()

                needs_forward_update = (last_cached_date < target_end_date) or (
                    last_cached_date == today_ist and not can_use_today
                )
                needs_backfill = first_cached_date > (
                    history_start + timedelta(days=10)
                )

                if not needs_forward_update and not needs_backfill:
                    filtered = df[df.index.date >= history_start]
                    if not can_use_today:
                        filtered = filtered[filtered.index.date < today_ist]
                    return filtered

                df_trimmed = df.iloc[:-1] if len(df) > 0 else df
                fetch_start = history_start if needs_backfill else last_cached_date

                new_df, used_tkr, new_splits = _fetch_yf_split_adjusted_daily(
                    probe_tickers, fetch_start, target_end_date
                )
                if not new_df.empty:
                    merged_splits = dict(saved_splits)
                    merged_splits.update(new_splits)

                    if new_splits or merged_splits != saved_splits:
                        rebuilt_df, rebuilt_tkr, rebuilt_splits = _fetch_yf_split_adjusted_daily(
                            [used_tkr] + [t for t in probe_tickers if t != used_tkr]
                            if used_tkr
                            else probe_tickers,
                            history_start,
                            target_end_date,
                        )
                        if not rebuilt_df.empty:
                            rebuilt_df = rebuilt_df[
                                (rebuilt_df.index.date >= history_start)
                                & (rebuilt_df.index.date <= target_end_date)
                            ]
                            _write_cache_atomic(
                                rebuilt_df,
                                cache_file,
                                meta_file,
                                rebuilt_tkr or used_tkr or saved_ticker,
                                rebuilt_splits or merged_splits,
                            )
                            return rebuilt_df

                    combined = pd.concat([df_trimmed, new_df])
                    combined = combined[~combined.index.duplicated(keep="last")].sort_index()
                    combined = _sanitize_ohlcv_df(combined)
                    combined = combined[
                        (combined.index.date >= history_start)
                        & (combined.index.date <= target_end_date)
                    ]
                    _write_cache_atomic(
                        combined,
                        cache_file,
                        meta_file,
                        used_tkr or saved_ticker,
                        merged_splits,
                    )
                    return combined

                filtered = df[df.index.date >= history_start]
                if not can_use_today:
                    filtered = filtered[filtered.index.date < today_ist]
                return filtered

        df, used_tkr, splits_map = _fetch_yf_split_adjusted_daily(
            probe_tickers, history_start, target_end_date
        )
        if df.empty:
            raise HTTPException(
                status_code=404, detail=f"No Yahoo Finance data found for {label}"
            )

        df = df[
            (df.index.date >= history_start)
            & (df.index.date <= target_end_date)
        ]
        _write_cache_atomic(df, cache_file, meta_file, used_tkr, splits_map)
        return df


def get_daily_data(symbol: str, closed_sessions: bool = True) -> pd.DataFrame:
    clean_symbol = normalize_symbol(symbol)
    cache_file = DATA_DIR / f"{clean_symbol}.parquet"
    return _get_15y_daily_cached(
        cache_file,
        [f"{clean_symbol}.NS"],
        f"{clean_symbol}.NS",
        closed_sessions=closed_sessions,
    )


def get_index_daily_data(
    index_name: str, closed_sessions: bool = True
) -> pd.DataFrame:
    clean_name = (index_name or "Nifty 500").strip()
    cache_file = DATA_DIR / f"IDX_{_slugify(clean_name)}.parquet"
    return _get_15y_daily_cached(
        cache_file,
        _candidate_index_tickers(clean_name),
        clean_name,
        closed_sessions=closed_sessions,
    )


def resample_ohlcv(df: pd.DataFrame, timeframe: str) -> pd.DataFrame:
    if timeframe == "D":
        return _sanitize_ohlcv_df(df)
    rule = {"W": "W-FRI", "M": "ME"}.get(timeframe)
    if not rule:
        raise HTTPException(
            status_code=400, detail="Invalid timeframe. Use D, W, or M."
        )

    resampled = (
        df.resample(rule)
        .agg(
            {
                "Open": "first",
                "High": "max",
                "Low": "min",
                "Close": "last",
                "Volume": "sum",
            }
        )
        .dropna(subset=["Open", "Close"])
    )
    return _sanitize_ohlcv_df(resampled)