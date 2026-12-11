# lang — SDUI translator

A translator that plugs into the `ext` Chrome-extension host as a side-panel
tab. The UI is **server-driven**: one DivKit JSON envelope (pure data, no code)
rendered by the host; a live `download`-patch channel streams results back
into the card. Backend talks to a LibreTranslate engine and stores history in
MySQL.

**Spec-first**: `spec/` is the source of truth — start at
[spec/README.md](spec/README.md) (architecture, envelope, API, DB, engine,
porting checklist). Code in `back/` (Python/Flask) and `web/` (envelope
preview page) is the reference implementation.

## Layout

```
spec/      specifications (the app, language-independent)
back/      Flask service on 127.0.0.1:8787 — envelope, patch, API, MySQL, engine proxy
web/       browser preview of the same envelope (same DivKit version as ext)
tools/     sync-envelope.sh — drop the envelope into ../ext as a tab
```

## Run it (local machine)

```bash
# 1. engine — local LibreTranslate (or point LIBRETRANSLATE_URL at a hosted API + key)
docker run -d --name libretranslate --restart unless-stopped -p 127.0.0.1:15000:5000 \
    libretranslate/libretranslate:latest --load-only en,ru --disable-web-ui
# first boot downloads models — on this network argos-net.com is throttled to ~300 B/s,
# so models come via the segmented downloader instead (spec/05-engine.md §Model downloads)

# 2. backend (config in back/.env, see back/.env.example)
cd back && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python app.py --init-db     # idempotent schema (spec/04)
.venv/bin/python app.py               # http://127.0.0.1:8787

# 3. languages from the engine into the cache table (repeat when the engine set changes)
curl -X POST http://127.0.0.1:8787/translator/v1/api/languages/refresh

# 4. preview in a browser
cd web && npm install && npm run build   # then open http://127.0.0.1:8787/

# 5. ext tab
tools/sync-envelope.sh                   # writes ../ext/web-ext/remotes/translator/envelope.json
(cd ../ext/web-ext && npm run build)     # compose validates + bundles; reload the extension
```

First engine boot downloads translation models — watch `docker logs -f
libretranslate` until the gunicorn banner settles (a couple of minutes).
