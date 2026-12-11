// GT Capture — watches translate.google.com and saves source/result pairs
// to the lang backend (POST /translator/v1/api/captures). Ported from the
// first no-build capture-ext; settings live in chrome.storage.local and are
// shared with the side panel.
//
// Google's page is obfuscated Angular; selectors drift. Everything fragile
// lives in SELECTORS below — when capture stops working, fix it here first.

const DEFAULTS = { enabled: true, backend: "http://127.0.0.1:8787" };

const SELECTORS = {
  // source input (textarea on desktop, textarea/contenteditable on /m/)
  source: ["textarea[aria-label]", "div[contenteditable][aria-label]", "#source"],
  // result container (desktop shows one result box with data-result-index)
  result: [
    "span[data-language-for-alternatives]",
    "div[data-result-index] span[jsaction]",
    "div[data-result-index]",
    "span[jsaction][data-language-for-translations]",
    "div[aria-live] span",
  ],
};

const DEBOUNCE_MS = 800;
const MAX_TEXT = 60000;

interface Cfg {
  enabled: boolean;
  backend: string;
}

let cfg: Cfg = { ...DEFAULTS };
let timer: ReturnType<typeof setTimeout> | null = null;
let lastFingerprint: string | null = null;
let stableOnce = false;

function textOf(el: Element | null): string {
  return (el?.textContent || "").replace(/\u200b/g, "").trim();
}

function pick(selectorList: string[]): string | null {
  for (const sel of selectorList) {
    for (const el of document.querySelectorAll(sel)) {
      const t = textOf(el);
      if (t) return t;
    }
  }
  return null;
}

function langPair(): { source: string; target: string } | null {
  // URL is the most stable source: ?sl=en&tl=ru
  try {
    const q = new URLSearchParams(location.search);
    const sl = q.get("sl");
    const tl = q.get("tl");
    if (tl) return { source: sl || "auto", target: tl };
  } catch {
    /* ignore */
  }
  return null;
}

function toast(message: string, ok: boolean): void {
  let el = document.getElementById("gtc-toast");
  if (!el) {
    el = document.createElement("div");
    el.id = "gtc-toast";
    el.style.cssText =
      "position:fixed;bottom:16px;right:16px;z-index:2147483647;" +
      "padding:6px 12px;border-radius:8px;font:13px system-ui;color:#fff;" +
      "background:#1e8e3e;box-shadow:0 2px 8px rgba(0,0,0,.3);" +
      "opacity:0;transition:opacity .2s;pointer-events:none";
    document.body.appendChild(el);
  }
  el.style.background = ok ? "#1e8e3e" : "#b3261e";
  el.textContent = message;
  el.style.opacity = "1";
  clearTimeout((el as any)._hide);
  (el as any)._hide = setTimeout(() => {
    el!.style.opacity = "0";
  }, 2000);
}

function save(sourceText: string, translatedText: string, pair: { source: string; target: string }): void {
  fetch(`${cfg.backend}/translator/v1/api/captures`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      source_text: sourceText.slice(0, MAX_TEXT),
      translated_text: translatedText.slice(0, MAX_TEXT),
      source_lang: pair.source,
      target_lang: pair.target,
      origin_url: location.origin + location.pathname,
    }),
  })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error("HTTP " + r.status))))
    .then((j: any) => toast(j.duplicate ? "GT Capture: duplicate" : "GT Capture: saved ✓", true))
    .catch((e) => {
      console.warn("GT Capture save failed:", e);
      toast("GT Capture: save failed", false);
    });
}

function check(): void {
  if (!cfg.enabled) return;
  const source = pick(SELECTORS.source);
  const result = pick(SELECTORS.result);
  const pair = langPair();
  if (!source || !result || !pair) return;
  // Result containers sometimes briefly mirror the source while
  // translating — only save once the pair actually differs.
  if (source === result) return;

  const fp = JSON.stringify([pair.source, pair.target, source, result]);
  if (fp !== lastFingerprint) {
    lastFingerprint = fp;
    stableOnce = false; // wait one more quiet tick before saving
    return;
  }
  if (stableOnce) return; // already saved this exact pair
  stableOnce = true;
  save(source, result, pair);
}

function onMutate(): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(check, DEBOUNCE_MS);
}

chrome.storage.local.get(DEFAULTS, (stored) => {
  cfg = { ...DEFAULTS, ...stored };
  new MutationObserver(onMutate).observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
  });
  onMutate();
});

chrome.storage.onChanged.addListener((changes) => {
  for (const [k, v] of Object.entries(changes)) {
    if (k === "enabled" || k === "backend") (cfg as any)[k] = v.newValue;
  }
  if (!cfg.enabled) {
    if (timer) clearTimeout(timer);
    stableOnce = false;
  }
});
