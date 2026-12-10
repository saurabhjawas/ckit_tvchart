import json
from typing import Any

from services.market_data import BASE_DIR

CONFIG_FILE = BASE_DIR / "config.json"


def load_app_config() -> dict[str, Any]:
    if not CONFIG_FILE.exists():
        return {}
    try:
        data = json.loads(CONFIG_FILE.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}
