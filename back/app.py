"""lang back — Google-gtx translator API.

Translate via Google's unofficial gtx endpoint (gtx.py), persist history in
MySQL, serve the web app build at /. Local-only: binds 127.0.0.1.
Backend features (openapi, ...) mount via the backend-slots loader —
FEAT_<ID>_SLOT env rows decide what fills the `route` slot (see
features/loader.py).

Run:      .venv/bin/python app.py
Init DB:  .venv/bin/python app.py --init-db
"""

import hashlib
import json
import logging
import os
import sys
import time
from pathlib import Path




import pymysql
from flask import Flask, jsonify, request, send_from_directory

from features import loader as feat_loader

import db
import gtx

__version__ = "1.0.7"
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
app.config["OPENAPI_TITLE"] = "lang back"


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
    """Liveness + DB reachability.

    openapi-response 200: {"status": "ok", "db": true}
    """
    db_ok = True
    try:
        db.query("SELECT 1")
    except pymysql.MySQLError:
        db_ok = False
    return jsonify(status="ok", db=db_ok, engine="google-gtx")


# -- api ----------------------------------------------------------------------


def _do_translate(text: str, frm: str, to: str):
    """Shared translate pipeline.

    Returns (row_dict, from_cache) on success or (http_status, code, message).
    gtx accepts sl=auto and reports detection in its response, so the engine
    call happens BEFORE the cache-key/same-language logic.
    """
    if not text:
        return 400, "empty_text", "source_text is empty"
    if len(text) > 5000:
        return 400, "text_too_long", "source_text exceeds 5000 characters"

    try:
        languages = db.get_languages()
    except pymysql.MySQLError as e:
        return 500, "internal", f"database error: {e}"
    codes = {l["code"] for l in languages}
    if frm != "auto" and frm not in codes:
        return 400, "bad_language", f"unknown source language {frm!r}"
    if to not in codes:
        return 400, "bad_language", f"unknown target language {to!r}"

    started = time.monotonic()
    try:
        result = gtx.translate(text, frm, to)
    except gtx.EngineError as e:
        return 502, "engine_error", e.message
    duration_ms = int((time.monotonic() - started) * 1000)

    detected = result["detected_lang"] if frm == "auto" else None
    resolved = detected or frm
    target_flipped = False
    if resolved == to:
        if frm == "auto":
            # keyboard-following smart target: typing the other language of a
            # two-language setup flips the target instead of erroring
            others = codes - {resolved}
            if len(others) == 1:
                to = others.pop()
                target_flipped = True
                try:
                    result = gtx.translate(text, resolved, to)
                except gtx.EngineError as e:
                    return 502, "engine_error", e.message
                duration_ms = int((time.monotonic() - started) * 1000)
            else:
                return 400, "same_language", f"source and target are both {to}"
        else:
            return 400, "same_language", f"source and target are both {to}"

    cache_key = hashlib.sha256(
        f"{text}\n{resolved}\n{to}\ngoogle-gtx".encode()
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
        engine="google-gtx", cache_key=cache_key, duration_ms=duration_ms,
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
    """Translate text via Google (gtx) with caching and history persistence.

    openapi-body: {"source_text": "hello world", "from": "auto", "to": "ru"}
    openapi-response 200: {"status": "ok", "translation_id": 42, "translated_text": "Привет, мир", "detected_lang": "en", "source_lang": "en", "target_lang": "ru", "from_cache": false, "alternatives": [], "target_flipped": false}
    """
    data = request.get_json(silent=True) or {}
    outcome = _do_translate(
        str(data.get("source_text") or "").strip(),
        str(data.get("from") or "auto"),
        str(data.get("to") or ""),
    )
    row, flag = outcome[0], outcome[1]
    if isinstance(row, int):
        return error(row, flag, "")  # flag carries the machine code here
    return _row_to_api(row, flag)


@app.get("/translator/v1/api/languages")
def languages():
    """Supported language list (DB table, builtin fallback on fault).

    openapi-response 200: {"status": "ok", "source": "db", "languages": [{"code": "en", "name": "English", "targets": []}]}
    """
    try:
        items = db.get_languages()
        source = "db" if db.query("SELECT 1 FROM languages LIMIT 1") else "fallback"
    except pymysql.MySQLError:
        items = [dict(code=c, name=n, targets=[]) for c, n in db.FALLBACK_LANGUAGES]
        source = "fallback"
    return jsonify(status="ok", source=source, languages=items)


@app.get("/translator/v1/api/history")
def history():
    """Latest translations, newest first; favorite=1 returns starred rows.

    openapi-response 200: {"status": "ok", "items": [{"id": 42, "created_at": "2026-12-12T00:00:00Z", "source_lang": "en", "target_lang": "ru", "source_text": "hello world", "translated_text": "Привет, мир", "engine": "google-gtx", "favorite": 0}]}
    """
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
            "favorite": int(bool(r.get("favorite"))),
        }
        for r in rows
    ]
    return jsonify(status="ok", items=items)


@app.post("/translator/v1/api/favorite")
def api_favorite():
    """Toggle the favorite flag of a translation row.

    openapi-body: {"id": 42}
    openapi-response 200: {"status": "ok", "id": 42, "favorite": true}
    """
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


@app.patch("/translator/v1/api/history/<int:tid>")
def edit_history(tid):
    """Edit the texts of one history row.

    openapi-body: {"source_text": "fixed source", "translated_text": "поправленный перевод"}
    openapi-response 200: {"status": "ok", "id": 42, "updated": ["source_text", "translated_text"]}
    """
    data = request.get_json(silent=True) or {}
    fields = {}
    for key in ("source_text", "translated_text"):
        value = data.get(key)
        if isinstance(value, str) and value.strip():
            fields[key] = value.strip()
    if not fields:
        return error(400, "bad_request",
                     "at least one of source_text, translated_text is required")
    try:
        updated = db.update_translation(tid, fields)
    except pymysql.MySQLError as e:
        return error(500, "internal", f"database error: {e}")
    if not updated:
        return error(400, "bad_request", f"no translation with id {tid}")
    return jsonify(status="ok", id=tid, updated=sorted(fields))


@app.delete("/translator/v1/api/history/<int:tid>")
def delete_history(tid):
    """Delete one translation row from history.

    openapi-response 200: {"status": "ok", "id": 42, "deleted": true}
    """
    try:
        deleted = db.delete_translation(tid)
    except pymysql.MySQLError as e:
        return error(500, "internal", f"database error: {e}")
    if not deleted:
        return error(400, "bad_request", f"no translation with id {tid}")
    return jsonify(status="ok", id=tid, deleted=True)


# -- web app (lang/web build output) -------------------------------------------


@app.get("/")
def index():
    """Serve the lang web app build, or a service descriptor when not built.

    openapi-response 200: {"status": "ok", "service": "lang back", "api": "/openapi.json"}
    """
    if (WEB_DIST / "index.html").exists():
        return send_from_directory(WEB_DIST, "index.html")
    return jsonify(status="ok", service="lang back", api="/openapi.json")


@app.get("/assets/<path:filename>")
def static_files(filename):
    """Static assets of the lang web app build (JS/CSS chunks).

    openapi-response 200: "asset bytes"
    """
    if not WEB_DIST.exists():
        return error(404, "bad_request", "web app not built")
    return send_from_directory(WEB_DIST / "assets", filename)


# -- backend features (backend-slots loader) -----------------------------------

mounted = feat_loader.mount_backend_features(app)
if mounted:
    log.info("backend features mounted: %s", ", ".join(mounted))


# -- errors --------------------------------------------------------------------


@app.errorhandler(404)
def not_found(_e):
    return error(404, "bad_request", "unknown route")


@app.errorhandler(405)
def method_not_allowed(_e):
    return error(405, "bad_request", "method not allowed")


# -- main ----------------------------------------------------------------------


def init_db():
    schema = (BACK_DIR / "sql" / "schema.sql").read_text()
    conn = db.connect()
    try:
        with conn.cursor() as cur:
            for stmt in filter(None, (s.strip() for s in schema.split(";"))):
                if stmt:
                    cur.execute(stmt)
    finally:
        conn.close()
    for column, ddl in (("favorite", "TINYINT(1) NOT NULL DEFAULT 0"),
                        ("alternatives", "TEXT NULL")):
        db.ensure_column("translations", column, ddl)
    print("schema applied")


if __name__ == "__main__":
    if "--init-db" in sys.argv:
        init_db()
    else:
        # Deploy detection is the port footprint, not a HOST env promise: the
        # generated Dockerfile sets HOST=0.0.0.0, but nothing guarantees that ENV
        # reaches os.environ in every container layout — a loopback default
        # with a real env PORT row means snapdeploy kills the container before
        # it can serve (live 2026-12-13). So: an explicit HOST wins; otherwise
        # any real env port row (HST_PORT/PRJ_PORT/PORT) means deploy -> bind
        # 0.0.0.0; only a purely local boot (port from .env/defaults) stays on
        # 127.0.0.1. The debug reloader follows: local-only, never in a container
        # (it would double the process and expose the debugger).
        deployed = bool(os.environ.get("HST_PORT")
                        or os.environ.get("PRJ_PORT")
                        or os.environ.get("PORT"))
        host = os.environ.get("HOST") or ("0.0.0.0" if deployed else "127.0.0.1")
        app.run(host=host, port=CONFIG["PORT"], debug=host == "127.0.0.1",
                threaded=True)
