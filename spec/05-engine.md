# 05 — LibreTranslate engine integration

The translation engine is [LibreTranslate](https://docs.libretranslate.com).
The backend speaks plain HTTP to it — the engine is always behind
`LIBRETRANSLATE_URL`, whether that is a local container or the hosted API.

## Endpoints used

| engine route | method | lang back caller |
|--------------|--------|------------------|
| `/translate` | POST | translate pipeline (03) |
| `/detect` | POST | translate pipeline — resolves `from=auto` BEFORE the cache lookup so the key is stable |
| `/languages` | GET | `POST /translator/v1/api/languages/refresh`, healthz |

### POST `{engine}/translate`

Request (engine contract):

```json
{ "q": "hello world", "source": "auto", "target": "ru", "format": "text", "alternatives": 3, "api_key": "" }
```

- `source` is passed through (`auto` allowed);
- `api_key` included only when `LIBRETRANSLATE_API_KEY` is set;
- `alternatives: 3` — the engine's closest cousin of Google's synonyms
  (alternative translations of the whole input). Local engine ⇒ free, no
  quota; the hosted API counts it as one request;
- timeout `LANG_ENGINE_TIMEOUT` (default 30 s).

Response mapping:

| engine field | lang back field |
|--------------|-----------------|
| `translatedText` | `translated_text` |
| `detectedLanguage.language` | `detected_lang`, and `source_lang` when request `from=auto` |
| `alternatives[]` | `result_alts` in the patch (comma-joined, capped at 5; not persisted — cache hits lose them) |
| `detectedLanguage.confidence` | logged, not stored (v1) |

Per-word dictionary/synonyms (Google's "words" block) have **no
LibreTranslate endpoint** — not buildable against this engine.

### GET `{engine}/languages`

Returns `[{ code, name, targets }]`; upserted into `languages` verbatim
(`targets` stored as JSON text). The **engine's loaded set is the truth** for
what the sheet shows: with the local container started `--load-only
en,ru,uk,es,de,fr,it` the list is those seven and `en` targets the other six.

## Failure policy

| condition | mapped error |
|-----------|--------------|
| connect error / timeout | `502 engine_error` ("engine unreachable") |
| non-200 | `502 engine_error` (engine status + body excerpt, ≤ 200 chars) |
| 200 but missing/invalid `translatedText` | `502 engine_error` ("invalid engine payload") |

The card surfaces failures as its status line (02 §status line); the operator
checks `GET /healthz` (`engine: false`).

## Running the engine locally (Docker)

The public instance `libretranslate.com` sits behind an API key (anonymous API
calls get 403 — verified 2026-11-22; the public mirrors are dead or equally
blocked). The free local route is the official image. Requests are still plain
HTTP — same API, different base URL.

```bash
docker run -d --name libretranslate --restart unless-stopped \
  -p 127.0.0.1:15000:5000 \
  libretranslate/libretranslate:latest \
  --load-only en,ru --disable-web-ui
```

- binds loopback only; no API key needed (`--api-keys false` default);
- **host port 15000, not 5000**: macOS AirPlay Receiver (ControlCenter)
  squats `*:5000` — when Docker is down, it silently answers HTTP 403
  (Server: AirTunes) and the backend reports `engine status 403`; 15000
  avoids the clash. If the container was built up with models installed
  into its overlay, `docker commit` them to an image before recreating;
- v1.9.x image; tag pinning is a porting decision, not part of the contract.

### Model downloads on a throttled network (this machine's reality)

Argos models come from `argos-net.com` (package index:
`raw.githubusercontent.com/argosopentech/argospm-index/main/index.json`).
From this network **every connection to argos-net.com gets a ~19 KB burst,
then trickles at ~300 B/s** — a plain 195 MB model would take days. The
workaround is `tools/segdl.py`: a segmented downloader (16 KB ranges, 32
parallel short-lived connections, resumable via a `.chunks` sidecar) that
pulls ~2 MB/s. Then install the models into the container and restart:

```bash
back/.venv/bin/pip install requests   # if needed
tools/segdl.py https://argos-net.com/v1/translate-en_ru-1_9.argosmodel /tmp/en_ru.argosmodel
tools/segdl.py https://argos-net.com/v1/translate-ru_en-1_9.argosmodel /tmp/ru_en.argosmodel
docker cp /tmp/en_ru.argosmodel libretranslate:/tmp/ && docker cp /tmp/ru_en.argosmodel libretranslate:/tmp/
docker exec libretranslate /app/venv/bin/python -c \
  "import argostranslate.package as p; p.install_from_path('/tmp/en_ru.argosmodel'); p.install_from_path('/tmp/ru_en.argosmodel')"
docker restart libretranslate
```

Notes: models live in the container's overlay (lost on `docker rm` — re-run
the install; `--restart unless-stopped` survives reboots). A named volume
naively mounted is root-owned and breaks the boot (PermissionError). To add
languages: download their `.argosmodel` pairs (codes from the index above),
install, restart, then `POST /translator/v1/api/languages/refresh` and
re-drop the envelope (01 §Delivery).

## Using the hosted API instead

Set `LIBRETRANSLATE_URL=https://libretranslate.com` and
`LIBRETRANSLATE_API_KEY=<key>` in `back/.env` — nothing else changes; the key
rides along on every engine call (sent to the engine only, never echoed by lang
back's own API). Note the envelope does not change: the card still talks to
lang back on 8787.
