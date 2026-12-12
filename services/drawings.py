from datetime import datetime, timezone
import json
import math
from pathlib import Path
import re
import threading
from typing import Any, Literal, Optional
import uuid
from contextlib import contextmanager

from fastapi import HTTPException
from pydantic import BaseModel, Field, field_validator

from services.market_data import DATA_DIR, atomic_write_text, normalize_symbol

DRAWINGS_DIR = DATA_DIR / "drawings"
DRAWINGS_DIR.mkdir(parents=True, exist_ok=True)

MAX_DRAWINGS_PER_SYMBOL = 500
VALID_TOOL_TYPES = {
    "hline", "trendline", "ray", "segment",
    "rect", "fib", "channel", "brush", "text",
    "pricerange", "measure"
}
VALID_TIMEFRAMES = {"D", "W", "M"}

# _SYMBOL_LOCKS: dict[str, threading.Lock] = {}
# _SYMBOL_LOCKS_GUARD = threading.Lock()


_SYMBOL_LOCKS: dict[str, tuple[threading.Lock, int]] = {}
_SYMBOL_LOCKS_GUARD = threading.Lock()

@contextmanager
def _symbol_lock(symbol: str):
    with _SYMBOL_LOCKS_GUARD:
        entry = _SYMBOL_LOCKS.get(symbol)

        if entry is None:
            lock = threading.Lock()
            _SYMBOL_LOCKS[symbol] = (lock, 1)
        else:
            lock, users = entry
            _SYMBOL_LOCKS[symbol] = (lock, users + 1)

    try:
        with lock:
            yield
    finally:
        with _SYMBOL_LOCKS_GUARD:
            current_lock, users = _SYMBOL_LOCKS[symbol]

            if current_lock is lock:
                if users == 1:
                    del _SYMBOL_LOCKS[symbol]
                else:
                    _SYMBOL_LOCKS[symbol] = (lock, users - 1)


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _validate_drawing_id(drawing_id: str) -> str:
    clean = (drawing_id or "").strip()
    if not clean or not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", clean):
        raise HTTPException(status_code=400, detail="Invalid drawing ID")
    return clean


class DrawingPoint(BaseModel):
    time: Optional[str] = None
    price: float

    @field_validator("price")
    @classmethod
    def _check_finite_price(cls, v: float) -> float:
        val = float(v)
        if not math.isfinite(val):
            raise ValueError("Point price must be a finite number")
        return round(val, 4)

    @field_validator("time")
    @classmethod
    def _check_time_format(cls, v: Optional[str]) -> Optional[str]:
        if v is None or v == "":
            return None
        clean = str(v).strip()
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", clean):
            raise ValueError("Point time must be YYYY-MM-DD")
        return clean


class DrawingStyle(BaseModel):
    color: str = "#2962FF"
    opacity: int = Field(default=100, ge=5, le=100)
    lineWidth: int = Field(default=2, ge=1, le=6)
    lineStyle: int = Field(default=0, ge=0, le=4)  # 0=Solid, 1=Dotted, 2=Dashed
    fillOpacity: int = Field(default=15, ge=0, le=100)
    extendLeft: bool = False
    extendRight: bool = False
    fillColor: str = "#2962FF"
    textColor: str = "#2962FF"
    textOpacity: int = Field(default=100, ge=0, le=100)
    fontSize: int = Field(default=11, ge=6, le=72)

    @field_validator("color", "fillColor", "textColor")
    @classmethod
    def _check_hex_color(cls, v: str) -> str:
        clean = (v or "").strip()
        if not re.fullmatch(r"#[0-9A-Fa-f]{6}", clean):
            raise ValueError("Color must be a 6-digit hex code like #2962FF")
        return clean.upper()


class DrawingItem(BaseModel):
    id: str
    type: Literal[
        "hline", "trendline", "ray", "segment",
        "rect", "fib", "channel", "brush", "text",
        "pricerange", "measure"
    ]
    timeframe: Optional[Literal["D", "W", "M"]] = None
    points: list[DrawingPoint] = Field(min_length=1, max_length=2000)
    style: DrawingStyle = Field(default_factory=DrawingStyle)
    text: str = Field(default="", max_length=120)
    locked: bool = False
    visible: bool = True
    created_at: str = Field(default_factory=_utc_now_iso)
    updated_at: str = Field(default_factory=_utc_now_iso)


class CreateDrawingRequest(BaseModel):
    id: Optional[str] = None
    type: Literal[
        "hline", "trendline", "ray", "segment",
        "rect", "fib", "channel", "brush", "text",
        "pricerange", "measure"
    ]
    timeframe: Optional[Literal["D", "W", "M"]] = None
    points: list[DrawingPoint] = Field(min_length=1, max_length=2000)
    style: DrawingStyle = Field(default_factory=DrawingStyle)
    text: str = Field(default="", max_length=120)
    locked: bool = False
    visible: bool = True


class UpdateDrawingRequest(BaseModel):
    timeframe: Optional[Literal["D", "W", "M"]] = None
    points: list[DrawingPoint] | None = Field(
        default=None,
        min_length=1,
        max_length=2000
    )
    style: Optional[DrawingStyle] = None
    text: Optional[str] = Field(default=None, max_length=120)
    locked: Optional[bool] = None
    visible: Optional[bool] = None


class ReplaceDrawingsRequest(BaseModel):
    drawings: list[CreateDrawingRequest] = Field(default_factory=list)


def _validate_points_for_type(tool_type: str, points: list[DrawingPoint]) -> None:
    if tool_type == "measure":
        if len(points) != 2:
            raise HTTPException(
                status_code=400,
                detail="measure requires exactly 2 points"
            )
        for pt in points:
            if not pt.time:
                raise HTTPException(
                    status_code=400,
                    detail="measure points require YYYY-MM-DD time values"
                )
        return
    if tool_type == "text":
        if len(points) != 1:
            raise HTTPException(
                status_code=400,
                detail="text requires exactly 1 point"
            )
        if not points[0].time:
            raise HTTPException(
                status_code=400,
                detail="text point requires YYYY-MM-DD time value"
            )
        return
    if tool_type == "brush":
        if len(points) < 2:
            raise HTTPException(
                status_code=400,
                detail="brush requires at least 2 points"
            )

        for pt in points:
            if not pt.time:
                raise HTTPException(
                    status_code=400,
                    detail="brush points require YYYY-MM-DD time values"
                )
        return
    if tool_type == "channel":
        if len(points) != 3:
            raise HTTPException(
                status_code=400,
                detail="channel requires exactly 3 points"
            )
        for pt in points:
            if not pt.time:
                raise HTTPException(
                    status_code=400,
                    detail="channel points require YYYY-MM-DD time values"
                )
        return
    if tool_type == "hline":
        if len(points) < 1:
            raise HTTPException(status_code=400, detail="hline requires at least 1 point")
        return

    if len(points) < 2:
        raise HTTPException(
            status_code=400, detail=f"{tool_type} requires at least 2 points"
        )
    for pt in points[:2]:
        if not pt.time:
            raise HTTPException(
                status_code=400,
                detail=f"{tool_type} points require YYYY-MM-DD time values",
            )


def _drawing_file_path(clean_symbol: str) -> Path:
    return DRAWINGS_DIR / f"{clean_symbol}.json"


def _read_symbol_payload_unlocked(clean_symbol: str) -> dict[str, Any]:
    path = _drawing_file_path(clean_symbol)
    if not path.exists():
        return {"symbol": clean_symbol, "drawings": []}
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
        items = raw.get("drawings") if isinstance(raw, dict) else []
        if not isinstance(items, list):
            items = []
        return {"symbol": clean_symbol, "drawings": items[:MAX_DRAWINGS_PER_SYMBOL]}
    except Exception:
        return {"symbol": clean_symbol, "drawings": []}


def _write_symbol_payload_unlocked(clean_symbol: str, payload: dict[str, Any]) -> None:
    payload["symbol"] = clean_symbol
    payload["drawings"] = payload.get("drawings", [])[:MAX_DRAWINGS_PER_SYMBOL]
    atomic_write_text(_drawing_file_path(clean_symbol), json.dumps(payload, indent=2))


def load_drawings(symbol: str, timeframe: Optional[str] = None) -> dict[str, Any]:
    clean_symbol = normalize_symbol(symbol)
    if timeframe is not None and timeframe not in VALID_TIMEFRAMES:
        raise HTTPException(status_code=400, detail="Invalid timeframe. Use D, W, or M.")

    with _symbol_lock(clean_symbol):
        payload = _read_symbol_payload_unlocked(clean_symbol)

    if timeframe is None:
        return payload

    filtered = [
        d for d in payload["drawings"]
        if d.get("timeframe") in (None, "", timeframe)
    ]
    return {"symbol": clean_symbol, "drawings": filtered}


def create_drawing(symbol: str, req: CreateDrawingRequest) -> dict[str, Any]:
    clean_symbol = normalize_symbol(symbol)
    _validate_points_for_type(req.type, req.points)

    new_id = (
        _validate_drawing_id(req.id)
        if req.id
        else f"drw_{uuid.uuid4().hex[:12]}"
    )
    now_iso = _utc_now_iso()

    item = DrawingItem(
        id=new_id,
        type=req.type,
        timeframe=req.timeframe,
        points=req.points,
        style=req.style,
        text=req.text.strip(),
        locked=req.locked,
        visible=req.visible,
        created_at=now_iso,
        updated_at=now_iso,
    ).model_dump()

    lock = _get_symbol_lock(clean_symbol)
    with lock:
        payload = _read_symbol_payload_unlocked(clean_symbol)
        if len(payload["drawings"]) >= MAX_DRAWINGS_PER_SYMBOL:
            raise HTTPException(
                status_code=400,
                detail=f"Maximum of {MAX_DRAWINGS_PER_SYMBOL} drawings per symbol exceeded",
            )
        if any(d.get("id") == new_id for d in payload["drawings"]):
            raise HTTPException(status_code=409, detail="Drawing ID already exists")

        payload["drawings"].append(item)
        _write_symbol_payload_unlocked(clean_symbol, payload)

    return {"drawing": item, "drawings": payload["drawings"]}


def update_drawing(
    symbol: str, drawing_id: str, req: UpdateDrawingRequest
) -> dict[str, Any]:
    clean_symbol = normalize_symbol(symbol)
    clean_id = _validate_drawing_id(drawing_id)

    lock = _get_symbol_lock(clean_symbol)
    with lock:
        payload = _read_symbol_payload_unlocked(clean_symbol)
        target_idx = next(
            (i for i, d in enumerate(payload["drawings"]) if d.get("id") == clean_id),
            None,
        )
        if target_idx is None:
            raise HTTPException(status_code=404, detail="Drawing not found")

        existing = dict(payload["drawings"][target_idx])
        patch = req.model_dump(exclude_unset=True)

        if "points" in patch and patch["points"] is not None:
            _validate_points_for_type(existing["type"], req.points)
            existing["points"] = [p.model_dump() for p in req.points]
        if "style" in patch and patch["style"] is not None:
            existing["style"] = req.style.model_dump()
        if "timeframe" in patch:
            existing["timeframe"] = req.timeframe
        if "text" in patch and req.text is not None:
            existing["text"] = req.text.strip()
        if "locked" in patch and req.locked is not None:
            existing["locked"] = bool(req.locked)
        if "visible" in patch and req.visible is not None:
            existing["visible"] = bool(req.visible)

        existing["updated_at"] = _utc_now_iso()
        validated = DrawingItem(**existing).model_dump()
        payload["drawings"][target_idx] = validated
        _write_symbol_payload_unlocked(clean_symbol, payload)

    return {"drawing": validated, "drawings": payload["drawings"]}


def replace_all_drawings(symbol: str, req: ReplaceDrawingsRequest) -> dict[str, Any]:
    clean_symbol = normalize_symbol(symbol)
    if len(req.drawings) > MAX_DRAWINGS_PER_SYMBOL:
        raise HTTPException(
            status_code=400,
            detail=f"Maximum of {MAX_DRAWINGS_PER_SYMBOL} drawings per symbol exceeded",
        )

    now_iso = _utc_now_iso()
    seen_ids: set[str] = set()
    normalized_items: list[dict[str, Any]] = []

    for entry in req.drawings:
        _validate_points_for_type(entry.type, entry.points)
        drw_id = (
            _validate_drawing_id(entry.id)
            if entry.id
            else f"drw_{uuid.uuid4().hex[:12]}"
        )
        if drw_id in seen_ids:
            drw_id = f"drw_{uuid.uuid4().hex[:12]}"
        seen_ids.add(drw_id)

        normalized_items.append(
            DrawingItem(
                id=drw_id,
                type=entry.type,
                timeframe=entry.timeframe,
                points=entry.points,
                style=entry.style,
                text=entry.text.strip(),
                locked=entry.locked,
                visible=entry.visible,
                created_at=now_iso,
                updated_at=now_iso,
            ).model_dump()
        )

    payload = {"symbol": clean_symbol, "drawings": normalized_items}
    lock = _get_symbol_lock(clean_symbol)
    with lock:
        _write_symbol_payload_unlocked(clean_symbol, payload)

    return payload


def delete_drawing(symbol: str, drawing_id: str) -> dict[str, Any]:
    clean_symbol = normalize_symbol(symbol)
    clean_id = _validate_drawing_id(drawing_id)

    lock = _get_symbol_lock(clean_symbol)
    with lock:
        payload = _read_symbol_payload_unlocked(clean_symbol)
        before_len = len(payload["drawings"])
        payload["drawings"] = [
            d for d in payload["drawings"] if d.get("id") != clean_id
        ]
        if len(payload["drawings"]) == before_len:
            raise HTTPException(status_code=404, detail="Drawing not found")
        _write_symbol_payload_unlocked(clean_symbol, payload)

    return payload


def clear_drawings(symbol: str, timeframe: Optional[str] = None) -> dict[str, Any]:
    clean_symbol = normalize_symbol(symbol)
    if timeframe is not None and timeframe not in VALID_TIMEFRAMES:
        raise HTTPException(status_code=400, detail="Invalid timeframe. Use D, W, or M.")

    lock = _get_symbol_lock(clean_symbol)
    with lock:
        payload = _read_symbol_payload_unlocked(clean_symbol)
        if timeframe is None:
            payload["drawings"] = []
        else:
            payload["drawings"] = [
                d for d in payload["drawings"]
                if d.get("timeframe") not in (None, "", timeframe)
            ]
        _write_symbol_payload_unlocked(clean_symbol, payload)

    return payload