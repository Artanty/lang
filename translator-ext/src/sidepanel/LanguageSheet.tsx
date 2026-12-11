import type { Language } from "./types";

interface Props {
  side: "from" | "to";
  languages: Language[];
  selected: string;
  allowAuto: boolean;
  onPick: (code: string) => void;
  onClose: () => void;
}

export function LanguageSheet({ side, languages, selected, allowAuto, onPick, onClose }: Props) {
  const rows: { code: string; name: string }[] = allowAuto
    ? [{ code: "auto", name: "Detect language" }, ...languages]
    : languages;
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-title">{side === "from" ? "Translate from" : "Translate to"}</div>
        <div className="sheet-rows">
          {rows.map((l) => (
            <button
              key={l.code}
              className={"sheet-row" + (l.code === selected ? " selected" : "")}
              onClick={() => onPick(l.code)}
            >
              {l.name}
              {l.code === selected ? " ✓" : ""}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
