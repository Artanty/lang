# translator-ext

Personal, unpublished MV3 extension combining:

- **Side panel translator** (React + Vite + `@crxjs/vite-plugin`) — feature
  parity with the DivKit translator tab in `ext`: language pickers with
  detect mode, smart swap, alternatives, use-as-source, favorites,
  history/favorites lists (LibreTranslate and google-web captures together).
  Talks JSON directly to the lang backend (`/api/translate`, `/api/languages`,
  `/api/history`, `/api/favorite`).
- **GT Capture content script** (`src/capture.content.ts`) — observes
  translate.google.com and saves pairs via `/api/captures`
  (engine `google-web`, deduped). Ported from the old no-build `capture-ext/`.

Settings (panel footer, `chrome.storage.local`): capture on/off + backend URL
(default `http://127.0.0.1:8787`), shared with the content script.

## Build & install

```bash
cd translator-ext && npm install && npm run build
```

Chrome → `chrome://extensions` → Developer mode → *Load unpacked* → select
`dist/`. The toolbar icon opens the side panel.

## Replaces

`capture-ext/` (its popup's capture toggle now lives in the panel's settings
footer). When the Google page's DOM drifts, fix `SELECTORS` at the top of
`src/capture.content.ts` first.
