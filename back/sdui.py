"""sdui — DivKit envelope + patch builders (spec/02-sdui.md).

Everything the user sees is generated here as pure JSON. Block ids
(translator-root, result-block, history-block, …) are the patch protocol's
keys — never rename without redeploying both envelope and patch side.
"""

import time

import pymysql

import db
from config import CONFIG

# themed() emits one expression per color role (spec/02 §Theming)


def _themed(light: str, dark: str) -> str:
    return f"@{{theme == 'dark' ? '{dark}' : '{light}'}}"


C_PAGE = _themed("#F1F3F4", "#141517")
C_SURF = _themed("#FFFFFF", "#1E1F22")
C_SHEET = _themed("#FFFFFF", "#26272B")
C_ONSURF = _themed("#202124", "#E3E5E7")
C_MUTED = _themed("#5F6368", "#9AA0A6")
C_PRIMARY = "#2563EB"
C_SEL_LIGHT, C_SEL_DARK = "#E8F0FE", "#2A2B2F"

MATCH = {"type": "match_parent"}

ORIGIN = CONFIG["BACKEND_ORIGIN"]
API_TRANSLATE = f"{ORIGIN}/translator/v1/api/translate"
PATCH_LATEST = f"{ORIGIN}/translator/v1/sdui/patch/latest.json"
# the translate round-trip rides the download action: the URL is built by an
# expression (the web renderer submits empty bodies, so the query IS the
# transport). q goes last so literal '&' inside the text survives the
# server's raw parsing; '#' fragments the URL client-side (v1 limitation)
TRANSLATE_PATCH_EXPR = (
    f"@{{'{ORIGIN}/translator/v1/sdui/patch/translate.json"
    f"?from=' + from + '&to=' + to + '&q=' + source_text}}"
)


def _disp(s: str) -> str:
    """Neutralize DivKit expression syntax in user-authored display text.

    A literal "@{" inside a text property would be parsed as an expression;
    the word-joiner keeps the glyphs but breaks the token. (Values written
    back via set_variable literals are safe without this.)
    """
    return s.replace("@{", "@\u2060{")


def _setvar(name: str, literal: str) -> dict:
    return {
        "typed": {
            "type": "set_variable",
            "variable_name": name,
            "value": {"type": "string", "value": literal},
        }
    }


def _setvar_expr(name: str, expr: str) -> dict:
    return {
        "typed": {
            "type": "set_variable",
            "variable_name": name,
            "value": {"type": "string", "value": expr},
        }
    }


def _text(text, *, size=14, color=C_ONSURF, weight=None, align=None,
          top=0, max_lines=None, actions=None):
    div = {
        "type": "text",
        "text": text,
        "font_size": size,
        "text_color": color,
        "width": MATCH,
    }
    if weight:
        div["font_weight"] = weight
    if align:
        div["alignment_horizontal"] = align
    if top:
        div["margins"] = {"top": top}
    if max_lines:
        div["max_lines"] = max_lines
    if actions:
        div["actions"] = actions
    return div


def _name_map(languages):
    return {l["code"]: l["name"] for l in languages}


# -- language sheet ----------------------------------------------------------


def _lang_row(code: str, name: str, *, auto_row: bool = False,
              other=None) -> dict:
    """One sheet row. `other` = (code, name) of the OTHER language when the
    engine loads exactly two — enables the same-language guard: picking X in
    the from-sheet flips to to OTHER if to was X (and vice versa)."""
    selected = (
        f"(sheet == 'from' ? (from == '{code}') : (to == '{code}'))"
        if not auto_row
        else "(sheet == 'from' ? (from == 'auto') : false)"
    )
    bg = (
        f"@{{theme == 'dark' ? ({selected} ? '{C_SEL_DARK}' : '{C_SHEET}') "
        f": ({selected} ? '{C_SEL_LIGHT}' : '{C_SHEET}')}}"
    )
    if auto_row:
        actions = [
            _setvar_expr("from", "@{sheet == 'from' ? 'auto' : from}"),
            _setvar_expr(
                "from_name", "@{sheet == 'from' ? 'Detect language' : from_name}"
            ),
            _setvar_expr(
                "bar_mode", "@{sheet == 'from' ? 'auto' : bar_mode}"
            ),
            _setvar("sheet", "none"),
        ]
    else:
        if other:
            o_code, o_name = other
            actions = [
                _setvar_expr(
                    "from",
                    f"@{{sheet == 'from' ? '{code}' : "
                    f"(sheet == 'to' ? ('{code}' == from ? '{o_code}' : from) : from)}}",
                ),
                _setvar_expr(
                    "from_name",
                    f"@{{sheet == 'from' ? '{name}' : "
                    f"(sheet == 'to' ? ('{code}' == from ? '{o_name}' : from_name) : from_name)}}",
                ),
                _setvar_expr(
                    "bar_mode", "@{sheet == 'from' ? 'manual' : bar_mode}"
                ),
                _setvar_expr(
                    "to",
                    f"@{{sheet == 'to' ? '{code}' : "
                    f"(sheet == 'from' ? ('{code}' == to ? '{o_code}' : to) : to)}}",
                ),
                _setvar_expr(
                    "to_name",
                    f"@{{sheet == 'to' ? '{name}' : "
                    f"(sheet == 'from' ? ('{code}' == to ? '{o_name}' : to_name) : to_name)}}",
                ),
                _setvar("sheet", "none"),
            ]
        else:
            actions = [
                _setvar_expr("from", f"@{{sheet == 'from' ? '{code}' : from}}"),
                _setvar_expr("from_name", f"@{{sheet == 'from' ? '{name}' : from_name}}"),
                _setvar_expr(
                    "bar_mode", "@{sheet == 'from' ? 'manual' : bar_mode}"
                ),
                _setvar_expr("to", f"@{{sheet == 'to' ? '{code}' : to}}"),
                _setvar_expr("to_name", f"@{{sheet == 'to' ? '{name}' : to_name}}"),
                _setvar("sheet", "none"),
            ]
    return {
        "type": "text",
        "text": name,
        "font_size": 14,
        "text_color": C_ONSURF,
        "width": MATCH,
        "paddings": {"left": 12, "right": 12, "top": 10, "bottom": 10},
        "background": [{"type": "solid", "color": bg}],
        "accessibility": {"description": f"Language {name}"},
        "actions": actions,
    }


def _sheet_block(languages) -> dict:
    other = None
    if len(languages) == 2:
        # same-language guard pair: picking one flips the other select
        other_map = {l["code"]: l for l in languages}
        other = other_map
    rows = [_lang_row("auto", "Detect language", auto_row=True)]
    for l in languages:
        o = None
        if other and len(other) == 2:
            o_code = next(c for c in other if c != l["code"])
            o = (o_code, other[o_code]["name"])
        rows.append(_lang_row(l["code"], l["name"], other=o))
    sheet = {
        "type": "container",
        "id": "lang-sheet",
        "orientation": "vertical",
        "width": MATCH,
        "background": [{"type": "solid", "color": C_SHEET}],
        "border": {"corner_radius": 10, "stroke": {"width": 1, "color": C_MUTED}},
        "margins": {"top": 8, "bottom": 8},
        "paddings": {"top": 4, "bottom": 4},
        "items": rows,
    }
    spacer = {
        "type": "container",
        "width": MATCH,
        "height": {"type": "fixed", "value": 0},
        "items": [],
    }
    # dynamic show/hide on the web renderer: `state_id_variable` names a card
    # variable whose string value selects the state (expressions in state_id
    # are NOT evaluated); rows are context-generic — they read `sheet`
    # themselves, so the from/to states render the same block
    return {
        "type": "state",
        "id": "lang-sheet-state",
        "width": MATCH,
        "state_id": "none",
        "state_id_variable": "sheet",
        "states": [
            {"state_id": "none", "div": spacer},
            {"state_id": "from", "div": sheet},
            {"state_id": "to", "div": sheet},
        ],
    }


# -- language bar ------------------------------------------------------------


def _chip(label_expr: str, sheet_name: str) -> dict:
    return {
        "type": "text",
        "text": label_expr,
        "font_size": 13,
        "font_weight": "medium",
        "text_color": C_ONSURF,
        "max_lines": 1,
        "paddings": {"left": 12, "right": 12, "top": 7, "bottom": 7},
        "background": [{"type": "solid", "color": C_SHEET}],
        "border": {"corner_radius": 16},
        "accessibility": {"description": f"{sheet_name} language selector"},
        "actions": [
            _setvar_expr("sheet", f"@{{sheet == '{sheet_name}' ? 'none' : '{sheet_name}'}}")
        ],
    }


def _spacer_h() -> dict:
    return {
        "type": "container",
        "width": {"type": "wrap_content"},
        "items": [],
    }


def _mode_state(div_id: str, shown: dict) -> dict:
    """Show `shown` only in manual mode (from != auto); zero spacer in auto."""
    return {
        "type": "state",
        "id": div_id,
        "state_id": "manual",
        "state_id_variable": "bar_mode",
        "states": [
            {"state_id": "auto", "div": _spacer_h()},
            {"state_id": "manual", "div": shown},
        ],
    }


def _translate_button(*, compact=False) -> dict:
    actions = [
        _setvar("status", "busy"),
        {
            "typed": {
                "type": "download",
                "url": TRANSLATE_PATCH_EXPR,
                "on_success_actions": [_setvar("status", "")],
                "on_fail_actions": [_setvar("status", "error")],
            }
        },
    ]
    return {
        "type": "text",
        "text": "Translate",
        "font_size": 14 if compact else 15,
        "font_weight": "medium",
        "text_color": "#FFFFFF",
        "background": [{"type": "solid", "color": C_PRIMARY}],
        "border": {"corner_radius": 8 if compact else 10},
        "paddings": (
            {"top": 8, "bottom": 8, "left": 14, "right": 14}
            if compact
            else {"top": 14, "bottom": 14, "left": 16, "right": 16}
        ),
        "margins": {"left": 12} if compact else {"top": 14},
        "alignment_horizontal": "center",
        "width": {"type": "wrap_content"} if compact else MATCH,
        "accessibility": {"description": "Translate button"},
        "actions": actions,
    }


def _lang_bar() -> dict:
    """First row: from-chip, ⇄, to-chip, Translate — centered; ⇄ and to-chip
    are hidden while from is Detect language (bar_mode == 'auto')."""
    swap = [
        _setvar_expr("tmp_code", "@{from == 'auto' ? detected_code : from}"),
        _setvar_expr("tmp_name", "@{from == 'auto' ? detected_name : from_name}"),
        _setvar_expr("from", "@{to}"),
        _setvar_expr("from_name", "@{to_name}"),
        _setvar_expr("to", "@{tmp_code}"),
        _setvar_expr("to_name", "@{tmp_name}"),
        _setvar("bar_mode", "manual"),
    ]
    swap_div = {
        "type": "text",
        "text": "⇄",
        "font_size": 16,
        "text_color": C_MUTED,
        "paddings": {"left": 8, "right": 8, "top": 6, "bottom": 6},
        "margins": {"left": 8, "right": 8},
        "accessibility": {"description": "Swap languages"},
        "actions": swap,
    }
    return {
        "type": "container",
        "id": "lang-bar",
        "orientation": "horizontal",
        "width": MATCH,
        "content_alignment_horizontal": "center",
        "margins": {"top": 4, "bottom": 8},
        "items": [
            _chip("@{from_name}", "from"),
            _mode_state("swap-state", swap_div),
            _mode_state("to-state", _chip("@{to_name}", "to")),
            _translate_button(compact=True),
        ],
    }


# -- source / button / status ------------------------------------------------


def _source_area_items() -> list:
    """Textarea card (with the ✕ clear on its top-right) and the status
    line — direct children of the root container. The Translate button
    lives in the lang bar now. The text rides the download URL expression
    (TRANSLATE_PATCH_EXPR).
    """
    source_input = {
        "type": "input",
        "text_variable": "source_text",
        "keyboard_type": "multi_line_text",
        "hint_text": "Enter text…",
        "font_size": 16,
        "text_color": C_ONSURF,
        "focused_text_color": C_ONSURF,
        "width": MATCH,
        "accessibility": {"description": "Text to translate"},
    }
    clear = _text("✕", size=14, color=C_MUTED,
                  actions=[_setvar("source_text", "")])
    clear["accessibility"] = {"description": "Clear source text"}
    input_card = {
        "type": "container",
        "id": "source-block",
        "orientation": "vertical",
        "width": MATCH,
        "background": [{"type": "solid", "color": C_SURF}],
        "border": {"corner_radius": 12},
        "paddings": {"left": 14, "right": 14, "top": 6, "bottom": 12},
        "margins": {"top": 2},
        "items": [clear, source_input],
    }
    status_expr = (
        "@{status == 'busy' ? 'Translating…' : "
        "status == 'error' ? '⚠ Translation failed — backend or engine unreachable' : "
        "status == 'patch failed' ? '⚠ Translated, but display update failed' : ''}"
    )
    return [input_card, _text(status_expr, size=12, color=C_MUTED, top=6)]


# -- result / history --------------------------------------------------------


ALT_SLOTS = 5


def _alt_slot(n: int) -> dict:
    """Clickable alternative row: tap moves the alt into the source editor,
    swaps direction (the alt is in the TARGET language) and re-translates.
    In auto mode from stays auto — the server's smart flip handles the
    direction. Fixed slots because dynamic lists can't be patched into the
    card (registry invalidation)."""
    var = f"result_alt{n}"
    return _text(
        f"@{{{var} == '' ? '' : '• ' + {var}}}",
        size=13, color=C_ONSURF,
        actions=[
            _setvar("status", "busy"),
            _setvar_expr("tmp_code", "@{from}"),
            _setvar_expr("tmp_name", "@{from_name}"),
            _setvar_expr("from", "@{tmp_code == 'auto' ? 'auto' : to}"),
            _setvar_expr(
                "from_name", "@{tmp_code == 'auto' ? 'Detect language' : to_name}"
            ),
            _setvar_expr("to", "@{tmp_code == 'auto' ? to : tmp_code}"),
            _setvar_expr("to_name", "@{tmp_code == 'auto' ? to_name : tmp_name}"),
            _setvar_expr("source_text", f"@{{{var}}}"),
            {
                "typed": {
                    "type": "download",
                    "url": TRANSLATE_PATCH_EXPR,
                    "on_success_actions": [_setvar("status", "")],
                    "on_fail_actions": [_setvar("status", "error")],
                }
            },
        ],
    )


def _result_items():
    """Result card items — EXPRESSION-DRIVEN, never patched by id.

    The web 33.x renderer's replaceWith invalidates a container's registry
    entry after the first patch, so item swaps to result-block only work
    once per mount. Data therefore flows through card variables
    (result_text / result_meta / result_alts / result_fav), which re-render
    reliably; the patch's on_applied_actions is the writer.
    """
    actions_row = {
        "type": "container",
        "orientation": "horizontal",
        "width": MATCH,
        "margins": {"top": 10},
        "items": [
            _text("↺ Use as source", size=13, color=C_PRIMARY, actions=[
                _setvar_expr("source_text", "@{result_text}"),
                _setvar_expr("from", "@{to}"),
                _setvar_expr("from_name", "@{to_name}"),
                _setvar_expr("to", "@{detected_code}"),
                _setvar_expr("to_name", "@{detected_name}"),
                _setvar("bar_mode", "manual"),
                _setvar("sheet", "none"),
                _setvar("status", ""),
            ]),
            {
                "type": "text",
                "text": (
                    "@{result_id == '' ? '' : "
                    "(result_fav == '1' ? '★ Favorite' : '☆ Favorite')}"
                ),
                "font_size": 13,
                "text_color": "@{theme == 'dark' ? '#FBBF24' : '#B45309'}",
                "width": MATCH,
                "alignment_horizontal": "right",
                "accessibility": {"description": "Toggle favorite"},
                "actions": [
                    {
                        "typed": {
                            "type": "download",
                            "url": (
                                f"{ORIGIN}/translator/v1/sdui/patch/favorite.json"
                                "?id=@{result_id}"
                            ),
                            "on_success_actions": [_setvar("status", "")],
                            "on_fail_actions": [_setvar("status", "error")],
                        }
                    }
                ],
            },
        ],
    }
    return [
        _text(
            "@{result_text == '' ? 'Translation appears here' : result_text}",
            size=17, color=C_ONSURF,
        ),
        *[_alt_slot(n) for n in range(1, ALT_SLOTS + 1)],
        _text("@{result_meta}", size=12, color=C_MUTED, top=4),
        actions_row,
    ]


def _relative(ts: float) -> str:
    delta = max(0, time.time() - float(ts))
    if delta < 60:
        return "just now"
    if delta < 3600:
        return f"{int(delta // 60)}m ago"
    if delta < 86400:
        return f"{int(delta // 3600)}h ago"
    if delta < 7 * 86400:
        return f"{int(delta // 86400)}d ago"
    return time.strftime("%d.%m.%Y", time.gmtime(ts))


def _history_rows(items, names) -> list:
    if not items:
        return [_text("No translations yet", size=13, color=C_MUTED)]
    rows = []
    for it in items:
        snippet = " ".join(it["source_text"].split())
        if len(snippet) > 60:
            snippet = snippet[:60] + "…"
        meta = (
            f"{it['source_lang']} → {it['target_lang']} · {_relative(it['ts'])}"
        )
        load_actions = [
            _setvar("source_text", it["source_text"]),
            _setvar("from", it["source_lang"]),
            _setvar("from_name", names.get(it["source_lang"], it["source_lang"])),
            _setvar("to", it["target_lang"]),
            _setvar("to_name", names.get(it["target_lang"], it["target_lang"])),
            _setvar("bar_mode", "manual"),
            _setvar("sheet", "none"),
            _setvar("status", ""),
        ]
        rows.append(
            {
                "type": "container",
                "orientation": "vertical",
                "width": MATCH,
                "paddings": {"top": 8, "bottom": 8},
                "accessibility": {"description": "History entry"},
                "actions": load_actions,
                "items": [
                    _text(_disp(snippet), size=14, color=C_ONSURF, max_lines=1),
                    _text(meta, size=12, color=C_MUTED),
                ],
            }
        )
    return rows


# -- envelope ----------------------------------------------------------------


def build_envelope() -> dict:
    try:
        languages = db.get_languages()
    except pymysql.MySQLError:
        languages = []
    names = _name_map(languages)
    try:
        history = db.recent_translations(10)
        favorites = db.favorite_translations(10)
    except pymysql.MySQLError:
        history, favorites = [], []

    default_to = CONFIG["LANG_DEFAULT_TARGET"]
    if history or favorites:
        default_to = (history or favorites)[0]["target_lang"]

    # detected_* defaults to the default target so "swap" from an
    # undetected-from-auto card still lands on a valid language
    variables = [
        {"name": "source_text", "type": "string", "value": ""},
        {"name": "from", "type": "string", "value": "auto"},
        {"name": "from_name", "type": "string", "value": "Detect language"},
        {"name": "to", "type": "string", "value": default_to},
        {"name": "to_name", "type": "string", "value": names.get(default_to, default_to)},
        {"name": "detected_code", "type": "string", "value": default_to},
        {"name": "detected_name", "type": "string", "value": names.get(default_to, default_to)},
        {"name": "result_text", "type": "string", "value": ""},
        {"name": "result_meta", "type": "string", "value": ""},
        *[
            {"name": f"result_alt{n}", "type": "string", "value": ""}
            for n in range(1, ALT_SLOTS + 1)
        ],
        {"name": "result_id", "type": "string", "value": ""},
        {"name": "result_fav", "type": "string", "value": "0"},
        {"name": "bar_mode", "type": "string", "value": "auto"},
        {"name": "list_mode", "type": "string", "value": "all"},
        {"name": "tmp_code", "type": "string", "value": ""},
        {"name": "tmp_name", "type": "string", "value": ""},
        {"name": "sheet", "type": "string", "value": "none"},
        {"name": "status", "type": "string", "value": ""},
    ]

    root = {
        "type": "container",
        "id": "translator-root",
        "orientation": "vertical",
        "width": MATCH,
        "height": {"type": "wrap_content"},
        "background": [{"type": "solid", "color": C_PAGE}],
        "paddings": {"left": 10, "right": 10, "top": 8, "bottom": 16},
        "items": [
            _lang_bar(),
            _sheet_block(languages),
            *_source_area_items(),
            {
                "type": "container",
                "id": "result-block",
                "orientation": "vertical",
                "width": MATCH,
                "background": [{"type": "solid", "color": C_SURF}],
                "border": {"corner_radius": 12},
                "paddings": {"left": 14, "right": 14, "top": 14, "bottom": 14},
                "margins": {"top": 12},
                "items": _result_items(),
            },
            # History header + ★ toggle; the state div below switches the
            # two baked lists (all translations vs favorites only)
            {
                "type": "container",
                "orientation": "horizontal",
                "width": MATCH,
                "margins": {"top": 16},
                "items": [
                    _text(
                        "@{list_mode == 'all' ? 'History' : 'Favorites'}",
                        size=13, color=C_MUTED, weight="bold",
                    ),
                    _text(
                        "@{list_mode == 'all' ? '★ Favorites' : '← History'}",
                        size=12, color=C_PRIMARY, align="right",
                        actions=[
                            _setvar_expr(
                                "list_mode",
                                "@{list_mode == 'all' ? 'fav' : 'all'}",
                            )
                        ],
                    ),
                ],
            },
            {
                "type": "state",
                "id": "list-state",
                "state_id": "all",
                "state_id_variable": "list_mode",
                "states": [
                    {
                        "state_id": "all",
                        "div": {
                            "type": "container",
                            "id": "history-block",
                            "orientation": "vertical",
                            "width": MATCH,
                            "items": _history_rows(history, names),
                        },
                    },
                    {
                        "state_id": "fav",
                        "div": {
                            "type": "container",
                            "id": "favorites-block",
                            "orientation": "vertical",
                            "width": MATCH,
                            "items": (
                                _history_rows(favorites, names)
                                if favorites
                                else [_text("Nothing starred yet",
                                            size=13, color=C_MUTED)]
                            ),
                        },
                    },
                ],
            },
        ],
    }

    return {
        "envelopeVersion": 1,
        "remoteId": "translator",
        "name": "Translate",
        "netAllowlist": [
            {"urlPrefix": f"{ORIGIN}/", "methods": ["GET", "POST"]}
        ],
        "card": {
            "log_id": "translator",
            "variables": variables,
            "states": [{"state_id": 0, "div": root}],
        },
    }


# -- patch -------------------------------------------------------------------


def _apply_patch(sets: list) -> dict:
    """Patch document that only sets card variables.

    `changes` must be a (possibly empty) array or the web renderer treats
    the whole document as invalid; item swaps are avoided on purpose —
    replaceWith invalidates the container registry after first use
    (verified on web 33.11), while variable-driven re-renders are stable.
    """
    return {"patch": {"mode": "transactional", "changes": [], "on_applied_actions": sets}}


def _row_sets(row, names) -> list:
    from_code, to_code = row["source_lang"], row["target_lang"]
    meta = f"{names.get(from_code, from_code)} → {names.get(to_code, to_code)}"
    detected = row.get("detected_lang")
    if detected:
        meta += f" · detected: {names.get(detected, detected)}"
    meta += f" · {row['duration_ms']} ms"
    # detected_* feeds the swap-from-auto fallback; it must stay a valid code
    det_code = detected or from_code
    alts = list(row.get("alternatives") or [])[:ALT_SLOTS]
    alts += [""] * (ALT_SLOTS - len(alts))
    sets = [
        _setvar("result_text", row["translated_text"]),
        _setvar("result_meta", meta),
        *[_setvar(f"result_alt{n}", alts[n - 1]) for n in range(1, ALT_SLOTS + 1)],
        _setvar(
            "result_id", str(row["id"]) if row.get("id") is not None else ""
        ),
        _setvar("result_fav", "1" if row.get("favorite") else "0"),
        _setvar("detected_code", det_code),
        _setvar("detected_name", names.get(det_code, det_code)),
        _setvar("status", ""),
    ]
    # keyboard-following smart target: when the server flipped the target
    # (typed language == old target), sync the card's to/to_name
    if row.get("target_flipped"):
        sets += [
            _setvar("to", to_code),
            _setvar("to_name", names.get(to_code, to_code)),
        ]
    return sets


def build_translation_patch(row, languages) -> dict:
    return _apply_patch(_row_sets(row, _name_map(languages)))


def build_error_patch(message: str) -> dict:
    """Failure surfaced inside the card via the result variables."""
    return _apply_patch([
        _setvar("result_text", f"⚠ {_disp(message)}"),
        _setvar("result_meta", ""),
        *[_setvar(f"result_alt{n}", "") for n in range(1, ALT_SLOTS + 1)],
        _setvar("status", ""),
    ])


def build_latest_patch() -> dict:
    try:
        languages = db.get_languages()
    except pymysql.MySQLError:
        languages = []
    names = _name_map(languages)
    try:
        history = db.recent_translations(10)
    except pymysql.MySQLError:
        history = []
    row = history[0] if history else None
    if row:
        return _apply_patch(_row_sets(row, names))
    return _apply_patch([
        _setvar("result_text", ""),
        _setvar("result_meta", ""),
    ])
