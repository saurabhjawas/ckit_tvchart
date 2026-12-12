import json
import logging
from typing import Any

from services.market_data import BASE_DIR

CONFIG_FILE = BASE_DIR / "config.json"
logger = logging.getLogger(__name__)


def load_app_config() -> dict[str, Any]:
    if not CONFIG_FILE.exists():
        logger.warning("Configuration file not found: %s", CONFIG_FILE)
        return {}

    try:
        data = json.loads(CONFIG_FILE.read_text(encoding="utf-8"))
        if not isinstance(data, dict):
            logger.error("Invalid configuration: root must be a JSON object")
            return {}
        return data
    except (json.JSONDecodeError, OSError) as exc:
        logger.exception("Failed to load configuration: %s", exc)
        return {}
    except Exception:
        return {}
