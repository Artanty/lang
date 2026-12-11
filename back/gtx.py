"""gtx — Google unofficial translate_a/single client (spec/05-engine.md).

The `client=gtx` endpoint needs no API key and returns plain JSON. Google
rate-limits (429) plain python-requests by TLS fingerprint regardless of the
User-Agent, so calls go through curl_cffi with Chrome impersonation. The
endpoint is unofficial (no SLA). Raises the same EngineError as the
LibreTranslate client so app.py error mapping is unchanged.
"""

import logging

from curl_cffi import requests as creq

from config import CONFIG

log = logging.getLogger("lang")


class EngineError(Exception):
    """Maps to the API's 502 engine_error."""

    def __init__(self, message: str):
        super().__init__(message)
        self.message = message

log = logging.getLogger("lang")

GTX_URL = "https://translate.googleapis.com/translate_a/single"
# past this the query string gets unwieldy; switch to a form POST
BODY_Q_LIMIT = 1500


def _request(q: str, source: str, target: str) -> dict:
    # dt must repeat (t=translate, bd=dictionary/synonyms), so a tuple list
    params = [("client", "gtx"), ("sl", source), ("tl", target),
              ("dt", "t"), ("dt", "bd"), ("dj", "1"), ("q", q)]
    try:
        if len(q) <= BODY_Q_LIMIT:
            res = creq.get(GTX_URL, params=params, impersonate="chrome",
                           timeout=CONFIG["LANG_ENGINE_TIMEOUT"])
        else:
            res = creq.post(GTX_URL, params=params, data={"q": q},
                            impersonate="chrome",
                            timeout=CONFIG["LANG_ENGINE_TIMEOUT"])
    except creq.RequestsError as e:
        raise EngineError(f"engine unreachable: {e}") from e
    if res.status_code == 429:
        raise EngineError("gtx rate-limited (429); retry later")
    if res.status_code != 200:
        raise EngineError(f"engine status {res.status_code}: {res.text[:200]}")
    try:
        return res.json()
    except ValueError as e:
        raise EngineError("invalid engine payload for /translate") from e


def translate(q: str, source: str, target: str):
    """One gtx call; returns {translated_text, detected_lang, alternatives}.

    `source` may be 'auto' — the endpoint reports detection in `src`.
    """
    data = _request(q, source, target)
    try:
        translated = "".join(
            s["trans"] for s in data["sentences"]
            if isinstance(s, dict) and s.get("trans")
        )
        detected = str(data["src"]) if data.get("src") else None
    except (KeyError, TypeError) as e:
        raise EngineError("invalid engine payload for /translate") from e
    if not translated:
        raise EngineError("invalid engine payload for /translate")
    # dictionary block (dt=bd) only appears for single words: scored entries
    # across parts of speech = synonym translations
    alts = []
    try:
        for block in data["dict"]:
            alts.extend(
                (e.get("score", 0), e["word"]) for e in block["entry"]
                if isinstance(e, dict) and e.get("word")
            )
    except (KeyError, TypeError):
        pass
    seen = {translated}
    alternatives = []
    for _, word in sorted(alts, reverse=True):
        if word not in seen:
            seen.add(word)
            alternatives.append(word)
    return {
        "translated_text": translated,
        "detected_lang": detected,
        "alternatives": alternatives[:5],
    }
