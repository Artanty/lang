# 01 — architecture

## Components

```
┌────────────────────────────┐
│ ext host (Chrome MV3)      │  ../../ext/web-ext — unchanged host code
│ side panel, tab "Translate"│
│ renders DivKit envelopes   │
└───────────┬────────────────┘
            │ ① static envelope drop (build time)
            │    ext/web-ext/remotes/translator/envelope.json
            │ ② sandboxed HTTP (service worker, netAllowlist + host_permissions)
            ▼
┌────────────────────────────┐        ┌──────────────────────────┐
│ lang back (Flask)          │  ③     │ LibreTranslate engine    │
│ 127.0.0.1:8787             │───────▶│ 127.0.0.1:5000 (Docker)  │
│ /translator/v1/…           │  HTTP  │ or hosted API + key      │
└───────────┬────────────────┘        └──────────────────────────┘
            │ ④ pymysql (3306, remote)
            ▼
┌────────────────────────────┐
│ MySQL 5.7 (cs99850_lang)   │  languages cache + translation history
└────────────────────────────┘

┌────────────────────────────┐
│ web preview (browser tab)  │  lang/web — same envelope, same DivKit
│ http://127.0.0.1:8787/     │  renderer version, served by lang back
└────────────────────────────┘
```

## The SDUI loop (how a translation reaches the screen)

Two renderer facts shape everything (verified against
`@divkitframework/divkit` 33.11, see 02 §DivKit rules):

1. `submit` actions POST an **empty body** — variables never ride the request;
2. `download` action URLs **resolve `@{…}` expressions**, and the fetched
   patch document's `on_applied_actions` can set card variables.

So the whole round-trip is one `download`:

```
card tap "Translate"
  └─ set_variable status='busy'
  └─ download  GET /translator/v1/sdui/patch/translate.json?from=..&to=..&q=<text>   ②
       url built by an expression from card variables (the query IS the transport)
       backend: detect → cache lookup → LibreTranslate → INSERT history ③④
       backend answers with a patch: changes=[] + on_applied_actions
         [set result_text, result_meta, detected_*, status]
       renderer applies → expressions re-render the result card live
  └─ on_fail (non-200 / bad JSON): set_variable status='error'
```

The **envelope carries layout + interaction; the patch carries data through
variable sets**. Item-swap patches (`changes[].items`) are avoided: the
renderer's `replaceWith` invalidates the container registry after first use
(second patch fails with "child is not found or broken" — verified). The
envelope is static per delivery (baked languages + history); translations
render through variables, so they update without re-delivery.

## Delivery (envelope → ext tab)

1. Run `lang back` (port 8787).
2. `GET /translator/v1/sdui/envelope.json` → write the JSON body to
   `ext/web-ext/remotes/translator/envelope.json` (folder name MUST equal
   `remoteId`; `tools/sync-envelope.sh` does exactly this).
3. In `ext/web-ext`: `npm run build` — compose validates the envelope
   (contracts validator) and bundles it + registry entry; the tab appears in
   the side-panel nav on next extension reload.

The envelope's `netAllowlist` is `http://127.0.0.1:8787/` with
`GET, POST` — necessary (without it the sandbox blocks everything) and
sufficient for every route the card calls. `host_permissions` already contains
`http://127.0.0.1:8787/*`, so the host needs no manifest change.

The web preview fetches the same envelope URL at page load; no drop needed.

## Invariants

- The backend never serves executable code — every response under
  `/translator/v1/sdui/` is pure JSON data (CWS-legal by construction).
- The envelope contains no secrets, no `chrome.*` references, no origins
  outside the allowlist.
- The engine (LibreTranslate) is reachable **only** from the backend; the card
  never talks to it directly.
- MySQL is reachable **only** from the backend.
- All `/translator/v1/` responses carry `Access-Control-Allow-Origin: *`
  (parity with feat; the ext service worker doesn't need CORS, but browser
  tabs do).
- `cache_key` (see 04) is the single dedup identity of a translation; a cache
  hit serves the stored row and does NOT insert a new one.

## Ports and processes (local machine)

| Process | Bind | Start |
|---------|------|-------|
| LibreTranslate | 127.0.0.1:5000 | `docker run libretranslate/libretranslate` (see 05) |
| lang back | 127.0.0.1:8787 | `back/.venv/bin/python back/app.py` |
| web preview | served by lang back | `http://127.0.0.1:8787/` |

## Configuration (environment)

| Var | Default | Meaning |
|-----|---------|---------|
| `PORT` | `8787` | backend listen port (changing it breaks the ext allowlist — see 02) |
| `DB_HOST` / `DB_PORT` | `185.114.247.197` / `3306` | MySQL endpoint |
| `DB_DATABASE` / `DB_USERNAME` / `DB_PASSWORD` | `cs99850_lang` / … | MySQL auth |
| `LIBRETRANSLATE_URL` | `http://127.0.0.1:5000` | engine base URL |
| `LIBRETRANSLATE_API_KEY` | *(empty)* | sent as `api_key` when set (hosted API) |
| `LANG_DEFAULT_TARGET` | `ru` | baked default `to` language |
| `LANG_ENGINE_TIMEOUT` | `30` | per engine HTTP call, seconds |

Secrets live in `back/.env` (gitignored); `back/.env.example` documents the keys.
