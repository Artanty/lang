"""lang back — SDUI translator service (spec/01-architecture.md, spec/03-api.md).

Serves the DivKit envelope, the live patch documents and the translate /
languages / history API; proxies the LibreTranslate engine and persists
history in MySQL. Local-only: binds 127.0.0.1.

Run:      .venv/bin/python app.py
Init DB:  .venv/bin/python app.py --init-db
"""

import hashlib
import json
import logging
import sys
import time
from pathlib import Path

import pymysql
import requests
from flask import Flask, jsonify, request, send_from_directory

import db
import engine
import gtx
import sdui
from config import CONFIG

if not logging.getLogger().handlers:
    logging.basicConfig(
        stream=sys.stderr,
        level=logging.INFO,
        format="[lang] %(asctime)s %(levelname)s %(message)s",
    )
log = logging.getLogger("lang")

BACK_DIR = Path(__file__).resolve().parent
WEB_DIST = BACK_DIR.parent / "web" / "dist"

app = Flask(__name__, static_folder=None)


@app.after_request
def common_headers(res):
    res.headers["Access-Control-Allow-Origin"] = "*"
    res.headers["Cache-Control"] = "no-store"
    return res


def error(status: int, code: str, message: str):
    return jsonify(status="error", error=code, message=message), status


# -- health -------------------------------------------------------------------


@app.get("/healthz")
def healthz():
    db_ok = True
    try:
        db.query("SELECT 1")
    except pymysql.MySQLError:
        db_ok = False
    return jsonify(
        status="ok", db=db_ok, engine=engine.healthy(),
        engine_url=CONFIG["LIBRETRANSLATE_URL"],
    )


# -- sdui ---------------------------------------------------------------------


@app.get("/translator/v1/sdui/envelope.json")
def envelope():
    return app.response_class(
        json.dumps(sdui.build_envelope(), ensure_ascii=False, indent=2),
        mimetype="application/json",
    )


@app.get("/translator/v1/sdui/patch/latest.json")
def patch_latest():
    return app.response_class(
        json.dumps(sdui.build_latest_patch(), ensure_ascii=False, indent=2),
        mimetype="application/json",
    )


@app.get("/translator/v1/sdui/patch/translate.json")
def patch_translate():
    """Translate-and-patch in one GET — the card's only data channel.

    The web renderer's `download` action carries the request in the URL
    (DivKit expressions can't url-encode), so `q` is parsed from the RAW
    query string: everything after the first `q=` up to the end. `&` inside
    the text therefore survives; `#` is cut by the browser client-side
    (fragment) — a documented v1 limitation. Always answers 200: failures
    come back as an error patch so the card renders them.
    """
    from urllib.parse import unquote

    raw = request.query_string.decode("utf-8", "replace")
    head, _, q_part = raw.partition("q=")
    text = unquote(q_part).strip()
    params = {}
    for pair in head.rstrip("&").split("&"):
        if "=" in pair:
            k, _, v = pair.partition("=")
            params[k] = unquote(v)
    frm = params.get("from") or "auto"
    to = params.get("to") or ""

    outcome = _do_translate(text, frm, to, params.get("engine") or "libretranslate")
    row, flag = outcome[0], outcome[1]
    if isinstance(row, int):
        doc = sdui.build_error_patch(f"{flag}: {outcome[2]}")
    else:
        try:
            languages = db.get_languages()
        except pymysql.MySQLError:
            languages = []
        doc = sdui.build_translation_patch(row, languages)
    return app.response_class(
        json.dumps(doc, ensure_ascii=False, indent=2),
        mimetype="application/json",
    )


# -- api ----------------------------------------------------------------------


# engine whitelist: name -> cache-key token. libretranslate keeps the
# legacy "text" token so existing cache rows still hit.
ENGINES = {"libretranslate": "text", "google-gtx": "google-gtx"}


def _do_translate(text: str, frm: str, to: str, engine_name: str = "libretranslate"):
    """Shared translate pipeline.

    Returns (row_dict, from_cache) on success or (http_status, code, message).
    """
    if not text:
        return 400, "empty_text", "source_text is empty"
    if len(text) > 5000:
        return 400, "text_too_long", "source_text exceeds 5000 characters"
    if engine_name not in ENGINES:
        return 400, "bad_engine", f"unknown engine {engine_name!r}"
    cache_token = ENGINES[engine_name]

    try:
        languages = db.get_languages()
    except pymysql.MySQLError as e:
        return 500, "internal", f"database error: {e}"
    codes = {l["code"] for l in languages}
    if frm != "auto" and frm not in codes:
        return 400, "bad_language", f"unknown source language {frm!r}"
    if to not in codes:
        return 400, "bad_language", f"unknown target language {to!r}"

    if engine_name == "google-gtx":
        # gtx accepts sl=auto and reports detection in the response, so the
        # call happens BEFORE the cache-key/flip logic (spec/05-engine.md)
        started = time.monotonic()
        try:
            result = gtx.translate(text, frm, to)
        except engine.EngineError as e:
            return 502, "engine_error", e.message
        duration_ms = int((time.monotonic() - started) * 1000)
        detected = result["detected_lang"] if frm == "auto" else None
        resolved = detected or frm
        target_flipped = False
        if resolved == to:
            if frm == "auto":
                others = codes - {resolved}
                if len(others) == 1:
                    to = others.pop()
                    target_flipped = True
                    try:
                        result = gtx.translate(text, resolved, to)
                    except engine.EngineError as e:
                        return 502, "engine_error", e.message
                    duration_ms = int((time.monotonic() - started) * 1000)
                else:
                    return 400, "same_language", f"source and target are both {to}"
            else:
                return 400, "same_language", f"source and target are both {to}"
        cache_key = hashlib.sha256(
            f"{text}\n{resolved}\n{to}\n{cache_token}".encode()
        ).hexdigest()
        hit = db.latest_by_cache_key(cache_key)
        if hit:
            return hit, True
        row = dict(
            id=None,
            source_lang=resolved, target_lang=to, source_text=text,
            translated_text=result["translated_text"],
            detected_lang=result["detected_lang"] or detected,
            alternatives=result["alternatives"],
            engine=engine_name, cache_key=cache_key, duration_ms=duration_ms,
            target_flipped=target_flipped, favorite=0,
        )
        try:
            row["id"] = db.insert_translation(row)
        except pymysql.MySQLError as e:
            log.error("history insert failed (translation still returned): %s", e)
        return row, False

    try:
        detected = engine.detect(text) if frm == "auto" else None
    except engine.EngineError as e:
        return 502, "engine_error", e.message
    resolved = detected or frm
    target_flipped = False
    if resolved == to:
        if frm == "auto":
            # keyboard-following smart target: typing the other language of a
            # two-language engine flips the target instead of erroring
            others = codes - {resolved}
            if len(others) == 1:
                to = others.pop()
                target_flipped = True
            else:
                return 400, "same_language", f"source and target are both {to}"
        else:
            return 400, "same_language", f"source and target are both {to}"

    cache_key = hashlib.sha256(
        f"{text}\n{resolved}\n{to}\n{cache_token}".encode()
    ).hexdigest()
    hit = db.latest_by_cache_key(cache_key)
    if hit:
        return hit, True

    started = time.monotonic()
    try:
        result = engine.translate(text, resolved, to)
    except engine.EngineError as e:
        return 502, "engine_error", e.message
    duration_ms = int((time.monotonic() - started) * 1000)

    row = dict(
        id=None,
        source_lang=resolved, target_lang=to, source_text=text,
        translated_text=result["translated_text"],
        detected_lang=result["detected_lang"] or detected,
        alternatives=result["alternatives"],
        engine=engine_name, cache_key=cache_key, duration_ms=duration_ms,
        target_flipped=target_flipped, favorite=0,
    )
    try:
        row["id"] = db.insert_translation(row)
    except pymysql.MySQLError as e:
        log.error("history insert failed (translation still returned): %s", e)
    return row, False


def _parse_alternatives(value):
    """alternatives arrive as a list (fresh) or JSON string (DB rows)."""
    if not value:
        return []
    if isinstance(value, str):
        try:
            value = json.loads(value)
        except ValueError:
            return []
    return [str(a) for a in value if a]


def _row_to_api(row, from_cache: bool):
    return jsonify(
        status="ok",
        translation_id=row["id"],
        translated_text=row["translated_text"],
        detected_lang=row["detected_lang"],
        source_lang=row["source_lang"],
        target_lang=row["target_lang"],
        from_cache=from_cache,
        duration_ms=row["duration_ms"],
        alternatives=_parse_alternatives(row.get("alternatives")),
        target_flipped=bool(row.get("target_flipped")),
    )


@app.post("/translator/v1/api/translate")
def translate():
    data = request.get_json(silent=True) or {}
    outcome = _do_translate(
        str(data.get("source_text") or "").strip(),
        str(data.get("from") or "auto"),
        str(data.get("to") or ""),
        str(data.get("engine") or "libretranslate"),
    )
    row, flag = outcome[0], outcome[1]
    if isinstance(row, int):
        return error(row, flag, "")  # flag carries the machine code here
    return _row_to_api(row, flag)


@app.post("/translator/v1/api/captures")
def captures():
    """Store a translation captured by the google-web observer extension."""
    data = request.get_json(silent=True) or {}
    source_text = str(data.get("source_text") or "").strip()
    translated_text = str(data.get("translated_text") or "").strip()
    source_lang = str(data.get("source_lang") or "auto").strip() or "auto"
    target_lang = str(data.get("target_lang") or "").strip()
    if not source_text or not translated_text or not target_lang:
        return error(400, "bad_request",
                     "source_text, translated_text and target_lang are required")
    origin = str(data.get("origin_url") or "")[:512]
    row = dict(
        source_lang=source_lang, target_lang=target_lang,
        source_text=source_text[:60000], translated_text=translated_text[:60000],
        origin_url=origin or None,
        cache_key=db.capture_cache_key(source_text, source_lang, target_lang),
    )
    try:
        tid, inserted = db.insert_capture(row)
    except pymysql.MySQLError as e:
        return error(500, "internal", f"database error: {e}")
    return jsonify(status="ok", translation_id=tid,
                   duplicate=not inserted)


@app.get("/translator/v1/api/languages")
def languages():
    try:
        items = db.get_languages()
        source = "db" if db.query("SELECT 1 FROM languages LIMIT 1") else "fallback"
    except pymysql.MySQLError:
        items = [dict(code=c, name=n, targets=[]) for c, n in db.FALLBACK_LANGUAGES]
        source = "fallback"
    return jsonify(status="ok", source=source, languages=items)


@app.post("/translator/v1/api/languages/refresh")
def languages_refresh():
    try:
        items = engine.languages()
    except engine.EngineError as e:
        return error(502, "engine_error", e.message)
    clean = [
        {"code": str(it["code"]), "name": str(it.get("name") or it["code"]),
         "targets": [str(t) for t in it.get("targets", [])]}
        for it in items if isinstance(it, dict) and it.get("code")
    ]
    try:
        count = db.upsert_languages(clean)
    except pymysql.MySQLError as e:
        return error(500, "internal", f"database error: {e}")
    return jsonify(status="ok", languages=count)


@app.get("/translator/v1/sdui/patch/favorite.json")
def patch_favorite():
    """Toggle the favorite flag of a translation row; patch sets result_fav.

    `id` comes from the card's result_id variable (set by the translate
    patch). Unknown/empty id → no-op patch that only clears status.
    """
    try:
        tid = int(request.args.get("id") or "")
    except ValueError:
        tid = None
    fav = None
    if tid is not None:
        try:
            fav = db.toggle_favorite(tid)
        except pymysql.MySQLError as e:
            log.error("favorite toggle failed: %s", e)
    sets = [sdui._setvar("status", "")]
    if fav is not None:
        sets.insert(0, sdui._setvar("result_fav", "1" if fav else "0"))
    return app.response_class(
        json.dumps(sdui._apply_patch(sets), ensure_ascii=False, indent=2),
        mimetype="application/json",
    )


@app.get("/translator/v1/api/history")
def history():
    try:
        limit = min(50, max(1, int(request.args.get("limit", 10))))
    except ValueError:
        limit = 10
    fav = request.args.get("favorite") in ("1", "true", "yes")
    try:
        rows = (db.favorite_translations if fav else db.recent_translations)(limit)
    except pymysql.MySQLError as e:
        return error(500, "internal", f"database error: {e}")
    items = [
        {
            "id": r["id"],
            "created_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(r["ts"])),
            "source_lang": r["source_lang"],
            "target_lang": r["target_lang"],
            "source_text": r["source_text"],
            "translated_text": r["translated_text"],
            "detected_lang": r["detected_lang"],
            "from_cache": bool(r["from_cache"]),
            "duration_ms": r["duration_ms"],
            "engine": r["engine"],
            "origin_url": r.get("origin_url"),
            "alternatives": _parse_alternatives(r.get("alternatives")),
        }
        for r in rows
    ]
    return jsonify(status="ok", items=items)


@app.post("/translator/v1/api/favorite")
def api_favorite():
    """JSON twin of patch/favorite.json for non-DivKit clients (translator-ext)."""
    data = request.get_json(silent=True) or {}
    try:
        tid = int(data.get("id") or "")
    except ValueError:
        return error(400, "bad_request", "id (integer) is required")
    try:
        fav = db.toggle_favorite(tid)
    except pymysql.MySQLError as e:
        return error(500, "internal", f"database error: {e}")
    if fav is None:
        return error(400, "bad_request", f"no translation with id {tid}")
    return jsonify(status="ok", id=tid, favorite=fav)


# -- web preview (lang/web build output) ---------------------------------------


@app.get("/")
def index():
    if (WEB_DIST / "index.html").exists():
        return send_from_directory(WEB_DIST, "index.html")
    return jsonify(
        status="ok",
        service="lang back",
        envelope="/translator/v1/sdui/envelope.json",
        docs="spec/03-api.md",
    )


@app.get("/static/<path:filename>")
def static_files(filename):
    if not WEB_DIST.exists():
        return error(404, "bad_request", "web preview not built")
    return send_from_directory(WEB_DIST / "static", filename)


# -- errors --------------------------------------------------------------------


@app.errorhandler(404)
def not_found(_e):
    return error(404, "bad_request", "unknown route")


@app.errorhandler(405)
def method_not_allowed(_e):
    return error(405, "bad_request", "method not allowed")


@app.errorhandler(Exception)
def internal(e):
    log.exception("unhandled error")
    return error(500, "internal", str(e))


def init_db():
    sql = (BACK_DIR / "sql" / "schema.sql").read_text()
    conn = db.connect()
    try:
        with conn.cursor() as cur:
            for stmt in (s for s in sql.split(";\n") if s.strip()):
                cur.execute(stmt)
    finally:
        conn.close()
    db.ensure_column("translations", "origin_url", "VARCHAR(512) NULL")
    log.info("schema applied (idempotent)")


if __name__ == "__main__":
    if "--init-db" in sys.argv:
        init_db()
        sys.exit(0)
    log.info(
        "lang back on http://127.0.0.1:%s (engine %s)",
        CONFIG["PORT"], CONFIG["LIBRETRANSLATE_URL"],
    )
    app.run(host="127.0.0.1", port=CONFIG["PORT"], debug=False)
