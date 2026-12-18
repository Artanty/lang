/** feat web-features runtime — the stat@web pattern ported to Angular.
 *
 * Which features mount is DEPLOY CONFIG, not code: serf master writes public/feat.json
 * from this project's safe FEAT_* rows (the backend-slots convention, web side) and the
 * app fetches it SAME-ORIGIN at runtime — no backend round-trip, no baked envs. The
 * generated row shape is the plst/stat FeatureConfig:
 *   {slot, id, element?, baseUrl, version, namespace, attrs?}
 * Everything fails silent by design — a broken config/feature never breaks the page. */

export interface FeatureConfig {
  slot: string;
  id: string;
  element?: string;
  baseUrl: string;
  version: string;
  namespace: string;
  attrs?: Record<string, string>;
}

let featJsonPromise: Promise<FeatureConfig[]> | null = null;

/** The runtime rows (cached; always resolves — a missing/broken file = no rows). */
export function featJsonRows(): Promise<FeatureConfig[]> {
  if (!featJsonPromise) {
    featJsonPromise = fetch('/feat.json', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : { features: [] }))
      .then((cfg: { features?: unknown }) =>
        Array.isArray(cfg.features) ? (cfg.features as FeatureConfig[]) : [],
      )
      .catch(() => [] as FeatureConfig[]);
  }
  return featJsonPromise;
}

// One script per URL no matter how many slots render.
const loadedScripts = new Map<string, Promise<void>>();

function loadScript(url: string): Promise<void> {
  let promise = loadedScripts.get(url);
  if (!promise) {
    promise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = url;
      script.onload = () => resolve();
      script.onerror = () => {
        loadedScripts.delete(url); // allow a retry after a network blip
        reject(new Error(`feature script failed to load: ${url}`));
      };
      document.head.appendChild(script);
    });
    loadedScripts.set(url, promise);
  }
  return promise;
}

// Per-base warm promise (shared by all rows from the same host).
const warmHosts = new Map<string, Promise<void>>();

/** The feat host (feat.twc1.net) is a cold Passenger app: after idle the first request
 * burst fails fast at connection level — script tags die, the feature chain is dead.
 * Poll the cheap /manifest.json until it answers, bounded at 60s; always resolves. */
function featHostReady(base: string): Promise<void> {
  let warm = warmHosts.get(base);
  if (!warm) {
    warm = new Promise<void>((resolve) => {
      const startedAt = Date.now();
      const ping = () =>
        fetch(`${base}/manifest.json`, { cache: 'no-store' }).then(
          (r) => {
            if (r.ok || Date.now() - startedAt > 60000) resolve();
            else setTimeout(ping, 1000);
          },
          () => {
            if (Date.now() - startedAt > 60000) resolve();
            else setTimeout(ping, 1000);
          },
        );
      ping();
    });
    warmHosts.set(base, warm);
  }
  return warm;
}

/** Load a row's bundle, then append its element (with attrs) into `host`.
 * Script-only rows (no element) load the bundle and render nothing. */
export async function mountFeature(row: FeatureConfig, host: HTMLElement): Promise<void> {
  const base = row.baseUrl.replace(/\/+$/, '');
  await featHostReady(base);
  await loadScript(`${base}/${row.id}/${row.version}/${row.namespace}/`);
  if (!row.element) return;
  const el = document.createElement(row.element);
  for (const [k, v] of Object.entries(row.attrs ?? {})) el.setAttribute(k, v);
  host.appendChild(el);
}
