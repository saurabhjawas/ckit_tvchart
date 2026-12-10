from fastapi import APIRouter

from services.indicators import load_indicators

router = APIRouter()


@router.get("/api/indicators")
def list_indicators():
    registry = load_indicators()
    return {key: value["meta"] for key, value in registry.items()}
