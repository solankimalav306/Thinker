// ThinkerTex's own preferences (editor size, wrapping, auto-compile, which panes are open, restoring tabs).
// Kept in this window's local storage. Changing one tells every open project through a "tt-prefs" event.
const KEY = "thinkertex.prefs";

export const PREF_DEFAULTS = Object.freeze({
  fontSize: 14,
  wrap: true,
  autoCompile: true,
  restoreTabs: true,
  theme: null, // a theme id (see tt-themes.js); null until the person picks one
  accent: null, // a #rrggbb accent colour over the theme, or null for the theme's own
  view: {} // { files, ask, preview } as last left by the person
});

function read() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "{}");
    return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  } catch {
    return {};
  }
}

function clean(key, value) {
  if (key === "fontSize") { const n = Math.round(Number(value)); return Number.isFinite(n) ? Math.min(22, Math.max(10, n)) : PREF_DEFAULTS.fontSize; }
  if (key === "wrap" || key === "autoCompile" || key === "restoreTabs") return Boolean(value);
  if (key === "theme") return typeof value === "string" && /^[a-z0-9-]{1,40}$/.test(value) ? value : null;
  if (key === "accent") return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : null;
  if (key === "view") return value && typeof value === "object" ? { files: value.files, ask: value.ask, preview: value.preview } : {};
  return value;
}

export function getPrefs() {
  const saved = read();
  const out = { ...PREF_DEFAULTS, view: {} };
  for (const key of Object.keys(PREF_DEFAULTS)) if (key in saved) out[key] = clean(key, saved[key]);
  return out;
}

export function setPref(key, value) {
  if (!(key in PREF_DEFAULTS)) return getPrefs();
  const next = { ...read(), [key]: clean(key, value) };
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage full or blocked: the change just won't last */ }
  window.dispatchEvent(new CustomEvent("tt-prefs", { detail: { key } }));
  return getPrefs();
}

export function resetPrefs() {
  try { localStorage.removeItem(KEY); } catch { /* nothing to clear */ }
  window.dispatchEvent(new CustomEvent("tt-prefs", { detail: { key: "*" } }));
  return getPrefs();
}

// Open projects (id and name), so the next start can bring them back.
const TABS_KEY = "thinkertex.tabs";
export function getSavedTabs() {
  try {
    const saved = JSON.parse(localStorage.getItem(TABS_KEY) || "{}");
    const items = Array.isArray(saved.items)
      ? saved.items.filter((x) => x && typeof x.id === "string").map((x) => ({ id: x.id, title: typeof x.title === "string" && x.title ? x.title : "Project" })).slice(0, 12)
      : [];
    return { items, active: typeof saved.active === "string" ? saved.active : null };
  } catch {
    return { items: [], active: null };
  }
}
export function saveTabs(items, active) {
  try { localStorage.setItem(TABS_KEY, JSON.stringify({ items, active })); } catch { /* not worth failing for */ }
}
