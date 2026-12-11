export interface Language {
  code: string;
  name: string;
  targets: string[];
}

export interface TranslateResult {
  translation_id: number;
  translated_text: string;
  detected_lang: string | null;
  source_lang: string;
  target_lang: string;
  from_cache: boolean;
  duration_ms: number;
  alternatives: string[];
  target_flipped: boolean;
}

export interface HistoryItem {
  id: number;
  created_at: string;
  source_lang: string;
  target_lang: string;
  source_text: string;
  translated_text: string;
  detected_lang: string | null;
  from_cache: boolean;
  duration_ms: number;
  engine: string;
  origin_url: string | null;
  alternatives: string[];
}

export type Engine = "libretranslate" | "google-gtx";

export interface Settings {
  enabled: boolean;
  backend: string;
  engine: Engine;
}

export const DEFAULT_SETTINGS: Settings = {
  enabled: true,
  backend: "http://127.0.0.1:8787",
  engine: "google-gtx",
};
