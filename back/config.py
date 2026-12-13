"""config — environment + back/.env loading.

Precedence (safe api v2 convention, noy/seer pattern): real env vars win over
.env so deploy shells override single keys; runtime rows are read as
PRJ_<NAME> first, bare <NAME> second (serf writes safe rows verbatim, and
they carry the PRJ_ prefix); the listen port additionally honors HST_PORT
(snapdeploy injects plain PORT=5000 at runtime, which wins either way).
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


def _prj(name):
    """PRJ_-prefixed env row first (safe v2 runtime rows), bare name second."""
    return os.environ.get("PRJ_" + name) or os.environ.get(name)


CONFIG = {key: _prj(key) or default for key, default in _DEFAULTS.items()}
CONFIG["LANG_ENGINE_TIMEOUT"] = int(CONFIG["LANG_ENGINE_TIMEOUT"])
CONFIG["PORT"] = int(os.environ.get("HST_PORT") or CONFIG["PORT"])
CONFIG["BACKEND_ORIGIN"] = f"http://127.0.0.1:{CONFIG['PORT']}"
