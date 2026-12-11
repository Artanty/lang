"""config — environment + back/.env loading (spec/01-architecture.md).

os.environ wins over .env so deploy shells can override single keys.
"""

import os
from pathlib import Path

_DEFAULTS = {
    "PORT": "8787",
    "DB_HOST": "185.114.247.197",
    "DB_PORT": "3306",
    "DB_DATABASE": "cs99850_lang",
    "DB_USERNAME": "cs99850_lang",
    "DB_PASSWORD": "",
    "LIBRETRANSLATE_URL": "http://127.0.0.1:5000",
    "LIBRETRANSLATE_API_KEY": "",
    "LANG_DEFAULT_TARGET": "ru",
    "LANG_ENGINE_TIMEOUT": "30",
}


def _load_dotenv(path: Path):
    if not path.exists():
        return
    for line in path.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        os.environ.setdefault(key.strip(), value.strip())


_load_dotenv(Path(__file__).resolve().parent / ".env")

CONFIG = {key: os.environ.get(key, default) for key, default in _DEFAULTS.items()}
CONFIG["LANG_ENGINE_TIMEOUT"] = int(CONFIG["LANG_ENGINE_TIMEOUT"])
CONFIG["PORT"] = int(CONFIG["PORT"])
CONFIG["BACKEND_ORIGIN"] = f"http://127.0.0.1:{CONFIG['PORT']}"
