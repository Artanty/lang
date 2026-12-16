// API client for lang back. In the ext side panel the back runs on
// 127.0.0.1:8787 (host_permissions); the local browser preview talks to the
// prod back when PRJ_LANG_BACK_URL is baked in at build time (web/.env, safe
// api v2 row name; bare LANG_BACK_URL still honored), else to the same origin
// that serves the app.

// import.meta.env exists only where a build defines it (web/build.mjs) — the
// ext host bundles this file as-is, so the access has to stay optional.
const BASE =
  typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.id
    ? "http://127.0.0.1:8787"
    : import.meta.env?.PRJ_LANG_BACK_URL ?? import.meta.env?.LANG_BACK_URL ?? "";

async function call(path, init) {
  const r = await fetch(BASE + path, init);
  const body = await r.json().catch(() => null);
  if (!r.ok || !body || body.status !== "ok") {
    throw new Error((body && body.message) || "HTTP " + r.status);
  }
  return body;
}

function json(method, path, body) {
  return call(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

// topics/images were added after the first deploy: a back that predates them
// omits the fields, and the UI must not crash on an older one
const withLists = (item) => ({ ...item, topics: item.topics || [], images: item.images || [] });

export function fetchLanguages() {
  return call("/translator/v1/api/languages").then((b) => b.languages);
}

export function translate(text, from, to) {
  return call("/translator/v1/api/translate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ source_text: text, from, to }),
  }).then(withLists);
}

export function fetchHistory(favorite, topic) {
  return call(
    "/translator/v1/api/history?limit=" + (topic ? 200 : 20) +
      (favorite ? "&favorite=1" : "") +
      (topic ? "&topic=" + topic : "")
  ).then((b) => b.items.map(withLists));
}

export function toggleFavorite(id) {
  return call("/translator/v1/api/favorite", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id }),
  });
}

export function editHistoryItem(id, fields) {
  return call("/translator/v1/api/history/" + id, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(fields),
  });
}

export function deleteHistoryItem(id) {
  return call("/translator/v1/api/history/" + id, { method: "DELETE" });
}

// -- topics: user-named groups of words, a word may sit in several ----------

export function fetchTopics() {
  return call("/translator/v1/api/topics").then((b) => b.items.map(withLists));
}

export function createTopic(name) {
  return json("POST", "/translator/v1/api/topics", { name });
}

export function renameTopic(id, name) {
  return json("PATCH", "/translator/v1/api/topics/" + id, { name });
}

export function deleteTopic(id) {
  return call("/translator/v1/api/topics/" + id, { method: "DELETE" });
}

export function addWordToTopic(topicId, wordId) {
  return json("POST", "/translator/v1/api/topics/" + topicId + "/words", { id: wordId });
}

export function removeWordFromTopic(topicId, wordId) {
  return call("/translator/v1/api/topics/" + topicId + "/words/" + wordId, {
    method: "DELETE",
  });
}

// -- images --------------------------------------------------------------------

// owner is { translation_id } or { topic_id }; data is a data URL
export function addImage(owner, data) {
  return json("POST", "/translator/v1/api/images", { ...owner, data }).then(
    (b) => b.image
  );
}

export function deleteImage(id) {
  return call("/translator/v1/api/images/" + id, { method: "DELETE" });
}

export function imageUrl(id) {
  return BASE + "/translator/v1/api/images/" + id;
}
