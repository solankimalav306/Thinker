// Shows an artifact (a quiz, flashcards, a table or a timeline) inside the chat. It is drawn from checked data in a
// sealed frame that cannot reach the app, with citations checked against what the answer was really given,
// and only a few fixed actions allowed back.
import { TOKEN_MAP } from "./artifact-html.js";
import { specToText } from "./artifact-static.js";

let kitCssPromise = null;
// the design kit, plus what maths needs; both go into the frame as text, because the frame loads no stylesheets
function loadKitCss() {
  if (!kitCssPromise) {
    const get = (url) => fetch(url).then((r) => r.text()).catch(() => "");
    kitCssPromise = Promise.all([get("css/artifact-kit.css"), get("vendor/katex/katex.min.css")]).then(([kit, katex]) => `${kit}\n${katex}`);
  }
  return kitCssPromise;
}

const hashOf = (text) => { let h = 5381; for (let i = 0; i < text.length; i += 1) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0; return h.toString(36); };
function recall(key) { try { return JSON.parse(localStorage.getItem(key) || "null") || {}; } catch { return {}; } }
function remember(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage is a convenience */ } }

// Which of a spec's references the answer was really given, as { "Doc|2": true/false } plus the list that may open a page.
function checkSpecCitations(kind, spec, sources) {
  const allowed = new Set((sources || []).map((s) => `${String(s.doc).trim().toLowerCase()}|${Number(s.page)}`));
  const map = {};
  const valid = [];
  for (const c of globalThis.TKSpec?.citations(kind, spec) || []) {
    const at = c.lastIndexOf("|");
    const doc = c.slice(0, at).trim();
    const page = parseInt(c.slice(at + 1), 10);
    const ok = at > 0 && allowed.has(`${doc.toLowerCase()}|${page}`);
    map[c] = ok;
    if (ok) valid.push({ doc, page });
  }
  return { map, valid, invalid: Object.values(map).filter((ok) => !ok).length };
}

function isDark() {
  const explicit = document.documentElement.getAttribute("data-theme");
  if (explicit) return explicit === "dark";
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? true;
}

export function readTokens() {
  const style = getComputedStyle(document.documentElement);
  const tokens = {};
  for (const [token, variable] of Object.entries(TOKEN_MAP)) {
    const value = style.getPropertyValue(variable).trim();
    if (value) tokens[token] = value;
  }
  const dark = isDark();
  tokens["--tk-scheme"] = dark ? "dark" : "light";
  tokens["--tk-good"] = dark ? "#4ade80" : "#15803d";
  tokens["--tk-warn"] = dark ? "#fbbf24" : "#b45309";
  tokens["--tk-info"] = tokens["--tk-primary"] || (dark ? "#8b85ff" : "#4f46e5");
  return tokens;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function iconButton(icon, title, onClick) {
  const b = el("button", "art-btn");
  b.type = "button";
  b.title = title;
  b.setAttribute("aria-label", title);
  b.append(el("i", `fa-solid ${icon}`));
  b.addEventListener("click", onClick);
  return b;
}

// A frame showing one artifact. It reports its height and relays the few actions it is allowed to.
function mountFrame({ valid, onCite, minHeight = 80, maxHeight, label, kind, spec, state = null, citeMap = null, onState = null }) {
  const frame = document.createElement("iframe");
  frame.className = "art-iframe";
  frame.title = label;
  // scripts are allowed only so the frame's own bridge can run; the page it loads has a policy that
  // refuses everything else, and there is no same-origin access to the app
  frame.setAttribute("sandbox", "allow-scripts");
  frame.setAttribute("referrerpolicy", "no-referrer");
  frame.style.height = `${minHeight}px`;
  frame.src = "thinker-artifact://frame/artifact-frame.html";
  const cites = new Set(valid.map((c) => `${c.doc.toLowerCase()}|${c.page}`));

  const send = async () => {
    const css = await loadKitCss();
    frame.contentWindow?.postMessage({ type: "render", kind, spec, state: state || {}, cites: citeMap || {}, css, tokens: readTokens(), fit: !maxHeight }, "*");
  };

  const onMessage = (event) => {
    if (!frame.isConnected) { window.removeEventListener("message", onMessage); return; }
    if (event.source !== frame.contentWindow) return;
    const data = event.data || {};
    if (data.type === "ready") send();
    else if (data.type === "state" && data.value && typeof data.value === "object") onState?.(data.value);
    else if (data.type === "height" && Number.isFinite(data.value)) {
      const limit = maxHeight ? maxHeight() : Infinity;
      frame.style.height = `${Math.max(minHeight, Math.min(Math.ceil(data.value), limit))}px`;
    } else if (data.type === "action") {
      if (typeof data.cite === "string") {
        const at = data.cite.lastIndexOf("|");
        const doc = data.cite.slice(0, at).trim();
        const page = parseInt(data.cite.slice(at + 1), 10);
        // only a citation that passed the check can open anything
        if (at > 0 && cites.has(`${doc.toLowerCase()}|${page}`)) onCite?.({ doc, page });
      } else if (data.action === "copy" && typeof data.text === "string" && data.text) {
        navigator.clipboard?.writeText(data.text.slice(0, 5000)).catch(() => {});
      }
    }
  };
  window.addEventListener("message", onMessage);

  const retheme = new MutationObserver(() => frame.contentWindow?.postMessage({ type: "theme", tokens: readTokens() }, "*"));
  retheme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return frame;
}

// Quick ways to ask the AI for something made from an artifact, plus a box for anything else.
function askMenu(onAsk) {
  const wrap = el("span", "art-menu-wrap");
  const trigger = iconButton("fa-wand-magic-sparkles", "Ask the AI to change this or make something from it", () => {
    menu.hidden = !menu.hidden;
    if (!menu.hidden) {
      const r = trigger.getBoundingClientRect();
      menu.style.top = `${Math.round(r.bottom + 4)}px`;
      menu.style.right = `${Math.round(window.innerWidth - r.right)}px`;
      box.focus();
    }
  });
  trigger.setAttribute("aria-haspopup", "menu");
  const menu = el("div", "art-menu");
  menu.hidden = true;
  const run = (text) => { menu.hidden = true; onAsk(text); };
  for (const [label, icon, text] of [
    ["Make a quiz", "fa-circle-question", "Make a quiz from this artifact"],
    ["Make flashcards", "fa-clone", "Make flashcards from this artifact"],
    ["Make a table", "fa-table", "Make a table from this artifact"],
    ["Make a timeline", "fa-timeline", "Make a timeline from this artifact"]
  ]) {
    const item = el("button", "art-menu-item");
    item.type = "button";
    item.append(el("i", `fa-solid ${icon}`), document.createTextNode(` ${label}`));
    item.addEventListener("click", () => run(text));
    menu.append(item);
  }
  const box = el("input", "art-menu-input");
  box.type = "text";
  box.placeholder = "Or ask for a change\u2026";
  box.setAttribute("aria-label", "Ask for a change to this artifact");
  box.addEventListener("keydown", (e) => { if (e.key === "Enter" && box.value.trim()) { const t = box.value.trim(); box.value = ""; run(`Change this artifact: ${t}`); } });
  menu.append(box);
  const away = (e) => { if (!wrap.isConnected) document.removeEventListener("mousedown", away, true); else if (!wrap.contains(e.target)) menu.hidden = true; };
  document.addEventListener("mousedown", away, true);
  wrap.append(trigger, menu);
  return wrap;
}

export function createArtifactView({ title, spec = null, error = "", complete = true, sources, onCite, onAsk = null, state = null, kind = "table" }) {
  const box = el("section", "art-frame");
  box.setAttribute("aria-label", `Artifact: ${title}`);
  const known = globalThis.TKSpec?.TYPES?.[kind];

  const head = el("div", "art-head");
  const heading = el("div", "art-title");
  heading.append(el("i", `fa-solid ${known?.icon || "fa-wand-magic-sparkles"}`), el("strong", "", title), el("span", "art-badge", known ? `${known.label} \u00b7 AI-generated` : "AI-generated"));
  const tools = el("div", "art-tools");
  head.append(heading, tools);
  box.append(head);

  if (error || !spec || !known) {
    box.append(el("p", "art-empty", `This ${known?.label?.toLowerCase() || "artifact"} could not be shown. ${error || "It is not a kind this app can draw."}`));
    return box;
  }

  const citeInfo = checkSpecCitations(kind, spec, sources);
  // ticks and answers are remembered on this computer, so reopening the chat keeps them
  const stateKey = `thinker.artstate.${hashOf(JSON.stringify(spec))}`;
  let current = state && typeof state === "object" ? state : recall(stateKey);
  const saveState = (value) => { current = value; remember(stateKey, value); };
  const live = { kind, spec, citeMap: citeInfo.map, onState: saveState };

  box.append(mountFrame({ valid: citeInfo.valid, onCite, label: title, maxHeight: () => Math.max(360, window.innerHeight * 0.7), state: current, ...live }));
  if (!complete) box.append(el("p", "art-note", "The reply was cut off, so this may be unfinished."));
  if (citeInfo.invalid) box.append(el("p", "art-note", `${citeInfo.invalid} reference${citeInfo.invalid === 1 ? "" : "s"} could not be checked against the sources and ${citeInfo.invalid === 1 ? "is" : "are"} shown dashed.`));

  const foot = el("div", "art-foot");
  const bigger = el("button", "art-more");
  bigger.type = "button";
  bigger.append(el("i", "fa-solid fa-up-right-and-down-left-from-center"), document.createTextNode(" Open larger"));
  bigger.addEventListener("click", () => openLarge({ title, valid: citeInfo.valid, onCite, live, getState: () => current }));
  foot.append(bigger);
  box.append(foot);

  if (onAsk) tools.append(askMenu(onAsk));
  tools.append(iconButton("fa-copy", "Copy as text", () => navigator.clipboard?.writeText(specToText(kind, spec)).catch(() => {})));
  return box;
}

function openLarge({ title, valid, onCite, live, getState }) {
  const overlay = el("div", "art-overlay");
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", title);
  const panel = el("div", "art-overlay-panel");
  const bar = el("div", "art-head");
  const heading = el("div", "art-title");
  heading.append(el("strong", "", title), el("span", "art-badge", "AI-generated"));
  const close = iconButton("fa-xmark", "Close", () => done());
  bar.append(heading, close);
  const frame = mountFrame({ valid, onCite: (c) => { done(); onCite?.(c); }, label: title, minHeight: 200, maxHeight: () => window.innerHeight * 0.82, state: getState(), ...live });
  panel.append(bar, frame);
  overlay.append(panel);
  const onKey = (e) => { if (e.key === "Escape") { e.stopPropagation(); done(); } };
  const done = () => { document.removeEventListener("keydown", onKey, true); overlay.remove(); };
  overlay.addEventListener("mousedown", (e) => { if (e.target === overlay) done(); });
  document.addEventListener("keydown", onKey, true);
  document.body.append(overlay);
  close.focus();
}
