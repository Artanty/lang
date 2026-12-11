import type { HistoryItem } from "./types";

interface Props {
  items: HistoryItem[];
  favorites: boolean;
  langName: (code: string) => string;
  relTime: (iso: string) => string;
  onReuse: (item: HistoryItem) => void;
}

export function HistoryList({ items, favorites, langName, relTime, onReuse }: Props) {
  if (!items.length) {
    return <div className="placeholder">{favorites ? "Nothing starred yet" : "No history yet"}</div>;
  }
  return (
    <div className="history">
      {items.map((it) => (
        <button key={it.id} className="history-row" onClick={() => onReuse(it)} title={it.source_text}>
          <div className="history-snippet">
            {it.source_text.length > 60 ? it.source_text.slice(0, 60) + "…" : it.source_text}
          </div>
          <div className="history-meta">
            {it.source_lang} → {langName(it.target_lang)} · {relTime(it.created_at)}
            {it.engine === "google-web" ? " · google" : ""}
          </div>
        </button>
      ))}
    </div>
  );
}
