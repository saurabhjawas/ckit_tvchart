from fastapi import APIRouter

from app.core.config import load_app_config

router = APIRouter()


@router.get("/api/config")
def get_config():
    return load_app_config()
