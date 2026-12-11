import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as api from "./api";
import type { HistoryItem, Language, Settings, TranslateResult } from "./types";
import { DEFAULT_SETTINGS } from "./types";
import { LanguageSheet } from "./LanguageSheet";
import { HistoryList } from "./HistoryList";
import { SettingsBar } from "./SettingsBar";

const DEFAULT_TARGET = "ru"; // LANG_DEFAULT_TARGET parity with the DivKit card

type Status = "" | "busy" | "error";

function langName(languages: Language[], code: string | null): string {
  if (!code) return "—";
  if (code === "auto") return "Detect language";
  return languages.find((l) => l.code === code)?.name ?? code;
}

function relTime(iso: string): string {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export default function App() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [languages, setLanguages] = useState<Language[]>([]);
  const [sourceText, setSourceText] = useState("");
  const [from, setFrom] = useState("auto");
  const [to, setTo] = useState(DEFAULT_TARGET);
  const [detected, setDetected] = useState<string | null>(null);
  const [sheet, setSheet] = useState<"from" | "to" | null>(null);
  const [status, setStatus] = useState<Status>("");
  const [errorMsg, setErrorMsg] = useState("");
  const [result, setResult] = useState<TranslateResult | null>(null);
  const [favorite, setFavorite] = useState(false);
  const [listMode, setListMode] = useState<"history" | "favorites">("history");
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const settingsLoaded = useRef(false);

  const backend = settings.backend;

  useEffect(() => {
    chrome.storage.local.get(DEFAULT_SETTINGS, (stored) => {
      setSettings({ ...DEFAULT_SETTINGS, ...stored });
      settingsLoaded.current = true;
    });
  }, []);

  const saveSetting = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      chrome.storage.local.set(next);
      return next;
    });
  }, []);

  const refreshHistory = useCallback(
    (mode: "history" | "favorites") => {
      api
        .fetchHistory(backend, mode === "favorites")
        .then(setHistory)
        .catch(() => setHistory([]));
    },
    [backend]
  );

  useEffect(() => {
    if (!settingsLoaded.current) return;
    api.fetchLanguages(backend).then(setLanguages).catch(() => setLanguages([]));
    refreshHistory(listMode);
  }, [backend, listMode, refreshHistory]);

  const autoMode = from === "auto";
  const engineCodes = useMemo(() => new Set(languages.map((l) => l.code)), [languages]);

  // same-language guard: picking X on one side flips the other to the
  // alternate language of a two-language engine (sdui.py parity)
  const pickLanguage = (side: "from" | "to", code: string) => {
    if (side === "from") {
      setFrom(code);
      if (code !== "auto" && code === to) {
        const others = [...engineCodes].filter((c) => c !== code);
        if (others.length === 1) setTo(others[0]);
      }
    } else {
      setTo(code);
      if (from !== "auto" && code === from) {
        const others = [...engineCodes].filter((c) => c !== code);
        if (others.length === 1) setFrom(others[0]);
      }
    }
    setSheet(null);
  };

  // ⇄ swap uses the last detected language when in detect mode, never "auto"
  const swap = () => {
    const left = autoMode ? detected : from;
    if (!left) return;
    setFrom(to);
    setTo(left);
    setDetected(null);
  };

  const runTranslate = useCallback(
    async (text: string, frm: string, target: string) => {
      if (!text.trim() || !target) return;
      setStatus("busy");
      setErrorMsg("");
      try {
        const res = await api.translate(backend, text, frm, target, settings.engine);
        setResult(res);
        setFavorite(false);
        setDetected(res.detected_lang);
        if (res.target_flipped) setTo(res.target_lang);
        setStatus("");
        refreshHistory("history");
      } catch (e) {
        setStatus("error");
        setErrorMsg(String((e as Error).message || e));
      }
    },
    [backend, settings.engine, refreshHistory]
  );

  // tap an alternative: move it into the source, reverse direction, re-translate
  const useAlternative = (alt: string) => {
    if (!result) return;
    const newFrom = autoMode ? "auto" : result.target_lang;
    const newTo = result.detected_lang || result.source_lang;
    setSourceText(alt);
    setFrom(newFrom);
    setTo(newTo);
    runTranslate(alt, newFrom, newTo);
  };

  // ↺ use as source: result into input, direction reversed via detected
  const useAsSource = () => {
    if (!result) return;
    const newFrom = result.target_lang;
    const newTo = result.detected_lang || result.source_lang;
    setSourceText(result.translated_text);
    setFrom(newFrom);
    setTo(newTo);
    runTranslate(result.translated_text, newFrom, newTo);
  };

  const onToggleFavorite = async () => {
    if (!result) return;
    try {
      const fav = await api.toggleFavorite(backend, result.translation_id);
      setFavorite(fav);
      refreshHistory(listMode);
    } catch {
      /* favorite is best-effort */
    }
  };

  // tap a history row: load text + both languages, manual mode
  const reuseHistory = (item: HistoryItem) => {
    setSourceText(item.source_text);
    setFrom(item.source_lang);
    setTo(item.target_lang);
    setResult(null);
    setStatus("");
  };

  return (
    <div className="app">
      <section className="card">
        <div className="card-head">
          <div className="lang-bar">
            <button className="chip" onClick={() => setSheet("from")}>
              {langName(languages, autoMode ? "auto" : from)}
              {autoMode && detected ? ` (${langName(languages, detected)})` : ""} ▾
            </button>
            {!autoMode && (
              <>
                <button className="chip icon" title="Swap" onClick={swap}>
                  ⇄
                </button>
                <button className="chip" onClick={() => setSheet("to")}>
                  {langName(languages, to)} ▾
                </button>
              </>
            )}
          </div>
          {sourceText && (
            <button className="clear" title="Clear" onClick={() => setSourceText("")}>
              ✕
            </button>
          )}
        </div>
        <textarea
          value={sourceText}
          placeholder="Enter text…"
          onChange={(e) => setSourceText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) runTranslate(sourceText, from, to);
          }}
        />
        <button
          className="primary"
          disabled={!sourceText.trim() || status === "busy"}
          onClick={() => runTranslate(sourceText, from, to)}
        >
          Translate
        </button>
        {status === "busy" && <div className="status">Translating…</div>}
        {status === "error" && (
          <div className="status error">⚠ Translation failed — {errorMsg}</div>
        )}
      </section>

      <section className="card result">
        {result ? (
          <>
            <div className="result-text">{result.translated_text}</div>
            {result.alternatives.length > 0 && (
              <div className="alts">
                {result.alternatives.slice(0, 5).map((alt, i) => (
                  <button key={i} className="alt" onClick={() => useAlternative(alt)}>
                    • {alt}
                  </button>
                ))}
              </div>
            )}
            <div className="result-meta">
              {langName(languages, result.source_lang)} → {langName(languages, result.target_lang)}
              {result.detected_lang ? ` · detected: ${langName(languages, result.detected_lang)}` : ""}
              {` · ${result.duration_ms} ms`}
              {result.from_cache ? " · cached" : ""}
            </div>
            <div className="result-actions">
              <button onClick={useAsSource}>↺ Use as source</button>
              <button onClick={onToggleFavorite}>{favorite ? "★ Favorite" : "☆ Favorite"}</button>
              <button onClick={() => navigator.clipboard?.writeText(result.translated_text)}>
                ⧉ Copy
              </button>
            </div>
          </>
        ) : (
          <div className="placeholder">Translation appears here</div>
        )}
      </section>

      <section className="card">
        <div className="list-toggle">
          <button
            className={listMode === "history" ? "active" : ""}
            onClick={() => setListMode("history")}
          >
            History
          </button>
          <button
            className={listMode === "favorites" ? "active" : ""}
            onClick={() => setListMode("favorites")}
          >
            ★ Favorites
          </button>
        </div>
        <HistoryList
          items={history}
          favorites={listMode === "favorites"}
          langName={(c) => langName(languages, c)}
          relTime={relTime}
          onReuse={reuseHistory}
        />
      </section>

      <SettingsBar settings={settings} onChange={saveSetting} />

      {sheet && (
        <LanguageSheet
          side={sheet}
          languages={languages}
          selected={sheet === "from" ? from : to}
          allowAuto={sheet === "from"}
          onPick={(code) => pickLanguage(sheet, code)}
          onClose={() => setSheet(null)}
        />
      )}
    </div>
  );
}
