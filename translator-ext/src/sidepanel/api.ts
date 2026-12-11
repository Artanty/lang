import type { HistoryItem, Language, TranslateResult } from "./types";

async function call<T>(backend: string, path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(backend + path, init);
  const body = await r.json().catch(() => null);
  if (!r.ok || !body || body.status !== "ok") {
    const msg = body?.message || `HTTP ${r.status}`;
    throw new Error(msg);
  }
  return body as T;
}

export function fetchLanguages(backend: string): Promise<Language[]> {
  return call<{ languages: Language[] }>(backend, "/translator/v1/api/languages").then(
    (b) => b.languages
  );
}

export function translate(
  backend: string,
  text: string,
  from: string,
  to: string,
  engine: string
): Promise<TranslateResult> {
  return call<TranslateResult>(backend, "/translator/v1/api/translate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ source_text: text, from, to, engine }),
  });
}

export function fetchHistory(backend: string, favorite: boolean): Promise<HistoryItem[]> {
  return call<{ items: HistoryItem[] }>(
    backend,
    `/translator/v1/api/history?limit=10${favorite ? "&favorite=1" : ""}`
  ).then((b) => b.items);
}

export function toggleFavorite(backend: string, id: number): Promise<boolean> {
  return call<{ favorite: boolean }>(backend, "/translator/v1/api/favorite", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id }),
  }).then((b) => b.favorite);
}
