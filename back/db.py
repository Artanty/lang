"""db — MySQL access.

One connection per statement (single-user local app; a remote connect is ~30 ms
and keeps the module dead simple) — except inside `session()`, where several
statements share one connect: it is also the intermittently failing part
([Errno 60]), so an endpoint that needs three statements should not pay for
three of them. Session time_zone is pinned to UTC so UNIX_TIMESTAMP()/created_at
math is stable.
"""

import json
import threading
from contextlib import contextmanager

import pymysql

from config import CONFIG


_lock = threading.Lock()
_local = threading.local()


def connect():
    # read/write timeouts are not optional here: the remote sometimes accepts
    # a connection and then never answers, and without them that thread sits
    # in recv() forever while holding the module lock — every other DB call
    # queues behind it and the whole back is dead until a restart
    return pymysql.connect(
        host=CONFIG["DB_HOST"],
        port=int(CONFIG["DB_PORT"]),
        user=CONFIG["DB_USERNAME"],
        password=CONFIG["DB_PASSWORD"],
        database=CONFIG["DB_DATABASE"],
        charset="utf8mb4",
        autocommit=True,
        connect_timeout=10,
        read_timeout=20,
        write_timeout=20,
        init_command="SET time_zone = '+00:00'",
    )


@contextmanager
def session():
    """One connection for every query()/execute() inside the block.

    Nested blocks reuse the outer connection; the thread's own, so concurrent
    requests never share it.
    """
    if getattr(_local, "conn", None):
        yield
        return
    conn = connect()
    _local.conn = conn
    try:
        yield
    finally:
        _local.conn = None
        try:
            conn.close()
        except pymysql.MySQLError:
            pass  # a dropped link must not mask the statement's own result


@contextmanager
def _connection():
    """Yield the connection a statement runs on: the one pinned by session(),
    else a fresh one, opened and closed under the module lock."""
    pinned = getattr(_local, "conn", None)
    if pinned is not None:
        yield pinned
        return
    with _lock:
        conn = connect()
        try:
            yield conn
        finally:
            conn.close()


def query(sql, args=(), *, one=False):
    with _connection() as conn:
        with conn.cursor(pymysql.cursors.DictCursor) as cur:
            cur.execute(sql, args)
            rows = cur.fetchall()
    return (rows[0] if rows else None) if one else rows


def execute(sql, args=()):
    with _connection() as conn:
        with conn.cursor() as cur:
            cur.execute(sql, args)
            return cur.lastrowid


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
    """Seed the languages table (used by --init-db flows / manual seeding)."""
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


def update_translation(tid, fields):
    """UPDATE editable fields (source_text/translated_text) of one row."""
    if not fields:
        return get_translation(tid) is not None
    assignments = ", ".join(f"{col} = %s" for col in fields)
    args = list(fields.values()) + [tid]
    execute(f"UPDATE translations SET {assignments} WHERE id = %s", args)
    return get_translation(tid) is not None


def _purge(statements):
    """Run DELETEs on one connection; True if the LAST one removed a row
    (the ones before it only clear dependents)."""
    with _connection() as conn:
        with conn.cursor() as cur:
            for sql, args in statements:
                cur.execute(sql, args)
            return cur.rowcount > 0


def delete_translation(tid):
    """DELETE one history row with its topic links and images."""
    return _purge([
        ("DELETE FROM images WHERE translation_id = %s", (tid,)),
        ("DELETE FROM topic_words WHERE translation_id = %s", (tid,)),
        ("DELETE FROM translations WHERE id = %s", (tid,)),
    ])


def toggle_favorite(tid):
    execute("UPDATE translations SET favorite = 1 - favorite WHERE id = %s", (tid,))
    row = get_translation(tid)
    return bool(row["favorite"]) if row else None


# -- topics -------------------------------------------------------------------


def list_topics():
    """[{id, name, word_count}] by name."""
    return query(
        "SELECT t.id, t.name, (SELECT COUNT(*) FROM topic_words w "
        "WHERE w.topic_id = t.id) AS word_count FROM topics t ORDER BY t.name"
    )


def get_topic(tid):
    return query("SELECT id, name FROM topics WHERE id = %s", (tid,), one=True)


def topic_by_name(name):
    return query("SELECT id FROM topics WHERE name = %s", (name,), one=True)


def insert_topic(name):
    return execute("INSERT INTO topics (name) VALUES (%s)", (name,))


def rename_topic(tid, name):
    """UPDATE the name of one row; True if the topic exists."""
    execute("UPDATE topics SET name = %s WHERE id = %s", (name, tid))
    return get_topic(tid) is not None


def delete_topic(tid):
    """DELETE a topic with its word links and images (the words themselves stay)."""
    return _purge([
        ("DELETE FROM images WHERE topic_id = %s", (tid,)),
        ("DELETE FROM topic_words WHERE topic_id = %s", (tid,)),
        ("DELETE FROM topics WHERE id = %s", (tid,)),
    ])


def topic_translations(tid, limit=200):
    """Words of one topic, newest first."""
    return query(
        "SELECT t.*, UNIX_TIMESTAMP(t.created_at) AS ts FROM translations t "
        "JOIN topic_words w ON w.translation_id = t.id "
        "WHERE w.topic_id = %s ORDER BY t.id DESC LIMIT %s",
        (tid, limit),
    )


def topics_of_words(tids):
    """{word_id: [{id, name}]} — the topics each of the given words sits in."""
    out = {}
    if not tids:
        return out
    rows = query(
        "SELECT w.translation_id, t.id, t.name FROM topic_words w "
        "JOIN topics t ON t.id = w.topic_id "
        "WHERE w.translation_id IN (" + ", ".join(["%s"] * len(tids)) + ") "
        "ORDER BY t.name",
        tuple(tids),
    )
    for r in rows:
        out.setdefault(r["translation_id"], []).append(dict(id=r["id"], name=r["name"]))
    return out


def add_word_to_topic(tid, word_id):
    """Link a word; linking one that is already in the topic is a no-op."""
    execute(
        "INSERT IGNORE INTO topic_words (topic_id, translation_id) VALUES (%s, %s)",
        (tid, word_id),
    )


def remove_word_from_topic(tid, word_id):
    """Unlink a word from a topic; True if a link was removed."""
    return _purge([
        ("DELETE FROM topic_words WHERE topic_id = %s AND translation_id = %s",
         (tid, word_id)),
    ])


# -- images -------------------------------------------------------------------
# `column` below is always one of the two owner columns ('translation_id' /
# 'topic_id'), passed as a literal by app.py — never request data.


def images_of(column, ids):
    """{owner_id: [{id}]} — image metadata for owner ids; blobs stay in the DB."""
    out = {}
    if not ids:
        return out
    rows = query(
        "SELECT id, " + column + " AS owner_id FROM images "
        "WHERE " + column + " IN (" + ", ".join(["%s"] * len(ids)) + ") ORDER BY id",
        tuple(ids),
    )
    for r in rows:
        out.setdefault(r["owner_id"], []).append(dict(id=r["id"]))
    return out


def insert_image(column, owner_id, mime, data):
    """Store one image blob under its owner; returns the new image id."""
    return execute(
        "INSERT INTO images (" + column + ", mime, size, data) VALUES (%s,%s,%s,%s)",
        (owner_id, mime, len(data), data),
    )


def get_image(iid):
    """One image row with its blob (served as-is)."""
    return query("SELECT mime, data FROM images WHERE id = %s", (iid,), one=True)


def delete_image(iid):
    """DELETE one image; True if a row was removed."""
    return _purge([("DELETE FROM images WHERE id = %s", (iid,))])
