import { Component, ElementRef, OnInit, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FeatSlotDirective } from './feat-slot.directive';
import { Api, HistoryItem, Language, TranslateResult } from './core/api';

const DEFAULT_TO = 'ru';

@Component({
  imports: [FormsModule, FeatSlotDirective],
  selector: 'lang-root',
  styleUrl: './app.scss',
  templateUrl: './app.html',
})
export class App implements OnInit {
  private readonly api = inject(Api);

  protected readonly loading = this.api.loading;

  protected readonly languages = signal<Language[]>([]);
  protected readonly text = signal('');
  protected readonly from = signal('auto');
  protected readonly to = signal(DEFAULT_TO);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly result = signal<TranslateResult | null>(null);
  protected readonly listMode = signal<'history' | 'favorites'>('history');
  protected readonly history = signal<HistoryItem[]>([]);
  protected readonly editId = signal<number | null>(null);
  protected readonly editSrc = signal('');
  protected readonly editTrans = signal('');
  private readonly busyRef = { current: false };
  private readonly inputEl = viewChild.required<ElementRef<HTMLTextAreaElement>>('input');

  ngOnInit(): void {
    this.api.languages().then((b) => this.languages.set(b.languages)).catch(() => {});
    this.refresh();
  }

  private refresh(): void {
    const fav = this.listMode() === 'favorites';
    this.api.history(fav).then((b) => this.history.set(b.items)).catch(() => this.history.set([]));
  }

  protected async translate(): Promise<void> {
    const src = this.text().trim();
    if (!src || !this.to() || this.busyRef.current) return;
    this.busyRef.current = true;
    this.busy.set(true);
    this.error.set('');
    try {
      const res = await this.api.translate(src, this.from(), this.to());
      this.result.set(res);
      if (res.target_flipped) this.to.set(res.target_lang);
      this.refresh();
    } catch (e) {
      this.error.set(String(e instanceof Error ? e.message : e));
    } finally {
      this.busyRef.current = false;
      this.busy.set(false);
    }
  }

  protected swap(): void {
    const left = this.from() === 'auto' ? this.result()?.detected_lang || 'en' : this.from();
    this.from.set(this.to());
    this.to.set(left);
  }

  protected clear(): void {
    this.text.set('');
    this.result.set(null);
    this.error.set('');
    this.inputEl().nativeElement.focus();
  }

  protected useAlt(alt: string): void {
    const left = this.from() === 'auto' ? this.result()?.detected_lang || 'en' : this.from();
    this.from.set(this.to());
    this.to.set(left);
    this.text.set(alt);
    void this.translate();
  }

  protected async star(id: number): Promise<void> {
    await this.api.toggleFavorite(id).catch(() => {});
    this.refresh();
  }

  protected async remove(id: number): Promise<void> {
    await this.api.deleteHistoryItem(id).catch(() => {});
    this.refresh();
  }

  protected showList(mode: 'history' | 'favorites'): void {
    this.listMode.set(mode);
    this.editId.set(null);
    this.refresh();
  }

  protected startEdit(h: HistoryItem): void {
    this.editId.set(h.id);
    this.editSrc.set(h.source_text);
    this.editTrans.set(h.translated_text);
  }

  protected async saveEdit(): Promise<void> {
    const id = this.editId();
    if (id == null) return;
    await this.api
      .editHistoryItem(id, { source_text: this.editSrc(), translated_text: this.editTrans() })
      .catch(() => {});
    this.editId.set(null);
    this.refresh();
  }
}
