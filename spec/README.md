# lang — spec index

**lang** is a translator: a Server-Driven-UI (SDUI) component that plugs into the
`ext` Chrome-extension host (`../../ext/web-ext`) as a side-panel tab, backed by a
small HTTP service (`back/`) that talks to a LibreTranslate engine and stores
history in MySQL.

The project is **spec-first**: everything needed to re-implement it in any
language lives in `spec/`. The code in `back/` and `web/` is a reference
implementation of these documents — when code and spec disagree, the spec wins
and the code is a bug (or the spec is deliberately versioned, see below).

Local-only by design: nothing is deployed off this machine; the backend binds
`127.0.0.1`, the extension host already whitelists that origin.

## Reading order

| # | Document | Covers |
|---|----------|--------|
| 1 | [01-architecture.md](01-architecture.md) | Components, ports, data flows, invariants |
| 2 | [02-sdui.md](02-sdui.md) | The DivKit envelope: UI tree, variables, actions, live-patch protocol |
| 3 | [03-api.md](03-api.md) | Backend HTTP API (also as [openapi.yaml](openapi.yaml)) |
| 4 | [04-database.md](04-database.md) | MySQL schema, DDL, semantics |
| 5 | [05-engine.md](05-engine.md) | LibreTranslate integration (local Docker or hosted API) |

## Fixed identifiers

These names are part of the contract; a re-implementation must use the same
values or the host / tooling breaks:

| What | Value |
|------|-------|
| project / repo id | `lang` |
| remoteId (envelope) | `translator` |
| tab display name | `Translate` |
| backend origin | `http://127.0.0.1:8787` |
| API + envelope URL prefix | `/translator/v1/` |
| DivKit envelope format | web renderer 33.x = **schema v2** |
| MySQL database | `cs99850_lang` |

Port 8787 is not arbitrary: the ext host's `host_permissions` already contains
`http://127.0.0.1:8787/*`, so the sandboxed service-worker fetch works with zero
host changes.

## Porting checklist (to another language)

Re-implementing the app = re-implementing the documents above, in this order:

1. **Database** (04) — run the DDL, get the same tables/columns/semantics.
2. **Engine client** (05) — HTTP calls to LibreTranslate with the same payloads,
   error mapping and cache-key formula.
3. **API** (03) — same routes, methods, status codes and JSON field names
   (`openapi.yaml` is the machine-readable contract).
4. **Envelope + patch builders** (02) — the JSON generators: envelope skeleton,
   language sheet rows, result-block patch, history rows. The output must be
   byte-equivalent modulo baked data (languages list, history).
5. **Delivery** (01 §Delivery) — serve the envelope over HTTP and drop it into
   `ext/web-ext/remotes/translator/envelope.json`.

The frontend needs no porting: it *is* data (the envelope). Any platform with a
DivKit renderer (web, iOS, Android) displays the same JSON; on non-DivKit
clients, render `02-sdui.md`'s UI tree by hand — the layout is specified
block-by-block.

## Versioning

`/translator/v1/` is the API surface version (path segment). Breaking changes
bump it to `v2` and leave `v1` mountable side-by-side. The envelope's
`envelopeVersion` stays `1` (host contract).
