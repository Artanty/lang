// classic-transform + shared-lane style: named imports from the shared CJS
// react bundle are unreliable in the ext host — destructure the default
import React from "react";
import * as api from "./api.js";
import Images from "./Images.jsx";

const { useCallback, useEffect, useRef, useState } = React;


const DEFAULT_TO = "ru";

function langs(names) {
  return names.map((l) => (
    <option key={l.code} value={l.code}>
      {l.name}
    </option>
  ));
}

function TagIcon() {
  return (
    <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
      <path
        fill="currentColor"
        fillRule="evenodd"
        d="M2 2v5.6l6.2 6.2 5.6-5.6L7.6 2H2zm3 1.5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3z"
      />
    </svg>
  );
}

// inline editor of one history row; keeps its own draft until Save
function EditForm({ h, onImages, onSaved, onCancel }) {
  const [src, setSrc] = useState(h.source_text);
  const [trans, setTrans] = useState(h.translated_text);

  const save = async () => {
    await api
      .editHistoryItem(h.id, {
        source_text: src,
        translated_text: trans,
      })
      .catch(() => {});
    onSaved();
  };

  return (
    <div className="row-edit">
      <textarea value={src} onChange={(e) => setSrc(e.target.value)} />
      <textarea value={trans} onChange={(e) => setTrans(e.target.value)} />
      <Images
        images={h.images}
        owner={{ translation_id: h.id }}
        onChange={(update) => onImages(h.id, update)}
      />
      <div className="row-edit-actions">
        <button className="go" onClick={save}>
          Save
        </button>
        <button onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

// inline topic checklist of one word: tick = link, untick = unlink, or type a
// name to create a topic and link it in one go
function TopicPicker({ word, topics, busy, onToggle, onCreate }) {
  const [name, setName] = useState("");

  const submit = (e) => {
    e.preventDefault();
    onCreate(name);
    setName("");
  };

  return (
    <div className="picker">
      <div className="picker-list">
        {topics.map((t) => (
          <label key={t.id}>
            <input
              type="checkbox"
              disabled={busy}
              checked={word.topics.some((w) => w.id === t.id)}
              onChange={() => onToggle(t)}
            />
            <span>{t.name}</span>
          </label>
        ))}
        {topics.length === 0 && <div className="empty">No topics yet</div>}
      </div>
      <form className="picker-new" onSubmit={submit}>
        <input
          value={name}
          placeholder="New topic…"
          onChange={(e) => setName(e.target.value)}
        />
        <button className="go" type="submit" disabled={busy || !name.trim()}>
          Add
        </button>
      </form>
    </div>
  );
}

function RenameForm({ value, onChange, onSave, onCancel }) {
  return (
    <form
      className="topic-rename"
      onSubmit={(e) => {
        e.preventDefault();
        onSave();
      }}
    >
      <input value={value} onChange={(e) => onChange(e.target.value)} autoFocus />
      <button className="go" type="submit">
        Save
      </button>
      <button type="button" onClick={onCancel}>
        Cancel
      </button>
    </form>
  );
}

function Row({ h, inTopic, ui, act }) {
  const editing = ui.editId === h.id;
  return (
    <div className="row">
      {editing ? (
        <EditForm
          h={h}
          onImages={act.setWordImages}
          onSaved={act.savedEdit}
          onCancel={() => act.setEditId(null)}
        />
      ) : (
        <div className="row-main">
          <button className="star" onClick={() => act.star(h.id)}>
            ★
          </button>
          <span className="row-texts" onClick={() => act.setEditId(h.id)}>
            <span>{h.source_text}</span>
            <span className="row-trans">{h.translated_text}</span>
            {h.alternatives.length > 0 && (
              <span className="row-alts">
                {h.alternatives.map((a) => (
                  <em key={a}>{a}</em>
                ))}
              </span>
            )}
            {h.topics.length > 0 && (
              <span className="row-alts row-topics">
                {h.topics.map((t) => (
                  <em key={t.id}>{t.name}</em>
                ))}
              </span>
            )}
            {h.images.length > 0 && (
              <span className="row-thumbs">
                {h.images.map((i) => (
                  <img key={i.id} src={api.imageUrl(i.id)} alt="" />
                ))}
              </span>
            )}
          </span>
          <button
            className="tag"
            title="Topics"
            onClick={() => act.setPickerFor(ui.pickerFor === h.id ? null : h.id)}
          >
            <TagIcon />
          </button>
          <button className="edit" onClick={() => act.setEditId(h.id)}>
            ✎
          </button>
          <button
            className="del"
            title={inTopic ? "Remove from topic" : "Delete"}
            onClick={() => (inTopic ? act.unlink(h.id) : act.remove(h.id))}
          >
            ✕
          </button>
        </div>
      )}
      {!editing && ui.pickerFor === h.id && (
        <TopicPicker
          word={h}
          topics={ui.topics}
          busy={ui.topicBusy}
          onToggle={(t) => act.toggleTopic(h, t)}
          onCreate={(name) => act.createAndLink(h, name)}
        />
      )}
    </div>
  );
}

export default function App() {
  const [languages, setLanguages] = useState([]);
  const [text, setText] = useState("");
  const [from, setFrom] = useState("auto");
  const [to, setTo] = useState(DEFAULT_TO);
  const [busy, setBusy] = useState(false);
  // Enter in the textarea must not stack a second request on a running one
  const busyRef = useRef(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  // bumped per finished translation: refetches the lists. `result` itself is
  // not the dependency — attaching an image rewrites it without a refetch
  const [resultSeq, setResultSeq] = useState(0);
  const [listMode, setListMode] = useState("history"); // history | favorites | topics
  const [topicId, setTopicId] = useState(null); // topic opened inside "topics"
  const [history, setHistory] = useState([]);
  const [editId, setEditId] = useState(null);
  const [topics, setTopics] = useState([]);
  const [pickerFor, setPickerFor] = useState(null);
  const [topicBusy, setTopicBusy] = useState(false);
  const [topicError, setTopicError] = useState("");
  const [newTopic, setNewTopic] = useState("");
  const [renameId, setRenameId] = useState(null);
  const [renameVal, setRenameVal] = useState("");

  const openTopic = topics.find((t) => t.id === topicId) || null;

  const refreshTopics = useCallback(() => {
    api.fetchTopics().then(setTopics).catch(() => {});
  }, []);

  const refreshHistory = useCallback((mode, tid) => {
    if (mode === "topics" && !tid) return setHistory([]);
    api
      .fetchHistory(mode === "favorites", tid)
      .then(setHistory)
      .catch(() => setHistory([]));
  }, []);

  useEffect(() => {
    api.fetchLanguages().then(setLanguages).catch(() => setLanguages([]));
    refreshTopics();
  }, [refreshTopics]);

  useEffect(() => {
    refreshHistory(listMode, topicId);
  }, [listMode, topicId, refreshHistory, resultSeq]);

  const run = async (src, frm, target) => {
    if (!src.trim() || !target || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      const res = await api.translate(src, frm, target);
      setResult(res);
      setResultSeq((n) => n + 1);
      if (res.target_flipped) setTo(res.target_lang);
    } catch (e) {
      setError(String(e.message || e));
    } finally {
      busyRef.current = false;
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
    refreshHistory(listMode, topicId);
  };

  const remove = async (id) => {
    await api.deleteHistoryItem(id).catch(() => {});
    refreshHistory(listMode, topicId);
  };

  const savedEdit = () => {
    setEditId(null);
    refreshHistory(listMode, topicId);
  };

  // -- images: the owner's list is state held here, so the list row, the row
  // editor and the result card of one word never disagree --------------------

  const setWordImages = (id, update) => {
    setHistory((rows) =>
      rows.map((r) => (r.id === id ? { ...r, images: update(r.images) } : r))
    );
    setResult((res) =>
      res && res.translation_id === id ? { ...res, images: update(res.images) } : res
    );
  };

  const setTopicImages = (id, update) =>
    setTopics((rows) =>
      rows.map((t) => (t.id === id ? { ...t, images: update(t.images) } : t))
    );

  // -- topics: every mutation answers with the same two refreshes ------------

  const topicOp = async (fn) => {
    setTopicError("");
    setTopicBusy(true);
    try {
      await fn();
    } catch (e) {
      setTopicError(String(e.message || e));
    } finally {
      setTopicBusy(false);
    }
    refreshTopics();
    refreshHistory(listMode, topicId);
  };

  const createTopic = () =>
    topicOp(async () => {
      await api.createTopic(newTopic.trim());
      setNewTopic("");
    });

  const toggleTopic = (h, t) =>
    topicOp(() =>
      h.topics.some((w) => w.id === t.id)
        ? api.removeWordFromTopic(t.id, h.id)
        : api.addWordToTopic(t.id, h.id)
    );

  // typing the name of an existing topic just links to it
  const createAndLink = (h, name) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const existing = topics.find(
      (t) => t.name.toLowerCase() === trimmed.toLowerCase()
    );
    return topicOp(async () => {
      const t = existing || (await api.createTopic(trimmed));
      await api.addWordToTopic(t.id, h.id);
    });
  };

  const startRename = (t) => {
    setRenameId(t.id);
    setRenameVal(t.name);
  };

  const saveRename = () =>
    topicOp(async () => {
      await api.renameTopic(renameId, renameVal.trim());
      setRenameId(null);
    });

  const removeTopic = (id) =>
    topicOp(async () => {
      await api.deleteTopic(id);
      if (topicId === id) setTopicId(null);
    });

  const unlink = (id) => topicOp(() => api.removeWordFromTopic(topicId, id));

  const showList = (mode) => {
    setListMode(mode);
    setTopicError(""); // an error belongs to the view it happened in
    setEditId(null);
    setPickerFor(null);
  };

  const ui = { editId, pickerFor, topics, topicBusy };
  const act = {
    setEditId,
    setPickerFor,
    setTopicId: (id) => {
      setTopicError("");
      setTopicId(id);
    },
    star,
    remove,
    unlink,
    savedEdit,
    setWordImages,
    toggleTopic,
    createAndLink,
  };

  return (
    <div className="lang-app" aria-busy={busy}>
      <div className="bar">
        <select value={from} onChange={(e) => setFrom(e.target.value)}>
          <option value="auto">Detect</option>
          {langs(languages)}
        </select>
        <button onClick={swap} title="Swap">
          ⇄
        </button>
        <select value={to} onChange={(e) => setTo(e.target.value)}>
          {langs(languages)}
        </select>
        <button className="go" disabled={busy} onClick={() => run(text, from, to)}>
          {busy && <span className="spinner" />}
          {busy ? "Translating…" : "Translate"}
        </button>
      </div>

      <div className="input-wrap">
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
        {text && (
          <button
            className="clear"
            title="Clear"
            onClick={() => {
              setText("");
              setResult(null);
              setError("");
            }}
          >
            ✕
          </button>
        )}
      </div>

      {error && <div className="error">{error}</div>}

      {busy ? (
        <div className="result loading" role="status">
          <span className="spinner" />
          Translating…
        </div>
      ) : (
        result && (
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
            {result.translation_id != null && (
              <Images
                images={result.images}
                owner={{ translation_id: result.translation_id }}
                onChange={(update) => setWordImages(result.translation_id, update)}
              />
            )}
          </div>
        )
      )}

      <div className="lists">
        <div className="tabs">
          <button
            className={listMode === "history" ? "on" : ""}
            onClick={() => showList("history")}
          >
            History
          </button>
          <button
            className={listMode === "favorites" ? "on" : ""}
            onClick={() => showList("favorites")}
          >
            ★
          </button>
          <button
            className={listMode === "topics" ? "on" : ""}
            onClick={() => showList("topics")}
          >
            Topics
          </button>
        </div>

        {/* tagging happens from History too, so its errors show in every list */}
        {topicError && <div className="error">{topicError}</div>}

        {listMode === "topics" ? (
          openTopic ? (
            <>
              <div className="topic-head">
                <button className="back" title="All topics" onClick={() => act.setTopicId(null)}>
                  ‹
                </button>
                {renameId === openTopic.id ? (
                  <RenameForm
                    value={renameVal}
                    onChange={setRenameVal}
                    onSave={saveRename}
                    onCancel={() => setRenameId(null)}
                  />
                ) : (
                  <>
                    <span className="topic-name">
                      {openTopic.name}
                      <span className="count">{openTopic.word_count}</span>
                    </span>
                    <button className="edit" title="Rename topic" onClick={() => startRename(openTopic)}>
                      ✎
                    </button>
                  </>
                )}
                <button className="del" title="Delete topic" onClick={() => removeTopic(openTopic.id)}>
                  ✕
                </button>
              </div>
              <Images
                images={openTopic.images}
                owner={{ topic_id: openTopic.id }}
                onChange={(update) => setTopicImages(openTopic.id, update)}
              />
              {history.map((h) => (
                <Row key={h.id} h={h} inTopic ui={ui} act={act} />
              ))}
            </>
          ) : (
            <>
              {topics.length === 0 && (
                <div className="empty">
                  No topics yet — add one below, then tag words with its label icon.
                </div>
              )}
              {topics.map((t) => (
                <div key={t.id} className="topic-row">
                  {renameId === t.id ? (
                    <RenameForm
                      value={renameVal}
                      onChange={setRenameVal}
                      onSave={saveRename}
                      onCancel={() => setRenameId(null)}
                    />
                  ) : (
                    <>
                      <button className="topic-name" onClick={() => act.setTopicId(t.id)}>
                        {t.name}
                        <span className="count">{t.word_count}</span>
                      </button>
                      <button className="edit" title="Rename topic" onClick={() => startRename(t)}>
                        ✎
                      </button>
                    </>
                  )}
                  <button className="del" title="Delete topic" onClick={() => removeTopic(t.id)}>
                    ✕
                  </button>
                </div>
              ))}
              <form
                className="new-topic"
                onSubmit={(e) => {
                  e.preventDefault();
                  createTopic();
                }}
              >
                <input
                  value={newTopic}
                  placeholder="New topic…"
                  onChange={(e) => setNewTopic(e.target.value)}
                />
                <button className="go" type="submit" disabled={!newTopic.trim() || topicBusy}>
                  Add
                </button>
              </form>
            </>
          )
        ) : (
          history.map((h) => <Row key={h.id} h={h} ui={ui} act={act} />)
        )}
      </div>
    </div>
  );
}
