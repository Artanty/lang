import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

// Deploy-time env (safe-api-v2 row, written to the slave .env by serf);
// falls back to the live snapdeploy back.
const BASE =
  (typeof process !== 'undefined' && process.env?.['PRJ_LANG_BACK_URL']) ||
  'https://info-for-garvell-d118e.containers.snapdeploy.app';

export interface TranslateResult {
  source_text: string;
  translated_text: string;
  from_lang: string;
  to_lang: string;
  from_cache?: boolean;
}

@Injectable({ providedIn: 'root' })
export class Api {
  private readonly http = inject(HttpClient);

  translate(q: string, from = 'auto', to = 'ru'): Promise<TranslateResult> {
    return firstValueFrom(
      this.http.post<TranslateResult>(`${BASE}/translator/v1/api/translate`, {
        q,
        from,
        to,
        engine: 'google-gtx',
      }),
    );
  }
}
