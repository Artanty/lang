// API client for lang back. In the ext side panel the back runs on
// 127.0.0.1:8787 (host_permissions); the local browser preview talks to the
// prod back when LANG_BACK_URL is baked in at build time (web/.env), else to
// the same origin that serves the app.

const BASE =
  typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.id
    ? "http://127.0.0.1:8787"
    : import.meta.env.LANG_BACK_URL ?? "";

async function call(path, init) {
  const r = await fetch(BASE + path, init);
  const body = await r.json().catch(() => null);
  if (!r.ok || !body || body.status !== "ok") {
    throw new Error((body && body.message) || "HTTP " + r.status);
  }
  return body;
}

export function fetchLanguages() {
  return call("/translator/v1/api/languages").then((b) => b.languages);
}

export function translate(text, from, to) {
  return call("/translator/v1/api/translate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ source_text: text, from, to }),
  });
}

export function fetchHistory(favorite) {
  return call(
    "/translator/v1/api/history?limit=20" + (favorite ? "&favorite=1" : "")
  ).then((b) => b.items);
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
