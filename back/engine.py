"""engine — LibreTranslate HTTP client (spec/05-engine.md)."""

import logging

import requests

from config import CONFIG

log = logging.getLogger("lang")


class EngineError(Exception):
    """Maps to the API's 502 engine_error (spec/03-api.md)."""

    def __init__(self, message: str):
        super().__init__(message)
        self.message = message


def _url(path: str) -> str:
    return CONFIG["LIBRETRANSLATE_URL"].rstrip("/") + path


def _payload(extra=None):
    body = dict(extra or {})
    if CONFIG["LIBRETRANSLATE_API_KEY"]:
        body["api_key"] = CONFIG["LIBRETRANSLATE_API_KEY"]
    return body


def languages():
    """[{code, name, targets}] straight from the engine."""
    try:
        res = requests.get(
            _url("/languages"), timeout=CONFIG["LANG_ENGINE_TIMEOUT"]
        )
        res.raise_for_status()
        data = res.json()
    except requests.RequestException as e:
        raise EngineError(f"engine unreachable: {e}") from e
    if not isinstance(data, list):
        raise EngineError("invalid engine payload for /languages")
    return data


def translate(q: str, source: str, target: str, alternatives: int = 3):
    """One engine call; returns {translated_text, detected_lang, alternatives}.

    `source` may be 'auto' — the engine reports detection in the response.
    `alternatives` asks the engine for alternative translations (local
    engine: free, no quota). Raises EngineError on any failure mode from
    spec/05-engine.md.
    """
    body = _payload(
        {"q": q, "source": source, "target": target, "format": "text",
         "alternatives": alternatives}
    )
    try:
        res = requests.post(
            _url("/translate"), json=body, timeout=CONFIG["LANG_ENGINE_TIMEOUT"]
        )
    except requests.RequestException as e:
        raise EngineError(f"engine unreachable: {e}") from e
    if res.status_code != 200:
        raise EngineError(
            f"engine status {res.status_code}: {res.text[:200]}"
        )
    try:
        data = res.json()
        translated = data["translatedText"]
    except (ValueError, KeyError, TypeError) as e:
        raise EngineError("invalid engine payload for /translate") from e
    if not isinstance(translated, str):
        raise EngineError("invalid engine payload for /translate")
    detected = None
    detected_block = data.get("detectedLanguage")
    if isinstance(detected_block, dict) and detected_block.get("language"):
        detected = str(detected_block["language"])
    alts = data.get("alternatives")
    if not isinstance(alts, list):
        alts = []
    return {
        "translated_text": translated,
        "detected_lang": detected,
        "alternatives": [str(a) for a in alts if isinstance(a, str)][:5],
    }


def detect(q: str):
    """Best-guess language code for `q` (engine POST /detect).

    Used when the request has from=auto so the cache key can be computed
    BEFORE the (expensive) translate call.
    """
    body = _payload({"q": q})
    try:
        res = requests.post(
            _url("/detect"), json=body, timeout=CONFIG["LANG_ENGINE_TIMEOUT"]
        )
    except requests.RequestException as e:
        raise EngineError(f"engine unreachable: {e}") from e
    if res.status_code != 200:
        raise EngineError(f"engine status {res.status_code}: {res.text[:200]}")
    try:
        data = res.json()
        code = data[0]["language"]
    except (ValueError, KeyError, IndexError, TypeError) as e:
        raise EngineError("invalid engine payload for /detect") from e
    return str(code)


def healthy() -> bool:
    try:
        requests.get(_url("/languages"), timeout=5)
        return True
    except requests.RequestException:
        return False
