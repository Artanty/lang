import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

// Deploy-time env (safe-api-v2 row, written to the slave .env by serf);
// falls back to the live snapdeploy back.
const BASE =
  (typeof process !== 'undefined' && process.env?.['PRJ_LANG_BACK_URL']) ||
  'https://info-for-garvell-d118e.containers.snapdeploy.app';

// older backs omit topics/images — the UI must not crash on them
const withLists = <T extends { topics?: unknown[]; images?: unknown[] }>(item: T): T & { topics: unknown[]; images: unknown[] } => ({
  ...item,
  topics: item.topics || [],
  images: item.images || [],
});

export interface Language {
  code: string;
  name: string;
}

export interface TranslateResult {
  translation_id: number;
  source_text: string;
  translated_text: string;
  from_lang: string;
  detected_lang: string;
  target_lang: string;
  target_flipped: boolean;
  from_cache: boolean;
  alternatives: string[];
  topics: { id: number; name: string }[];
  images: { id: number }[];
}

export interface HistoryItem {
  id: number;
  source_text: string;
  translated_text: string;
  alternatives: string[];
  favorite: boolean;
  topics: { id: number; name: string }[];
  images: { id: number }[];
}

@Injectable({ providedIn: 'root' })
export class Api {
  private readonly http = inject(HttpClient);

  private async call<T>(path: string, init?: Record<string, unknown>): Promise<T> {
    let body: (T & { status?: string; message?: string }) | null = null;
    try {
      body = await firstValueFrom(
        this.http.request<T & { status?: string; message?: string }>(
          (init?.['method'] as never) || 'GET',
          BASE + path,
          { ...init, responseType: 'json' },
        ),
      );
    } catch (e) {
      const status = e instanceof Object && 'status' in e ? (e as { status: number }).status : 0;
      throw new Error('HTTP ' + status);
    }
    if (!body || body.status !== 'ok') {
      throw new Error(body?.message || 'HTTP error');
    }
    return body;
  }

  private json<T>(method: string, path: string, payload?: unknown): Promise<T> {
    return this.call<T>(path, {
      method,
      body: JSON.stringify(payload ?? {}),
      headers: { 'Content-Type': 'application/json' },
    });
  }

  languages(): Promise<{ languages: Language[] }> {
    return this.call('/translator/v1/api/languages');
  }

  translate(source_text: string, from: string, to: string): Promise<TranslateResult> {
    return this.json<TranslateResult>('POST', '/translator/v1/api/translate', {
      source_text,
      from,
      to,
    }).then(withLists);
  }

  history(favorite: boolean): Promise<{ items: HistoryItem[] }> {
    return this.call<{ items: HistoryItem[] }>(
      '/translator/v1/api/history?limit=20' + (favorite ? '&favorite=1' : ''),
    ).then((b) => ({ items: (b.items || []).map(withLists) }));
  }

  toggleFavorite(id: number): Promise<unknown> {
    return this.json('POST', '/translator/v1/api/favorite', { id });
  }

  editHistoryItem(id: number, fields: { source_text?: string; translated_text?: string }): Promise<unknown> {
    return this.json('PATCH', '/translator/v1/api/history/' + id, fields);
  }

  deleteHistoryItem(id: number): Promise<unknown> {
    return this.call('/translator/v1/api/history/' + id, { method: 'DELETE' });
  }
}
