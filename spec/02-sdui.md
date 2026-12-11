# 02 — SDUI envelope & live-patch protocol

The UI is one DivKit **envelope** (web renderer 33.x, schema v2). This document
specifies it completely: shell fields, variables, the block tree, every action,
the patch documents, and theming. A re-implementation must emit JSON matching
these rules (byte-equivalence is not required, structural equivalence is).

## Envelope shell

```json
{
  "envelopeVersion": 1,
  "remoteId": "translator",
  "name": "Translate",
  "netAllowlist": [
    { "urlPrefix": "http://127.0.0.1:8787/", "methods": ["GET", "POST"] }
  ],
  "card": { "log_id": "translator", "variables": [ … ], "states": [ … ] }
}
```

- `urlPrefix` has no port flexibility: it is baked from the backend origin
  (01 §Configuration). Changing the backend port requires regenerating the
  envelope.
- The card has a single state (`state_id: 0`); all dynamics come from
  variables, expressions and patches.

## DivKit schema-v2 rules the envelope relies on (all verified on web 33.11)

Hard requirements / renderer facts — violating the first four renders nothing
or silently inert UI; the rest are load-bearing workarounds:

- containers take `items` (never `children`);
- actions other than `open_url` are wrapped: `{ "typed": { "type": … } }`,
  including inside `on_success_actions` / `on_fail_actions` /
  `on_applied_actions`;
- inputs need `text_variable`, `accessibility.description`; optional
  `keyboard_type`, `hint_text`;
- string conversion in expressions is `toString(x)` (not `string(x)`);
- **`submit` bodies are always `{}`** — the web renderer collects the POST
  body from the container's component-context variables and that map is
  empty in practice (even the ext repo's notes fixture posts an empty body);
- **`download` action URLs resolve `@{…}` expressions** — this is the ONLY
  channel that carries card state to the server (see §4);
- **patch `changes` that swap container items apply exactly once per mount**
  (`replaceWith` invalidates the container's registry entry; the second patch
  logs "Skipping transactional, child is not found or broken" and fires
  `on_fail_actions`). Patches whose `changes` is an **empty array** and that
  only use `on_applied_actions` to set variables are stable indefinitely —
  v1 uses exactly that shape;
- enum-typed properties (e.g. `visibility`) are NOT set from expressions, and
  `state_id` on a `state` div does not evaluate expressions either — dynamic
  show/hide uses `state_id_variable`: the named card variable's **string
  value** selects the state whose `state_id` equals it;
- `keyboard_type: "single_line_text"` renders a real `<input>`;
  `"multi_line_text"` renders a contenteditable span that does not register
  its value — use single_line (v1).

## Card variables

| name | type | initial | meaning |
|------|------|---------|---------|
| `source_text` | string | `""` | text being translated (bound to the input) |
| `from` | string | `"auto"` | source language code, or `auto` = detect |
| `from_name` | string | `"Detect language"` | display name of `from` |
| `to` | string | `LANG_DEFAULT_TARGET`, else last history row's target | target language code |
| `to_name` | string | matching display name (baked) | |
| `detected_code` | string | = initial `to` code | last detection; swap-from-auto fallback (must stay a valid code, never `auto`) |
| `detected_name` | string | matching display name | |
| `tmp_code`, `tmp_name` | string | `""` | swap temporaries |
| `sheet` | string | `"none"` | `"from"` / `"to"` / `"none"` — open language sheet |
| `status` | string | `""` | `busy` / `error` / `""` — inline status line |
| `result_text` | string | `""` | translated text (server-written via patch) |
| `result_meta` | string | `""` | "English → Russian · detected: English · 129 ms" (server-written) |
| `result_alt1..5` | string | `""` | engine alternative translations; each renders a clickable row (`• <alt>`, hidden when empty) — tap swaps direction (guarded: `from` stays `auto` in detect mode) and re-translates |
| `result_id` | string | `""` | row id of the shown translation (server-written; drives the star) |
| `result_fav` | string | `"0"` | `"1"` when the shown row is a favorite |
| `bar_mode` | string | `"auto"` | `"auto"` hides ⇄ + to-chip (detect mode); written by sheet rows / swap / use-as-source / history rows |
| `list_mode` | string | `"all"` | `"all"` shows History, `"fav"` shows Favorites (header ★ toggle) |

Display names are kept as their own variables because DivKit expressions have
no lookup/map construct; every writer of `from`/`to` must write the matching
`*_name` in the same action list (see swap, sheet rows, history rows).

## Block tree (top → bottom, Google-Translate-like vertical layout)

Root: `container` `id=translator-root`, `width: match_parent`,
`height: wrap_content`, paddings 10/8/16, background = page color (§Theming).

### 1. Language bar — `container id=lang-bar`, `orientation: horizontal`,
`content_alignment_horizontal: center` (the trio sits mid-row)

| item | spec |
|------|------|
| from-chip | `text`, `text: @{from_name}`, max_lines 1, tappable → actions: `set_variable sheet = @{sheet == 'from' ? 'none' : 'from'}` |
| swap | `text`, `text: "⇄"`, margins 8 each side, tappable → swap sequence (below) + `bar_mode='manual'` |
| to-chip | `text`, `text: @{to_name}`, tappable → `set_variable sheet = @{sheet == 'to' ? 'none' : 'to'}` |
| Translate | compact primary button (paddings 8/14, radius 8, wrap_content, margins left 12) — same download action as §4; always visible, also in auto mode |

**Same-language guard** (sheet rows, two-language engines only): the from-row
and to-row of language X write the OTHER select through a guarded expression —
picking X in the from-sheet when `to == X` flips `to` to the other language
(code + name), and vice versa. Baked per row when `len(languages) == 2`; with
3+ languages the rows fall back to non-flipping guards.

**Detect mode** hides swap and to-chip: both are wrapped in `state` divs
(`state_id_variable: "bar_mode"`; states `"auto"` = zero spacer, `"manual"` =
the real item). `bar_mode` starts `"auto"`, is written by sheet rows (from-row
picks set `manual`/`auto`, to-row picks keep the mode), swap, use-as-source,
history rows (all set `manual`) — and the server never writes it.

Swap sequence (six `set_variable` actions; correct whether the renderer
evaluates expressions eagerly per tap or sequentially per action). If
`from == "auto"` the swap targets the language **detected** last (swapping
`auto` into `to` would be invalid):

```
tmp_code = @{from == 'auto' ? detected_code : from}
tmp_name = @{from == 'auto' ? detected_name : from_name}
from = @{to}   from_name = @{to_name}
to = @{tmp_code}   to_name = @{tmp_name}
```

### 2. Language sheet — `state` div driven by `state_id_variable`

```json
{ "type": "state", "id": "lang-sheet-state", "state_id": "none", "state_id_variable": "sheet",
  "states": [
    { "state_id": "none", "div": { zero-size spacer container } },
    { "state_id": "from", "div": { container id=lang-sheet, …rows… } },
    { "state_id": "to",   "div": { container id=lang-sheet, …rows… } }
  ] }
```

The `id` prop on the `state` div is required by the web renderer (it logs
`Missing "id" prop for div "state"` and skips state switching without it).

The `sheet` variable's string value picks the state (`none` = hidden). The
from/to states render the **same** sheet block — the rows are context-generic
(they read `sheet` in their own expressions to decide what to set). Sheet
container: `background: sheet color`, corner radius 10, margins 8, options:

| row | actions |
|-----|---------|
| "Detect language" (`code auto`) | `from='auto'`, `from_name='Detect language'`, `sheet='none'` (guarded: `from = @{sheet == 'from' ? 'auto' : from}`) |
| one row per language | when `sheet=='from'`: `from=<code>`, `from_name=<name>`; when `sheet=='to'`: `to=<code>`, `to_name=<name>`; then `sheet='none'` — implemented as guarded expressions, e.g. `from = @{sheet == 'from' ? 'en' : from}` |

Row highlight: row background is one baked expression per row combining the
theme ternary with the selection boolean
`(sheet == 'from' ? (from == '<code>') : (to == '<code>'))`.

Rows are baked from the `languages` table at envelope-generation time. The row
text is the language name, font 14, paddings 12/10, `width: match_parent`.

### 3. Source area — DIRECT children of the root container (flat)

A "✕" clear row (full width, right-aligned, `set_variable source_text = ''`)
on the CARD's top-right, then the `input` (`text_variable: source_text`,
`keyboard_type: "multi_line_text"` — its contenteditable updates the bound
variable fine; only submit bodies are dead, `hint_text: "Enter text…"`,
`text_color`/`focused_text_color` = themed on_surface so dark mode shows
light text), then the status line. The Translate button lives in the lang
bar (§1).

The contenteditable's browser focus outline is a **host-page CSS concern**
(the preview kills it via `#card-host [contenteditable]:focus { outline:
none; }`; the ext host shows the default outline).

**Enter-to-translate** (Enter = translate anywhere in the card except
buttons/chips, Shift+Enter = newline) is a **host-page feature, not envelope
data** — DivKit has no key handlers. The web preview implements it
(`web/src/main.ts`, capture-phase keydown with stopImmediatePropagation so
DivKit's own newline handler never sees plain Enter); the ext side panel does
not have it (would need host code). Documented v1 limitation.

### 4. Translate button — `text`, full width

`text: "Translate"`, white on primary color, corner radius 10, paddings 12,
`alignment_horizontal: center`, margins top 10, font 15, weight medium.
Actions, in order:

```json
[
  { "typed": { "type": "set_variable", "variable_name": "status",
               "value": { "type": "string", "value": "busy" } } },
  { "typed": {
      "type": "download",
      "url": "@{'http://127.0.0.1:8787/translator/v1/sdui/patch/translate.json?from=' + from + '&to=' + to + '&q=' + source_text}",
      "on_success_actions": [ { "typed": { "type": "set_variable", "variable_name": "status",
                                           "value": { "type": "string", "value": "" } } } ],
      "on_fail_actions":     [ { "typed": { "type": "set_variable", "variable_name": "status",
                                           "value": { "type": "string", "value": "error" } } } ] } }
]
```

The URL expression IS the transport: submit bodies are always empty on this
renderer, so the text rides the query string. `q` goes **last**; the server
parses it from the raw query string (everything after the first `q=`), so a
literal `&` inside the text survives. A `#` in the text truncates the URL
client-side (fragment) and `%`-sequences may decode — a documented v1
limitation (native renderers with url-encoding don't have it).

**Keyboard-following smart target**: when `from=auto` and the detected
language equals the current target, the server flips the target to the only
other loaded language (works because the engine loads exactly en+ru — the
"typing Russian → translate to English and back" flow needs no manual chip
changes). The translate patch then also sets `to`/`to_name` so the chip
follows. With 3+ languages loaded this flip is disabled (ambiguous) and the
request errors with `same_language` instead.

The status line under the button:
`text: @{status == 'busy' ? 'Translating…' : status == 'error' ? '⚠ Translation failed — backend or engine unreachable' : ''}`
(font 12, muted; always present, empty when idle).

### 5. To-block — `container id=result-block` (Google's "result card")

White surface card, corner radius 12, paddings 14, margins top 12. Items are
**expression-driven and never replaced** (patch item swaps break after first
use — §DivKit rules):

| item | text |
|------|------|
| result text | `@{result_text == '' ? 'Translation appears here' : result_text}` — font 17, on_surface |
| alternative slots ×5 | `@{result_altN == '' ? '' : '• ' + result_altN}` — font 13, on_surface; tap = the alt-click round-trip (see variables table) |
| meta line | `@{result_meta}` — font 12, muted, top 4 |
| actions row (horizontal, top 10) | left: "↺ Use as source" (font 13, primary; sets `source_text=@{result_text}`, swaps from/to via detected_*). right: star `@{result_id == '' ? '' : (result_fav == '1' ? '★ Favorite' : '☆ Favorite')}` (amber, right-aligned) with a `download` action `…/patch/favorite.json?id=@{result_id}` that toggles the DB flag and patches `result_fav` |

### 6. History ↔ Favorites — header row + baked lists

A horizontal header row: left, the list title
`@{list_mode == 'all' ? 'History' : 'Favorites'}` (bold, muted); right, the
toggle `@{list_mode == 'all' ? '★ Favorites' : '← History'}` (primary,
right-aligned; flips `list_mode`). Below, a `state` div
(`state_id_variable: "list_mode"`, `id: list-state`) with two baked lists:
`all` → `history-block` (rows where `favorite = 0`), `fav` →
`favorites-block` (rows where `favorite = 1`, else "Nothing starred yet"),
last 10 each. Each row is a `tappable container`
(actions load it into the form with baked literals: `source_text`,
`from`/`from_name`, `to`/`to_name`, `bar_mode='manual'`, `sheet='none'`,
`status=''`) containing:

- `text` — source text, first line clipped to 60 chars + "…" (server-side),
  font 14, max_lines 1;
- `text` — `"<from> → <to> · <relative time>"`, font 12, muted.

Both lists are **static per delivery**: in the ext host the envelope is a
bundled file, so rows refresh when the envelope is re-dropped
(`tools/sync-envelope.sh` + rebuild). The web preview shows fresh rows on
reload. In-card list refresh would need patch item swaps (broken after first
use) or variable-driven rows (fixed N) — revisit if it matters.

## Patch documents (`download` responses)

v1 patch shape (all patches, both routes):

```json
{
  "patch": {
    "mode": "transactional",
    "changes": [],
    "on_applied_actions": [
      { "typed": { "type": "set_variable", "variable_name": "result_text",
                   "value": { "type": "string", "value": "Я люблю программировать поздно ночью" } } },
      { "typed": { "type": "set_variable", "variable_name": "result_meta",
                   "value": { "type": "string", "value": "English → Russian · detected: English · 129 ms" } } },
      { "typed": { "type": "set_variable", "variable_name": "detected_code",
                   "value": { "type": "string", "value": "en" } } },
      { "typed": { "type": "set_variable", "variable_name": "detected_name",
                   "value": { "type": "string", "value": "English" } } },
      { "typed": { "type": "set_variable", "variable_name": "status",
                   "value": { "type": "string", "value": "" } } }
    ]
  }
}
```

- `changes` MUST be present and an array (an absent/invalid array makes the
  whole document invalid and fires the `download` action's `on_fail`);
  it is empty in v1 — item swaps are unusable (registry invalidation).
- `on_applied_actions` is the server→client variable channel; it runs after
  the (empty) apply. Error patches set `result_text` to `"⚠ <code>: <message>"`
  and clear `result_meta`.
- Served as `application/json; charset=utf-8`, `Cache-Control: no-store`.

Routes:

| route | when | contents |
|-------|------|----------|
| `GET /translator/v1/sdui/patch/translate.json?from=&to=&q=` | Translate tap | translates (03), then variable sets for the new row (or the error patch; always HTTP 200) |
| `GET /translator/v1/sdui/patch/latest.json` | any client wanting a refresh | variable sets for the most recent row; idempotent hint-clearing patch when no rows |

## Theming

The ext host provides a DivKit **global** `theme` (`'light' | 'dark'`), shared
by every mounted card; the web preview mirrors it. Colors are expressions:

| role | expression pattern |
|------|--------------------|
| surface (cards) | `@{theme == 'dark' ? '#1E1F22' : '#FFFFFF'}` |
| page/backdrop | `@{theme == 'dark' ? '#141517' : '#F1F3F4'}` |
| on_surface (main text) | `@{theme == 'dark' ? '#E3E5E7' : '#202124'}` |
| muted | `@{theme == 'dark' ? '#9AA0A6' : '#5F6368'}` |
| primary (button) | `#2563EB` (both themes; white text) |
| sheet | dark `#26272B` / light `#FFFFFF`; selected row `#2A2B2F` / `#E8F0FE` |

Blocks sit on `page`; from-area and to-card stacked vertically — **to-block
under from-block**, full width (the Google two-block look).

## Degradations & known limits (accepted for v1)

- single-line input only (web renderer; native renderers may use multi_line);
- `#` / `%` inside the source text can truncate or mangle the translate URL
  (no url-encode in expressions); the server answers an error patch;
- no clipboard-copy action in the web renderer (no copy button);
- history rows refresh only on envelope re-delivery (see §6);
- after a **failed** download the card keeps its state; the status line
  explains;
- user text containing `@{` is neutralized for display with a word-joiner
  (`@\u2060{`) so DivKit does not parse it as an expression.
