import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, TranslateResult } from './core/api';

@Component({
  imports: [FormsModule],
  selector: 'lang-root',
  styleUrl: './app.scss',
  templateUrl: './app.html',
})
export class App {
  private readonly api = inject(Api);

  protected readonly text = signal('');
  protected readonly result = signal<TranslateResult | null>(null);
  protected readonly error = signal('');
  protected readonly busy = signal(false);

  protected async translate(): Promise<void> {
    const q = this.text().trim();
    if (!q || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      this.result.set(await this.api.translate(q));
    } catch (e) {
      const status = e instanceof Object && 'status' in e ? `HTTP ${(e as { status: number }).status}` : String(e);
      this.error.set(`Translate failed (${status}) — retrying may help (flaky remote DB).`);
    } finally {
      this.busy.set(false);
    }
  }
}
