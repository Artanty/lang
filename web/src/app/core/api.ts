import { Injectable, signal } from '@angular/core';

// Deploy-time env (safe-api-v2 row, written to the slave .env by serf);
// falls back to the live snapdeploy back.
const BASE =
  (typeof process !== 'undefined' && process.env?.['PRJ_LANG_BACK_URL']) ||
  'https://info-for-garvell-d118e.containers.snapdeploy.app';

// noy@back on the VDS fronts the snapdeploy back (safe row PRJ_NOY_API_URL).
// The free-tier back sleeps after ~1 min idle and its header-less 503 wake page
// reads as a CORS failure in the browser; noy wakes it (POST wake API + poll)
// and passes requests through, so the first call just takes ~60-90s instead.
const THRU =
  (typeof process !== 'undefined' && process.env?.['PRJ_THRU_URL']) ||
  'https://87-249-53-180.sslip.io/noy';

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
  private backReady: Promise<void> | null = null;

  // in-flight request count (including the noy wake) — drives the global overlay
  readonly loading = signal(0);

  // One wake per page load: noy's make-wake-request blocks until the back is up
  // (snapdeploy strategy, ~185s budget). Failures are swallowed — the thru call
  // that follows still works whenever the back happens to be awake.
  private warmBack(): Promise<void> {
    if (!this.backReady) {
      this.backReady = fetch(
        `${THRU}/make-wake-request?target=${encodeURIComponent(BASE + '/healthz')}&app=lang-web&maxWaitMs=180000`,
        { cache: 'no-store' },
      ).then(
        () => undefined,
        () => undefined,
      );
    }
    return this.backReady;
  }

  private async call<T>(path: string, init?: Record<string, unknown>): Promise<T> {
    this.loading.set(this.loading() + 1);
    try {
      return await this.callInner<T>(path, init);
    } finally {
      this.loading.set(this.loading() - 1);
    }
  }

  private async callInner<T>(path: string, init?: Record<string, unknown>): Promise<T> {
    await this.warmBack();
    const method = (typeof init?.['method'] === 'string' ? init['method'] : 'GET').toLowerCase();
    const body = typeof init?.['body'] === 'string' ? init['body'] : null;
    // thru mirrors the upstream status/body; method+body ride as query params
    // (timeout_s=120: the back itself is awake by now, this covers slow queries)
    const qs =
      'target=' + encodeURIComponent(BASE + path) +
      (method !== 'get' ? '&method=' + method : '') +
      (body ? '&body=' + encodeURIComponent(body) : '') +
      '&timeout_s=120';
    let payload: (T & { status?: string; message?: string }) | null = null;
    let status = 0;
    let ok = false;
    try {
      const res = await fetch(`${THRU}/thru?${qs}`);
      status = res.status;
      ok = res.ok;
      payload = await res.json().catch(() => null);
    } catch {
      throw new Error('HTTP 0');
    }
    if (!ok || !payload || payload.status !== 'ok') {
      throw new Error(payload?.message || 'HTTP ' + status);
    }
    return payload;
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
