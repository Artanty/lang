// classic-transform + shared-lane style: named imports from the shared CJS
// react bundle are unreliable in the ext host — destructure the default
import React from "react";
import * as api from "./api.js";

const { useCallback, useEffect, useState } = React;

const DEFAULT_TO = "ru";

function langs(names) {
  return names.map((l) => (
    <option key={l.code} value={l.code}>
      {l.name}
    </option>
  ));
}

export default function App() {
  const [languages, setLanguages] = useState([]);
  const [text, setText] = useState("");
  const [from, setFrom] = useState("auto");
  const [to, setTo] = useState(DEFAULT_TO);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [listMode, setListMode] = useState("history");
  const [history, setHistory] = useState([]);
  const [editId, setEditId] = useState(null);
  const [editSrc, setEditSrc] = useState("");
  const [editTrans, setEditTrans] = useState("");

  const refreshHistory = useCallback((mode) => {
    api
      .fetchHistory(mode === "favorites")
      .then(setHistory)
      .catch(() => setHistory([]));
  }, []);

  useEffect(() => {
    api.fetchLanguages().then(setLanguages).catch(() => setLanguages([]));
  }, []);

  useEffect(() => {
    refreshHistory(listMode);
  }, [listMode, refreshHistory, result]);

  const run = async (src, frm, target) => {
    if (!src.trim() || !target) return;
    setBusy(true);
    setError("");
    try {
      const res = await api.translate(src, frm, target);
      setResult(res);
      if (res.target_flipped) setTo(res.target_lang);
    } catch (e) {
      setError(String(e.message || e));
    } finally {
      setBusy(false);
    }
  };

  const swap = () => {
    const left = from === "auto" ? (result && result.detected_lang) || "en" : from;
    setFrom(to);
    setTo(left);
  };

  const useAlt = (alt) => {
    setText(alt);
    const left = from === "auto" ? result.detected_lang : from;
    setFrom(to);
    setTo(left);
    setText(alt);
    run(alt, to, left);
  };

  const star = async (id) => {
    await api.toggleFavorite(id).catch(() => {});
    refreshHistory(listMode);
  };

  const remove = async (id) => {
    await api.deleteHistoryItem(id).catch(() => {});
    refreshHistory(listMode);
  };

  const startEdit = (h) => {
    setEditId(h.id);
    setEditSrc(h.source_text);
    setEditTrans(h.translated_text);
  };

  const saveEdit = async () => {
    await api
      .editHistoryItem(editId, {
        source_text: editSrc,
        translated_text: editTrans,
      })
      .catch(() => {});
    setEditId(null);
    refreshHistory(listMode);
  };

  return (
    <div className="lang-app">
      <div className="bar">
        <select value={from} onChange={(e) => setFrom(e.target.value)}>
          <option value="auto">Detect</option>
          {langs(languages)}
        </select>
        <button onClick={swap} title="Swap">⇄</button>
        <select value={to} onChange={(e) => setTo(e.target.value)}>
          {langs(languages)}
        </select>
        <button className="go" disabled={busy} onClick={() => run(text, from, to)}>
          {busy ? "…" : "Translate"}
        </button>
      </div>

      <textarea
        value={text}
        placeholder="Type to translate…"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            run(text, from, to);
          }
        }}
      />

      {error && <div className="error">{error}</div>}

      {result && (
        <div className="result">
          <div className="meta">
            {result.detected_lang ? result.detected_lang + " → " : ""}
            {result.target_lang}
            {result.from_cache ? " · cached" : ""}
          </div>
          <div className="text">{result.translated_text}</div>
          {result.alternatives.length > 0 && (
            <div className="alts">
              {result.alternatives.map((a) => (
                <button key={a} className="alt" onClick={() => useAlt(a)}>
                  {a}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="lists">
        <div className="tabs">
          <button
            className={listMode === "history" ? "on" : ""}
            onClick={() => setListMode("history")}
          >
            History
          </button>
          <button
            className={listMode === "favorites" ? "on" : ""}
            onClick={() => setListMode("favorites")}
          >
            ★
          </button>
        </div>
        {history.map((h) => (
          <div key={h.id} className="row">
            {editId === h.id ? (
              <div className="row-edit">
                <textarea
                  value={editSrc}
                  onChange={(e) => setEditSrc(e.target.value)}
                />
                <textarea
                  value={editTrans}
                  onChange={(e) => setEditTrans(e.target.value)}
                />
                <div className="row-edit-actions">
                  <button className="go" onClick={saveEdit}>
                    Save
                  </button>
                  <button onClick={() => setEditId(null)}>Cancel</button>
                </div>
              </div>
            ) : (
              <div className="row-main">
                <button className="star" onClick={() => star(h.id)}>
                  ★
                </button>
                <span className="row-texts" onClick={() => startEdit(h)}>
                  <span>{h.source_text}</span>
                  <span className="row-trans">{h.translated_text}</span>
                  {h.alternatives.length > 0 && (
                    <span className="row-alts">
                      {h.alternatives.map((a) => (
                        <em key={a}>{a}</em>
                      ))}
                    </span>
                  )}
                </span>
                <button className="edit" onClick={() => startEdit(h)}>
                  ✎
                </button>
                <button className="del" onClick={() => remove(h.id)}>
                  ✕
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
