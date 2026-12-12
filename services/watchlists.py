import json
from pathlib import Path
import threading
from typing import Any

from fastapi import HTTPException
from pydantic import BaseModel

from services.market_data import DATA_DIR, atomic_write_text, normalize_symbol, valid_nse_symbol_set

WATCHLISTS_FILE = DATA_DIR / "watchlists.json"
MAX_WATCHLISTS = 10
VALID_FLAGS = {"", "A", "B", "C", "D", "E"}
CSV_HEADER_TOKENS = {"SYMBOL", "TICKER", "STOCK", "TRADINGSYMBOL", "NSE_SYMBOL"}
MAX_CSV_ROWS = 10_000

_IO_LOCK = threading.Lock()


class CreateWatchlistRequest(BaseModel):
    name: str


class RenameWatchlistRequest(BaseModel):
    name: str


class UpsertWatchlistStockRequest(BaseModel):
    symbol: str
    flag: str = ""


def _default_watchlists_payload() -> dict[str, Any]:
    return {
        "active_id": "wl_1",
        "watchlists": [
            {
                "id": "wl_1",
                "name": "Watchlist 1",
                "stocks": [
                    {"symbol": "RELIANCE", "flag": "A"},
                    {"symbol": "TCS", "flag": "B"},
                ],
            }
        ],
    }


def _save_watchlists_unlocked(payload: dict[str, Any]) -> None:
    payload["watchlists"] = payload["watchlists"][:MAX_WATCHLISTS]
    atomic_write_text(WATCHLISTS_FILE, json.dumps(payload, indent=2))


def _load_watchlists_unlocked() -> dict[str, Any]:
    if not WATCHLISTS_FILE.exists():
        payload = _default_watchlists_payload()
        _save_watchlists_unlocked(payload)
        return payload
    try:
        data = json.loads(WATCHLISTS_FILE.read_text(encoding="utf-8"))
        wls = data.get("watchlists") or []
        if not wls:
            payload = _default_watchlists_payload()
            _save_watchlists_unlocked(payload)
            return payload
        wls = wls[:MAX_WATCHLISTS]
        active_id = data.get("active_id")
        if not any(w["id"] == active_id for w in wls):
            active_id = wls[0]["id"]
        return {"active_id": active_id, "watchlists": wls}
    except Exception:
        payload = _default_watchlists_payload()
        _save_watchlists_unlocked(payload)
        return payload


def load_watchlists() -> dict[str, Any]:
    with _IO_LOCK:
        return _load_watchlists_unlocked()


def _save_watchlists(payload: dict[str, Any]) -> None:
    with _IO_LOCK:
        _save_watchlists_unlocked(payload)


def _find_watchlist(data: dict[str, Any], wl_id: str) -> dict[str, Any]:
    for wl in data["watchlists"]:
        if wl["id"] == wl_id:
            return wl
    raise HTTPException(status_code=404, detail="Watchlist not found")


def _validate_flag(flag: str) -> str:
    clean_flag = (flag or "").upper().strip()
    if clean_flag not in VALID_FLAGS:
        raise HTTPException(
            status_code=400, detail="Invalid flag. Use '', A, B, C, D, or E."
        )
    return clean_flag


def create_watchlist(name: str) -> dict[str, Any]:
    with _IO_LOCK:
        data = _load_watchlists_unlocked()
        if len(data["watchlists"]) >= MAX_WATCHLISTS:
            raise HTTPException(
                status_code=400, detail=f"Maximum of {MAX_WATCHLISTS} watchlists allowed"
            )
        existing_nums = []
        for w in data["watchlists"]:
            if w["id"].startswith("wl_") and w["id"][3:].isdigit():
                existing_nums.append(int(w["id"][3:]))
        next_num = 1
        while next_num in existing_nums:
            next_num += 1

        new_id = f"wl_{next_num}"
        clean_name = name.strip() or f"Watchlist {next_num}"
        data["watchlists"].append({"id": new_id, "name": clean_name, "stocks": []})
        data["active_id"] = new_id
        _save_watchlists_unlocked(data)
        return data


def rename_watchlist(wl_id: str, name: str) -> dict[str, Any]:
    with _IO_LOCK:
        data = _load_watchlists_unlocked()
        wl = _find_watchlist(data, wl_id)
        clean_name = name.strip()
        if clean_name:
            wl["name"] = clean_name
        data["active_id"] = wl_id
        _save_watchlists_unlocked(data)
        return data


def select_watchlist(wl_id: str) -> dict[str, Any]:
    with _IO_LOCK:
        data = _load_watchlists_unlocked()
        _find_watchlist(data, wl_id)
        data["active_id"] = wl_id
        _save_watchlists_unlocked(data)
        return data


def upsert_watchlist_stock(wl_id: str, symbol: str, flag: str = "") -> dict[str, Any]:
    sym = normalize_symbol(symbol)
    clean_flag = _validate_flag(flag)

    with _IO_LOCK:
        data = _load_watchlists_unlocked()
        wl = _find_watchlist(data, wl_id)

        for item in wl["stocks"]:
            if item["symbol"].upper() == sym:
                item["symbol"] = sym
                item["flag"] = clean_flag
                data["active_id"] = wl_id
                _save_watchlists_unlocked(data)
                return data

        wl["stocks"].append({"symbol": sym, "flag": clean_flag})
        data["active_id"] = wl_id
        _save_watchlists_unlocked(data)
        return data


def import_watchlist_csv_bytes(wl_id: str, raw_bytes: bytes, flag: str = "") -> dict[str, Any]:
    clean_flag = _validate_flag(flag)
    valid_symbols = valid_nse_symbol_set()

    text = raw_bytes.decode("utf-8-sig", errors="ignore")
    candidate_tickers: list[str] = []

    for idx, line in enumerate(text.splitlines()):
        if idx >= MAX_CSV_ROWS:
            raise HTTPException(
                status_code=413,
                detail=f"CSV exceeds the maximum allowed limit of {MAX_CSV_ROWS} rows",
            )

        cell = line.split(",")[0].strip().strip('"').strip("'").upper()

        if cell.endswith(".NS"):
            cell = cell[:-3].strip()

        if not cell:
            continue

        if idx == 0 and cell in CSV_HEADER_TOKENS:
            continue

        candidate_tickers.append(cell)

    with _IO_LOCK:
        data = _load_watchlists_unlocked()
        wl = _find_watchlist(data, wl_id)

        existing_by_sym = {item["symbol"].upper(): item for item in wl["stocks"]}
        added_count = 0
        ignored_count = 0
        seen_in_csv: set[str] = set()

        for sym in candidate_tickers:
            if sym in seen_in_csv:
                continue
            seen_in_csv.add(sym)

            if sym not in valid_symbols:
                ignored_count += 1
                continue

            if sym in existing_by_sym:
                if clean_flag:
                    existing_by_sym[sym]["flag"] = clean_flag
            else:
                new_entry = {"symbol": sym, "flag": clean_flag}
                wl["stocks"].append(new_entry)
                existing_by_sym[sym] = new_entry
                added_count += 1

        data["active_id"] = wl_id
        _save_watchlists_unlocked(data)

        return {
            "watchlists": data,
            "added": added_count,
            "ignored": ignored_count,
        }


def remove_watchlist_stock(wl_id: str, symbol: str) -> dict[str, Any]:
    sym = normalize_symbol(symbol)
    with _IO_LOCK:
        data = _load_watchlists_unlocked()
        wl = _find_watchlist(data, wl_id)
        wl["stocks"] = [s for s in wl["stocks"] if normalize_symbol(s["symbol"]) != sym]
        data["active_id"] = wl_id
        _save_watchlists_unlocked(data)
        return data
