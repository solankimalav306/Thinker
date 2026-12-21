// ThinkerTex as its own app: a tab for each open project (plus the project list), settings, and a light/dark switch.
// Every project tab is a complete studio of its own, so several projects can be open and compiling at once.
import { createTexStudio } from "./tex-studio.js";
import { ACCENT_PRESETS } from "./theme.js";
import { THEMES, applyAppearance, resolveTheme, counterpart, previewOf, isHex } from "./tt-themes.js";
import { getTheme, getApiProfiles, upsertApiProfile, getActiveApiProfileId, setActiveApiProfileId, DEFAULT_CHAT_MODEL } from "./state.js";
import { getPrefs, setPref, resetPrefs, getSavedTabs, saveTabs } from "./tt-prefs.js";

const api = window.electronAPI;
const toast = document.getElementById("status-toast");
const toastText = document.getElementById("status-text");
const MAX_TABS = 12;

function toastIconFor(text) {
  if (/failed|could not|can't|cannot|error|missing|no model|unable/i.test(text)) return "fa-triangle-exclamation";
  if (/(saved|deleted|updated|added|copied|done|ready\.?|loaded|opened|created|imported)/i.test(text)) return "fa-circle-check";
  return "fa-circle-info";
}

function setStatus(text) {
  toastText.textContent = String(text || "");
  const icon = toast.querySelector("i");
  if (icon) icon.className = `fa-solid ${toastIconFor(text)}`;
  toast.classList.add("show");
  clearTimeout(toast.hideTimeout);
  toast.hideTimeout = setTimeout(() => toast.classList.remove("show"), 4000);
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

async function call(promise) {
  const result = await promise;
  if (!result?.ok) throw new Error(result?.error || "Something went wrong.");
  return result.value;
}

// ====================================================================================== tabs
const root = document.getElementById("tex-root");
const tabBar = document.getElementById("tt-tabs");
const tabs = []; // { key, id, title, pane, studio, loaded, home }
let active = null;

function makePane() {
  const pane = el("div", "tt-pane");
  pane.hidden = true;
  root.append(pane);
  return pane;
}

function persistTabs() {
  saveTabs(tabs.filter((t) => !t.home).map((t) => ({ id: t.id, title: t.title })), active && !active.home ? active.id : null);
}

function renderTabs() {
  tabBar.textContent = "";
  for (const tab of tabs) {
    const item = el("div", "tt-tab" + (tab === active ? " active" : ""));
    item.setAttribute("role", "presentation");
    const open = el("button", "tt-tab-main");
    open.type = "button";
    open.setAttribute("role", "tab");
    open.setAttribute("aria-selected", String(tab === active));
    open.title = tab.home ? "Your projects" : tab.title;
    open.append(el("i", `fa-solid ${tab.home ? "fa-table-cells-large" : "fa-pen-nib"}`), el("span", "tt-tab-title", tab.title));
    open.addEventListener("click", () => activate(tab));
    item.addEventListener("auxclick", (e) => { if (e.button === 1 && !tab.home) { e.preventDefault(); closeTab(tab); } });
    item.append(open);
    if (!tab.home) {
      const close = el("button", "tt-tab-close");
      close.type = "button";
      close.title = `Close ${tab.title} (Ctrl+W)`;
      close.setAttribute("aria-label", `Close ${tab.title}`);
      close.append(el("i", "fa-solid fa-xmark"));
      close.addEventListener("click", () => closeTab(tab));
      item.append(close);
    }
    tabBar.append(item);
  }
  const plus = el("button", "tt-tab-new");
  plus.type = "button";
  plus.title = "New project, or open another";
  plus.setAttribute("aria-label", "New project");
  plus.append(el("i", "fa-solid fa-plus"));
  plus.addEventListener("click", () => { activate(homeTab); homeTab.studio.showNewProject(null); });
  tabBar.append(plus);
}

function newStudio(pane, extra = {}) {
  return createTexStudio({ container: pane, setStatus, go: () => {}, onItem: () => {}, tabbed: true, openInTab: openProjectTab, ...extra });
}

function activate(tab) {
  if (!tab) return;
  active = tab;
  for (const t of tabs) t.pane.hidden = t !== tab;
  if (!tab.loaded) { tab.loaded = true; tab.studio.openProject(tab.id); }
  if (tab.home) tab.studio.refreshList?.();
  renderTabs();
  persistTabs();
  requestAnimationFrame(() => tab.studio.onShown?.());
}

function addProjectTab(id, title = "Opening…") {
  const tab = { key: `p-${id}`, id, title, pane: makePane(), studio: null, loaded: false, home: false };
  tab.studio = newStudio(tab.pane, {
    onOpened: (project) => { tab.title = project.name; renderTabs(); persistTabs(); },
    onOpenFailed: () => closeTab(tab)
  });
  tabs.push(tab);
  return tab;
}

function openProjectTab(id) {
  const existing = tabs.find((t) => !t.home && t.id === id);
  if (existing) { activate(existing); return; }
  if (tabs.length > MAX_TABS) { setStatus(`Close a tab first. ${MAX_TABS} projects can be open at once.`); return; }
  activate(addProjectTab(id));
}

async function closeTab(tab) {
  if (!tab || tab.home) return;
  const index = tabs.indexOf(tab);
  if (index < 0) return;
  tabs.splice(index, 1);
  await tab.studio.destroy();
  tab.pane.remove();
  if (active === tab) activate(tabs[Math.min(index, tabs.length - 1)] || homeTab);
  else { renderTabs(); persistTabs(); }
}

function cycle(step) {
  const i = tabs.indexOf(active);
  activate(tabs[(i + step + tabs.length) % tabs.length]);
}

document.addEventListener("keydown", (event) => {
  const mod = event.ctrlKey || event.metaKey;
  if (!mod || event.altKey) return;
  if (event.key.toLowerCase() === "w" && active && !active.home) { event.preventDefault(); closeTab(active); }
  else if (event.key === "Tab") { event.preventDefault(); cycle(event.shiftKey ? -1 : 1); }
}, true);

const homeTab = { key: "home", id: null, title: "Projects", pane: makePane(), studio: null, loaded: true, home: true };
homeTab.studio = newStudio(homeTab.pane);
tabs.push(homeTab);
homeTab.studio.showHome();

// ============================================================================== settings
function field(label, input, hint) {
  const wrap = el("label", "tt-field");
  wrap.append(el("span", "tt-field-label", label), input);
  if (hint) wrap.append(el("small", "", hint));
  return wrap;
}

function checkRow(label, checked, onChange, hint) {
  const row = el("label", "tt-check");
  const box = el("input");
  box.type = "checkbox";
  box.checked = checked;
  box.addEventListener("change", () => onChange(box.checked));
  const text = el("span", "");
  text.append(el("strong", "", label));
  if (hint) text.append(el("small", "", hint));
  row.append(box, text);
  return row;
}

function sectionGeneral() {
  const box = el("div", "tt-section");
  box.append(checkRow("Reopen my projects when ThinkerTex starts", getPrefs().restoreTabs, (v) => setPref("restoreTabs", v), "Each project that is open comes back in its own tab."));
  const reset = el("button", "btn", "Reset all preferences");
  reset.type = "button";
  reset.addEventListener("click", () => { resetPrefs(); setStatus("Preferences reset."); openSettings("general"); });
  box.append(reset);
  return box;
}

function sectionAppearance() {
  const box = el("div", "tt-section");
  const prefs = getPrefs();
  const current = resolveTheme(prefs.theme, getTheme());
  box.append(el("p", "tt-note", "A colour theme restyles the whole app and the code editor. The light/dark button next to the gear switches to the matching theme."));

  const grid = el("div", "tt-theme-grid");
  grid.setAttribute("role", "radiogroup");
  grid.setAttribute("aria-label", "Colour theme");
  for (const theme of THEMES) {
    const p = previewOf(theme);
    const card = el("button", "tt-theme-card" + (theme.id === current.id ? " active" : ""));
    card.type = "button";
    card.setAttribute("role", "radio");
    card.setAttribute("aria-checked", String(theme.id === current.id));
    const sample = el("span", "tt-theme-sample");
    sample.style.background = p.bg;
    sample.style.borderColor = p.surface;
    const bar = el("span", "tt-theme-bar");
    bar.style.background = p.surface;
    sample.append(bar);
    for (const [color, width] of [[p.kw, "58%"], [p.str, "42%"], [p.num, "68%"], [p.text, "34%"]]) {
      const line = el("i");
      line.style.background = color;
      line.style.width = width;
      sample.append(line);
    }
    card.append(sample, el("span", "tt-theme-name", theme.name));
    card.addEventListener("click", () => { setPref("theme", theme.id); show("appearance"); });
    grid.append(card);
  }
  box.append(grid);

  const accent = el("div", "tt-field");
  accent.append(el("span", "tt-field-label", "Accent colour"));
  const row = el("div", "tt-accents");
  const dot = (label, color, active, onClick) => {
    const b = el("button", "tt-accent-dot" + (active ? " active" : ""));
    b.type = "button";
    b.title = label;
    b.setAttribute("aria-label", label);
    b.setAttribute("aria-pressed", String(active));
    if (color) b.style.background = color;
    else b.append(el("i", "fa-solid fa-rotate-left"));
    b.addEventListener("click", onClick);
    return b;
  };
  row.append(dot("The theme's own accent", null, !prefs.accent, () => { setPref("accent", null); show("appearance"); }));
  for (const preset of ACCENT_PRESETS) row.append(dot(preset.name, preset.value, prefs.accent === preset.value.toLowerCase(), () => { setPref("accent", preset.value); show("appearance"); }));
  const custom = el("input", "tt-accent-custom");
  custom.type = "color";
  custom.title = "Pick any colour";
  custom.setAttribute("aria-label", "Pick any accent colour");
  custom.value = isHex(prefs.accent) ? prefs.accent : (current.ui?.accent || "#ffd23f");
  custom.addEventListener("input", () => setPref("accent", custom.value));
  row.append(custom);
  accent.append(row, el("small", "", "Used for the main buttons, the cursor and the selection."));
  box.append(accent);
  return box;
}

function sectionEditor() {
  const box = el("div", "tt-section");
  const prefs = getPrefs();
  const size = el("input");
  size.type = "range";
  size.min = "10";
  size.max = "22";
  size.step = "1";
  size.value = String(prefs.fontSize);
  const value = el("span", "tt-range-value", `${prefs.fontSize} px`);
  size.addEventListener("input", () => { value.textContent = `${size.value} px`; setPref("fontSize", Number(size.value)); });
  const row = el("div", "tt-range");
  row.append(size, value);
  box.append(field("Code size", row));
  box.append(checkRow("Wrap long lines", prefs.wrap, (v) => setPref("wrap", v)));
  box.append(checkRow("Compile automatically as I type", prefs.autoCompile, (v) => setPref("autoCompile", v), "A moment after you stop typing. You can always press Ctrl+Enter."));
  return box;
}

function sectionEngine() {
  const box = el("div", "tt-section");
  const status = el("p", "tt-note", "Checking…");
  const run = el("button", "btn primary", "Set up now");
  run.type = "button";
  run.hidden = true;
  const refresh = async () => {
    try {
      const engine = await call(api.tex.engine());
      if (!engine.found) { status.textContent = "The LaTeX engine is missing from this install. Reinstalling ThinkerTex restores it."; run.hidden = true; }
      else if (engine.prepared) { status.textContent = "Ready. ThinkerTex compiles on this computer, and works offline."; run.hidden = true; }
      else { status.textContent = "One-time setup needed: ThinkerTex downloads the LaTeX packages it uses (about 40 MB). After that it works offline."; run.hidden = false; }
    } catch (error) { status.textContent = error.message; }
  };
  run.addEventListener("click", async () => {
    run.disabled = true;
    status.textContent = "Downloading the LaTeX packages. This can take a minute…";
    const stop = api.tex.onSetupProgress?.(({ seconds }) => { status.textContent = `Downloading the LaTeX packages… ${seconds || 0}s`; });
    try { await call(api.tex.setup()); setStatus("The LaTeX engine is ready."); }
    catch (error) { setStatus(error.message); }
    stop?.();
    run.disabled = false;
    refresh();
  });
  box.append(el("p", "tt-note", "ThinkerTex builds your PDF with Tectonic, a small LaTeX engine that runs on this computer."), status, run);
  refresh();
  return box;
}

function sectionAi() {
  const box = el("div", "tt-section");
  const current = getApiProfiles().find((p) => p.id === getActiveApiProfileId()) || getApiProfiles()[0] || null;
  box.append(el("p", "tt-note", "Ask AI uses this model to write LaTeX. The key is stored encrypted on this computer and is only sent to the model you choose."));
  const format = el("select");
  format.append(new Option("Gemini", "gemini"), new Option("OpenAI-compatible (or a local model)", "openai"));
  format.value = current?.format === "openai" || current?.format === "openai-compatible" ? "openai" : "gemini";
  const key = el("input");
  key.type = "password";
  key.autocomplete = "off";
  key.placeholder = current ? "Saved. Type to replace it." : "Paste your key";
  const model = el("input");
  model.type = "text";
  model.value = current?.model || DEFAULT_CHAT_MODEL;
  const url = el("input");
  url.type = "text";
  url.placeholder = "https://… (only for OpenAI-compatible)";
  url.value = current?.url || "";
  const urlRow = field("Address", url);
  const syncUrl = () => { urlRow.hidden = format.value !== "openai"; };
  format.addEventListener("change", syncUrl);
  syncUrl();
  box.append(field("Provider", format), field("Key", key), field("Model", model), urlRow);
  const save = el("button", "btn primary", "Save model");
  save.type = "button";
  save.addEventListener("click", () => {
    const id = current?.id || `tt-${Date.now().toString(36)}`;
    const typedKey = key.value.trim();
    if (!typedKey && !current) { setStatus("Paste a key first."); key.focus(); return; }
    // an empty key box keeps the saved key
    upsertApiProfile({ id, label: "ThinkerTex AI", key: typedKey || current?.key || "", format: format.value, url: url.value.trim(), model: model.value.trim() || DEFAULT_CHAT_MODEL });
    setActiveApiProfileId(id);
    setStatus("AI model saved.");
    key.value = "";
    window.dispatchEvent(new Event("tt-model-changed"));
  });
  box.append(save);
  return box;
}

function sectionOverleaf() {
  const box = el("div", "tt-section");
  box.append(el("p", "tt-note", "On the project list, choose Import from Overleaf and paste a project link. A window opens on Overleaf where you sign in yourself; ThinkerTex never sees your password. It then downloads the project's source as a new local copy. The Overleaf project is not changed."));
  box.append(el("p", "tt-note", "You can also download the source zip from Overleaf yourself (Menu, Download, Source) and use Open a .zip."));
  const out = el("button", "btn", "Sign out of Overleaf");
  out.type = "button";
  out.addEventListener("click", async () => {
    try { await call(api.tex.overleafSignOut()); setStatus("Signed out of Overleaf."); } catch (error) { setStatus(error.message); }
  });
  box.append(el("p", "tt-note", "The sign-in is kept in a separate space inside ThinkerTex so you do not have to repeat it."), out);
  return box;
}

function sectionAbout() {
  const box = el("div", "tt-section");
  const version = el("p", "tt-note", "ThinkerTex");
  api.getVersion?.().then((v) => { version.textContent = `ThinkerTex ${v}`; }).catch(() => {});
  box.append(version, el("p", "tt-note", "Write LaTeX with a live PDF preview and an AI that writes and compiles for you. Part of Thinker."));
  return box;
}

const SECTIONS = [
  { id: "general", label: "General", icon: "fa-sliders", build: sectionGeneral },
  { id: "appearance", label: "Appearance", icon: "fa-palette", build: sectionAppearance },
  { id: "editor", label: "Editor", icon: "fa-code", build: sectionEditor },
  { id: "engine", label: "LaTeX engine", icon: "fa-gears", build: sectionEngine },
  { id: "ai", label: "AI model", icon: "fa-wand-magic-sparkles", build: sectionAi },
  { id: "overleaf", label: "Overleaf", icon: "fa-cloud-arrow-down", build: sectionOverleaf },
  { id: "about", label: "About", icon: "fa-circle-info", build: sectionAbout }
];

let settingsOpen = null;
let show = () => {};
function openSettings(section = "general") {
  settingsOpen?.close();
  const backdrop = el("div", "tt-dialog-backdrop");
  const box = el("div", "tt-dialog tt-settings");
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.setAttribute("aria-label", "Settings");
  const nav = el("nav", "tt-settings-nav");
  const body = el("div", "tt-settings-body");
  const title = el("h2", "");
  show = (id) => {
    const found = SECTIONS.find((s) => s.id === id) || SECTIONS[0];
    title.textContent = found.label;
    body.textContent = "";
    body.append(found.build());
    nav.querySelectorAll("button").forEach((b) => b.classList.toggle("active", b.dataset.id === found.id));
  };
  for (const s of SECTIONS) {
    const b = el("button", "tt-settings-link");
    b.type = "button";
    b.dataset.id = s.id;
    b.append(el("i", `fa-solid ${s.icon}`), document.createTextNode(` ${s.label}`));
    b.addEventListener("click", () => show(s.id));
    nav.append(b);
  }
  const main = el("div", "tt-settings-main");
  const done = el("button", "btn primary", "Done");
  done.type = "button";
  const foot = el("div", "tt-dialog-actions");
  foot.append(done);
  main.append(title, body, foot);
  box.append(nav, main);
  backdrop.append(box);
  const onKey = (e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
  const close = () => { document.removeEventListener("keydown", onKey, true); backdrop.remove(); settingsOpen = null; };
  done.addEventListener("click", close);
  backdrop.addEventListener("mousedown", (e) => { if (e.target === backdrop) close(); });
  document.addEventListener("keydown", onKey, true);
  document.body.append(backdrop);
  settingsOpen = { close };
  show(section);
  done.focus();
}

// ================================================================================ start
const appearance = () => applyAppearance({ theme: getPrefs().theme, accent: getPrefs().accent, legacyMode: getTheme() });
appearance();
window.addEventListener("tt-prefs", (e) => { if (["theme", "accent", "*"].includes(e.detail?.key)) appearance(); });
document.getElementById("tt-settings").addEventListener("click", () => openSettings("general"));
document.getElementById("tt-theme").addEventListener("click", () => setPref("theme", counterpart(resolveTheme(getPrefs().theme, getTheme())).id));
window.addEventListener("tt-open-settings", (e) => openSettings(e.detail?.section || "ai"));
document.addEventListener("visibilitychange", () => { if (document.hidden) for (const t of tabs) t.studio.flush?.(); });
window.addEventListener("beforeunload", () => { for (const t of tabs) t.studio.flush?.(); });
// thinkertex://new from Thinker opens the "new project" page
api.onLink?.((link) => { if (link?.action === "new") { activate(homeTab); homeTab.studio.showNewProject(null); } });

// bring back the projects that were open last time (each loads when its tab is first shown)
const saved = getPrefs().restoreTabs ? getSavedTabs() : { items: [], active: null };
const restored = new Set();
for (const item of saved.items.slice(0, MAX_TABS)) { if (!restored.has(item.id)) { restored.add(item.id); addProjectTab(item.id, item.title); } }
activate(tabs.find((t) => !t.home && t.id === saved.active) || homeTab);
