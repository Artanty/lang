# 04 — database

MySQL 5.7 (Percona), database `cs99850_lang`, charset `utf8mb4`. Two tables,
no prefixes (dedicated database). DDL is kept executable at
`back/sql/schema.sql` and is idempotent (`CREATE TABLE IF NOT EXISTS`).

## `languages` — cache of the engine's language list

| column | type | null | notes |
|--------|------|------|-------|
| `code` | `VARCHAR(16)` | no | PK; ISO-ish code as the engine reports it (`en`, `ru`, …) |
| `name` | `VARCHAR(64)` | no | display name ("English") |
| `targets` | `TEXT` | no | JSON array of codes this source can translate to |
| `updated_at` | `TIMESTAMP` | no | `DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP` |

Semantics: refreshed wholesale by `POST /api/languages/refresh` (upsert by
`code`); read for envelope baking and language validation. Empty table ⇒
callers fall back to the builtin list (03). MySQL 5.7 has JSON, but `TEXT` +
app-side JSON keeps the column readable in any client and the schema portable.

## `translations` — history and cache (one table, two reads)

| column | type | null | notes |
|--------|------|------|-------|
| `id` | `BIGINT UNSIGNED AUTO_INCREMENT` | no | PK; monotonic recency order |
| `created_at` | `TIMESTAMP` | no | `DEFAULT CURRENT_TIMESTAMP` |
| `source_lang` | `VARCHAR(16)` | no | **resolved** source code (never `auto`) |
| `target_lang` | `VARCHAR(16)` | no | |
| `source_text` | `TEXT` | no | trimmed input, ≤ 5000 chars |
| `translated_text` | `TEXT` | no | engine output |
| `alternatives` | `TEXT` | yes | JSON array of alternative translations (persisted so cache hits show them too) |
| `detected_lang` | `VARCHAR(16)` | yes | set when the request had `from=auto` |
| `engine` | `VARCHAR(32)` | no | `DEFAULT 'libretranslate'`; versionable later |
| `from_cache` | `TINYINT(1)` | no | `DEFAULT 0`; 1 only on the row that **created** the entry… see below |
| `cache_key` | `CHAR(64)` | no | hex sha256, see formula |
| `duration_ms` | `INT UNSIGNED` | no | engine call duration; 0 for cache hits (no row written) |
| `favorite` | `TINYINT(1)` | no | `DEFAULT 0`; 1 = starred via the card's ☆ action |

Indexes:

- `KEY idx_cache (cache_key)` — lookup by identity;
- `KEY idx_created (created_at)` — history by time (recency = `id DESC`).

`from_cache` on a stored row is always 0 in practice (cache hits don't insert;
the API response computes `from_cache` by whether a row was found). The column
is kept so external loaders can mark imported rows; documented to avoid
re-deriving the wrong semantics later.

### cache_key formula (normative)

```
cache_key = sha256( source_text + "\n" + source_lang + "\n" + target_lang + "\n" + "text" )
```

- `source_lang` is the **resolved** language (after detection), so `auto` and
  explicit requests share cache entries;
- last term is the translation `format` (LibreTranslate: `text` | `html`);
  v1 always sends `text`, the term stays in the hash so adding html later
  does not poison the cache;
- hex digest, lowercase, 64 chars.

### Cache & history semantics

- lookup: newest row for the key → `ORDER BY id DESC LIMIT 1`;
- miss → engine call → INSERT (this row is the history entry);
- hit → no INSERT; response `from_cache: true`;
- nothing is ever deleted (local single user; add pruning later if needed).

## DDL

```sql
CREATE TABLE IF NOT EXISTS languages (
  code       VARCHAR(16)  NOT NULL,
  name       VARCHAR(64)  NOT NULL,
  targets    TEXT         NOT NULL,
  updated_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
                            ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS translations (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  source_lang     VARCHAR(16)  NOT NULL,
  target_lang     VARCHAR(16)  NOT NULL,
  source_text     TEXT         NOT NULL,
  translated_text TEXT         NOT NULL,
  alternatives    TEXT         NULL,
  detected_lang   VARCHAR(16)  NULL,
  engine          VARCHAR(32)  NOT NULL DEFAULT 'libretranslate',
  from_cache      TINYINT(1)   NOT NULL DEFAULT 0,
  cache_key       CHAR(64)     NOT NULL,
  duration_ms     INT UNSIGNED NOT NULL DEFAULT 0,
  favorite        TINYINT(1)   NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  KEY idx_cache (cache_key),
  KEY idx_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

Relative timestamps for the history UI ("2h ago") are computed at read time by
the backend (envelope/patch baking), never stored.
