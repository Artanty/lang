# 03 — backend HTTP API

Base URL: `http://127.0.0.1:8787`. All routes are versioned under
`/translator/v1/`. Machine-readable contract: [openapi.yaml](openapi.yaml)
(same content, normative on field names/types).

Common behavior:

- every response carries `Access-Control-Allow-Origin: *`;
- every response carries `Cache-Control: no-store` (data is live);
- request/response bodies are UTF-8 JSON;
- errors: `{"status": "error", "error": "<machine_code>", "message": "<human>"}`

| HTTP | `error` code | when |
|------|--------------|------|
| 400 | `bad_request` | unknown route params / malformed JSON |
| 400 | `empty_text` | `source_text` empty/whitespace |
| 400 | `text_too_long` | `source_text` > 5000 chars |
| 400 | `bad_language` | `from`/`to` not in the languages table and not `auto` (`from` only) |
| 400 | `same_language` | resolved `from == to` |
| 502 | `engine_error` | LibreTranslate unreachable / non-200 / invalid payload |
| 500 | `internal` | anything else |

## Routes

### `GET /healthz`

Liveness + dependencies. Always 200 when the process is up; body reports each
dependency:

```json
{ "status": "ok", "db": true, "engine": true, "engine_url": "http://127.0.0.1:5000" }
```

`db`/`engine` are `false` when the check fails (the service still runs — the
envelope can be served from the fallback language list).

### `GET /translator/v1/sdui/envelope.json`

The DivKit envelope (02). Baked data: language rows (from `languages` table;
fallback to the builtin list below when the table is empty / DB down), default
target `LANG_DEFAULT_TARGET`, last-translation defaults for `to`/`to_name`
(latest history row, if any), history rows (last 10), initial result hint.

Fallback builtin language list (code, name): `en English, ru Russian,
uk Ukrainian, es Spanish, de German, fr French, it Italian`.

### `GET /translator/v1/sdui/patch/translate.json?from=&to=&q=`

The card's translate round-trip (02 §4). Query params: `from` (code or
`auto`), `to` (code), `q` (the source text, URL-last — see below), optional
`engine` (see below). Runs the same pipeline as `POST /api/translate` and
answers **always 200** with a
variable-setting patch: success → `result_text` / `result_meta` /
`detected_*` / `status` sets; failure → `result_text = "⚠ <code>: <message>"`.

`q` is parsed from the **raw** query string (everything after the first
`q=`), so a literal `&` inside the text survives. A `#` in the text never
reaches the server (browser cuts it as a fragment) — the translation is then
wrong/truncated; accepted v1 limitation (02 §Degradations).

### `GET /translator/v1/sdui/patch/favorite.json?id=<row_id>`

Toggles `favorite` on a translation row (04); the patch sets `result_fav` to
`"1"`/`"0"`. Unknown/empty id → no-op patch. `id` rides an expression URL
(`?id=@{result_id}`) like the translate route.

### `GET /translator/v1/sdui/patch/latest.json`

Variable-setting patch for the **most recent** translation (`result_*`,
`detected_*`, `status`); idempotent hint-clearing patch when no rows exist.
For clients that want a refresh without translating.

### `POST /translator/v1/api/translate`

Body: any JSON object (DivKit sends **all card variables**); the route reads
three fields and ignores everything else:

| field | type | rules |
|-------|------|-------|
| `source_text` | string | required, 1..5000 chars after trim |
| `from` | string | language code or `auto` (default `auto`) |
| `to` | string | language code (required; `auto` rejected) |
| `engine` | string | optional: `libretranslate` (default) or `google-gtx`; unknown → 400 `bad_engine` |

Engines: `libretranslate` — the local VDS engine (05). `google-gtx` —
Google's unofficial `translate.googleapis.com/translate_a/single?client=gtx`
endpoint (no key, plain JSON). gtx resolves `auto` itself (its response
reports detection), so its engine call happens before the cache-key/flip
logic; cache keys are engine-scoped (libretranslate keeps the legacy key, so
old rows still hit). Unofficial endpoint: no SLA, may rate-limit (429 →
`engine_error`).

Processing: trim → validate → resolve `auto` via engine detect (so the cache
key is stable regardless of `auto`) → cache lookup by `cache_key` → engine
translate on miss → persist row → respond. This route is for non-DivKit
clients, tests and debugging — the card itself uses the patch route above
(the web renderer submits empty bodies).

```json
{
  "status": "ok",
  "translation_id": 42,
  "translated_text": "Привет, мир",
  "detected_lang": "en",
  "source_lang": "en",
  "target_lang": "ru",
  "from_cache": false,
  "duration_ms": 310,
  "alternatives": ["Здравствуй, мир"],
  "target_flipped": false
}
```

`source_lang` is the *resolved* source (never `auto`). The card ignores this
body (DivKit discards it) — it exists for non-DivKit clients, tests and
debugging; the card's UI refresh comes from `patch/latest.json`.

### `GET /translator/v1/api/languages`

```json
{ "status": "ok", "languages": [ { "code": "en", "name": "English", "targets": ["ru", "es", "..."] } ] }
```

Served from the `languages` table (empty table ⇒ builtin fallback list, marked
`"source": "fallback"`).

### `POST /translator/v1/api/languages/refresh`

Pulls `GET {engine}/languages`, upserts the `languages` table, returns the new
count. Called by the operator after changing the engine's loaded set:

```json
{ "status": "ok", "languages": 7 }
```

### `GET /translator/v1/api/history?limit=10&favorite=0|1`

Latest translations, newest first, `limit` clamped to 1..50. `favorite=1`
returns starred rows instead (excluded by default):

```json
{ "status": "ok", "items": [ {
    "id": 42, "created_at": "2026-11-22T18:03:11Z",
    "source_lang": "en", "target_lang": "ru",
    "source_text": "hello world", "translated_text": "Привет, мир",
    "detected_lang": "en", "from_cache": false, "duration_ms": 310,
    "engine": "libretranslate", "origin_url": null,
    "alternatives": [] } ] }
```

### `POST /translator/v1/api/favorite`

JSON twin of `patch/favorite.json` for non-DivKit clients (translator-ext).
Body `{"id": <row>}`; toggles the flag and returns the new state:

```json
{ "status": "ok", "id": 42, "favorite": true }
```

### `POST /translator/v1/api/captures`

Stores a translation made on translate.google.com and captured by the
`translator-ext` capture content script (see `translator-ext/README.md`). No engine is
involved — the pair is already translated. Rows are written with
`engine = "google-web"` and appear in `/api/history` like any other.

| field | type | rules |
|-------|------|-------|
| `source_text` | string | required, 1..60000 chars after trim |
| `translated_text` | string | required, 1..60000 chars after trim |
| `source_lang` | string | language code or `auto` (default `auto`) |
| `target_lang` | string | language code (required) |
| `origin_url` | string | optional, truncated to 512 chars |

The `cache_key` is `sha256(text, source, target, "google-web")` — separate
from the LibreTranslate key so the same phrase can exist in both engines.
Re-posting an identical pair returns the existing row with
`"duplicate": true` instead of inserting.

```json
{ "status": "ok", "translation_id": 57, "duplicate": false }
```

## Concurrency & identity

Single user, local machine. "Latest" (`patch/latest.json`) = highest `id`.
The submit→patch pair is two sequential HTTP calls from the card; the PATCH
renders whatever completed last — with one user this is the translation just
made. Multi-user safety would require a session key in the patch URL (out of
scope for v1, noted in 01).
