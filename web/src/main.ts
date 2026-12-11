/**
 * Preview host for the lang translator envelope.
 *
 * Mirrors the ext host's mounting contract (spec/02-sdui.md): render the
 * envelope's `card` value with the DivKit web client on the same major
 * version, sharing a `theme` global variable. The card's HTTP actions go
 * through plain window.fetch — lang back serves CORS * on every route.
 */

import { render } from '@divkitframework/divkit/client';
import type { DivJson, DivkitInstance, GlobalVariablesController, Theme } from '@divkitframework/divkit/client';
import { createGlobalVariablesController, createVariable } from '@divkitframework/divkit/client';
import '@divkitframework/divkit/dist/client.css';

const ENVELOPE_URL = new URLSearchParams(location.search).get('envelope')
    ?? '/translator/v1/sdui/envelope.json';

const host = document.getElementById('card-host') as HTMLElement;
const errBox = document.getElementById('err') as HTMLElement;
const themeBtn = document.getElementById('theme-toggle') as HTMLButtonElement;
const reloadBtn = document.getElementById('reload') as HTMLButtonElement;

const globals: GlobalVariablesController = createGlobalVariablesController();
const themeVariable = createVariable('theme', 'string', 'light');
globals.setVariable(themeVariable);

let theme: Theme = 'light';
let instance: DivkitInstance | null = null;

const applyTheme = (next: string): void => {
    if (next !== 'light' && next !== 'dark') return;
    theme = next;
    document.documentElement.dataset.theme = next;
    instance?.setTheme(next);
};

themeVariable.subscribe(applyTheme);

function showError(message: string): void {
    errBox.textContent = message;
    errBox.style.display = 'block';
}

function clearError(): void {
    errBox.style.display = 'none';
}

async function fetchEnvelope(): Promise<unknown> {
    const res = await fetch(ENVELOPE_URL, { cache: 'no-store' });
    if (!res.ok) throw new Error(`envelope fetch: HTTP ${res.status}`);
    const envelope = await res.json();
    if (!envelope?.card) throw new Error('envelope has no card');
    return envelope.card;
}

async function mount(): Promise<void> {
    const card = await fetchEnvelope();
    clearError();
    instance?.$destroy();
    host.replaceChildren();
    instance = render({
        target: host,
        id: 'translator',
        json: { card } as DivJson,
        platform: 'auto',
        theme,
        globalVariablesController: globals,
        onError: (details) => console.error('[divkit:translator]', details.error),
    });
}

themeBtn.addEventListener('click', () => {
    themeVariable.setValue(theme === 'light' ? 'dark' : 'light');
});

reloadBtn.addEventListener('click', () => {
    void mount().catch((e: unknown) => showError(String(e)));
});

// Enter in the card's editor = Translate; Shift+Enter = newline.
// The envelope is pure data (no key handlers exist in DivKit), so the
// hosting page provides this — the ext side panel doesn't have it (v1).
// Capture phase + stopPropagation: DivKit's own editor handler listens on
// the element and inserts a newline programmatically (not a default
// action), so preventDefault alone is not enough — the event must never
// reach it.
document.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key !== 'Enter' || e.shiftKey) return;
    const t = e.target as HTMLElement | null;
    if (!t || !host.contains(t)) return;
    // Enter on a focused button/chip should activate that control, not translate
    if (t.closest('button')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const button = [...host.querySelectorAll('button')].find((b) =>
        (b.textContent || '').trim().startsWith('Translate')
    );
    button?.click();
}, true);

void mount().catch((e: unknown) => showError(String(e)));
