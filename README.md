# lang

Personal translator: Google's unofficial gtx endpoint as the engine, history
and favorites in MySQL, a React web app that doubles as a native-federation
remote for [ext](../ext)'s side-panel host.

## Layout

- `back/` — Flask API on 127.0.0.1:8787
  - `gtx.py` — the gtx client (curl_cffi w/ Chrome TLS impersonation; plain
    python-requests gets 429-fingerprinted)
  - `app.py` — translate / languages / history / favorite / delete, topics
    (`/translator/v1/api/topics`, a word may sit in several) and images
    (`/translator/v1/api/images`) + `--init-db`; serves `web-react/dist` at `/`
  - `features/` — vendored backend-slots loader + the `openapi` feature
    (`FEAT_OPENAPI_SLOT=route` in `.env` → `/openapi.json`,
    `/openapi/validate`; docstrings document the routes)
  - `sql/schema.sql` — MySQL 5.7 DDL. Images are stored here as blobs (the
    deploy has no disk), so `--init-db` is what creates their tables
- `web/` — React remote. `npm run build` → standalone `dist/` for the
  browser preview at `http://127.0.0.1:8787/`. In ext, the SAME
  `src/` is bundled by ext's own build with react externalized to the
  shared lane (one react instance across all remotes). `src/Images.jsx` is
  the paste-to-attach component used by the result card, the word editor
  and an opened topic.
- `build/` — githooklib seat (local `file:` dep). A commit message
  containing `-d;` runs the copy handler: `web-react/src` is mirrored into
  `../ext/web-ext/remotes-dev/lang/src` (that repo commits it on its own
  cadence), plus the usual version bump + tag.

History lives on `legacy/divkit-translator` — the full DivKit/SDUI +
LibreTranslate + capture-extension era.

## Run

```
cd back && .venv/bin/python app.py        # API + web preview on :8787
cd web && npm install && npm run build    # (re)build the preview
```

In ext: `cd ../ext/web-ext && npm run build`, load `dist/` unpacked —
the "lang" tab in the side panel talks to the running backend
(manifest `host_permissions` already whitelists 127.0.0.1:8787).

## Topics and images

- **Topics** group words that came from the same game, film, song... The
  **Topics** tab creates and names them; the label icon on a history row
  ticks/unticks that word's topics, or adds a new topic inline. A word can
  sit in several topics. Inside an opened topic, ✕ removes the word from the
  topic only — the word itself stays in history.
- **Images**: click the dashed box (on the translation result, in a word's
  editor, or on an opened topic) and press ⌘V / Ctrl+V. The clipboard image
  is downscaled to ≤1280 px and re-encoded as JPEG in the browser before
  upload; the back caps a stored image at 1 MB.
