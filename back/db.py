"""db — MySQL access (spec/04-database.md).

One connection per request (single-user local app; a remote connect is ~50 ms
and keeps the module dead simple). Session time_zone is pinned to UTC so
UNIX_TIMESTAMP()/created_at math is stable.
"""

import hashlib
import json
import threading

import pymysql

from config import CONFIG

_lock = threading.Lock()


def connect():
    return pymysql.connect(
        host=CONFIG["DB_HOST"],
        port=int(CONFIG["DB_PORT"]),
        user=CONFIG["DB_USERNAME"],
        password=CONFIG["DB_PASSWORD"],
        database=CONFIG["DB_DATABASE"],
        charset="utf8mb4",
        autocommit=True,
        connect_timeout=10,
        init_command="SET time_zone = '+00:00'",
    )


def query(sql, args=(), *, one=False):
    with _lock:
        conn = connect()
        try:
            with conn.cursor(pymysql.cursors.DictCursor) as cur:
                cur.execute(sql, args)
                rows = cur.fetchall()
        finally:
            conn.close()
    return (rows[0] if rows else None) if one else rows


def execute(sql, args=()):
    with _lock:
        conn = connect()
        try:
            with conn.cursor() as cur:
                cur.execute(sql, args)
                return cur.lastrowid
        finally:
            conn.close()


# -- languages ---------------------------------------------------------------

FALLBACK_LANGUAGES = [
    ("en", "English"),
    ("ru", "Russian"),
    ("uk", "Ukrainian"),
    ("es", "Spanish"),
    ("de", "German"),
    ("fr", "French"),
    ("it", "Italian"),
]


def get_languages():
    """[{code, name, targets}] from the cache table, or the builtin fallback."""
    try:
        rows = query("SELECT code, name, targets FROM languages ORDER BY code")
    except pymysql.MySQLError:
        return [dict(code=c, name=n, targets=[]) for c, n in FALLBACK_LANGUAGES]
    if not rows:
        return [dict(code=c, name=n, targets=[]) for c, n in FALLBACK_LANGUAGES]
    return [
        dict(code=r["code"], name=r["name"], targets=json.loads(r["targets"]))
        for r in rows
    ]


def upsert_languages(items):
    execute("DELETE FROM languages")
    for it in items:
        execute(
            "INSERT INTO languages (code, name, targets) VALUES (%s, %s, %s)",
            (it["code"], it["name"], json.dumps(it.get("targets", []))),
        )
    return len(items)


# -- translations ------------------------------------------------------------

def latest_by_cache_key(cache_key):
    row = query(
        "SELECT * FROM translations WHERE cache_key = %s ORDER BY id DESC LIMIT 1",
        (cache_key,),
        one=True,
    )
    if row and row.get("alternatives"):
        try:
            row["alternatives"] = json.loads(row["alternatives"])
        except ValueError:
            row["alternatives"] = []
    return row


def insert_translation(row):
    return execute(
        """INSERT INTO translations
           (source_lang, target_lang, source_text, translated_text,
            alternatives, detected_lang, engine, from_cache, cache_key, duration_ms)
           VALUES (%s,%s,%s,%s,%s,%s,%s,0,%s,%s)""",
        (
            row["source_lang"], row["target_lang"], row["source_text"],
            row["translated_text"], json.dumps(row.get("alternatives") or []),
            row["detected_lang"], row["engine"],
            row["cache_key"], row["duration_ms"],
        ),
    )


def latest_translation():
    return query("SELECT * FROM translations ORDER BY id DESC LIMIT 1", one=True)


def recent_translations(limit=10):
    return query(
        "SELECT *, UNIX_TIMESTAMP(created_at) AS ts FROM translations "
        "WHERE favorite = 0 ORDER BY id DESC LIMIT %s",
        (limit,),
    )


def favorite_translations(limit=10):
    return query(
        "SELECT *, UNIX_TIMESTAMP(created_at) AS ts FROM translations "
        "WHERE favorite = 1 ORDER BY id DESC LIMIT %s",
        (limit,),
    )


def get_translation(tid):
    return query(
        "SELECT *, UNIX_TIMESTAMP(created_at) AS ts FROM translations WHERE id = %s",
        (tid,), one=True,
    )


def ensure_column(table, column, ddl):
    """Add `column` if missing (MySQL 5.7 has no ADD COLUMN IF NOT EXISTS)."""
    present = query(
        "SELECT 1 FROM information_schema.COLUMNS "
        "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = %s AND COLUMN_NAME = %s",
        (table, column), one=True,
    )
    if not present:
        execute(f"ALTER TABLE {table} ADD COLUMN {column} {ddl}")


def capture_cache_key(source_text, source_lang, target_lang):
    """Same shape as the translate cache_key, tagged for the web capture path."""
    return hashlib.sha256(
        f"{source_text}\n{source_lang}\n{target_lang}\ngoogle-web".encode()
    ).hexdigest()


def insert_capture(row):
    """Insert a captured google-web translation unless already stored.

    Returns (id, inserted?) — re-opening the same translation on the site
    must not pile up duplicates.
    """
    existing = query(
        "SELECT id FROM translations WHERE cache_key = %s LIMIT 1",
        (row["cache_key"],), one=True,
    )
    if existing:
        return existing["id"], False
    rid = execute(
        """INSERT INTO translations
           (source_lang, target_lang, source_text, translated_text,
            engine, from_cache, cache_key, duration_ms, origin_url)
           VALUES (%s,%s,%s,%s,'google-web',0,%s,0,%s)""",
        (
            row["source_lang"], row["target_lang"], row["source_text"],
            row["translated_text"], row["cache_key"], row.get("origin_url"),
        ),
    )
    return rid, True


def toggle_favorite(tid):
    execute("UPDATE translations SET favorite = 1 - favorite WHERE id = %s", (tid,))
    row = get_translation(tid)
    return bool(row["favorite"]) if row else None
