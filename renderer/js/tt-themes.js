// Colour themes for ThinkerTex: the whole app and the editor's syntax colours.
// Each theme is a small set of colours that is turned into the app's own CSS variables (see css/tokens.css), so every
// screen follows it. The two Thinker themes use the built-in palette untouched. An accent colour chosen by the person
// sits on top of any theme.
import { accentColors } from "./theme.js";

const HEX = /^#[0-9a-f]{6}$/i;
export const isHex = (value) => HEX.test(String(value || ""));

// ui: app colours. syn: editor syntax colours. mode: whether it is a dark or a light theme (for scrollbars, forms, dialogs).
export const THEMES = [
  {
    id: "thinker-dark", name: "Thinker Dark", mode: "dark", pair: "thinker-light", ui: null, syn: null,
    preview: { bg: "#121120", surface: "#1a1930", text: "#f3f0e6", accent: "#ffd23f", kw: "#ffd23f", str: "#16a34a", num: "#d97706" }
  },
  {
    id: "thinker-light", name: "Thinker Light", mode: "light", pair: "thinker-dark", ui: null, syn: null,
    preview: { bg: "#f4f1e9", surface: "#fbf9f4", text: "#1c1b2e", accent: "#ffd23f", kw: "#c79a00", str: "#16a34a", num: "#d97706" }
  },
  {
    id: "dark-plus", name: "Dark+ (VS Code)", mode: "dark", pair: "light-plus",
    ui: { bg: "#181818", surface: "#1e1e1e", surface2: "#252526", sunken: "#1a1a1a", border: "#333333", text: "#d4d4d4", text2: "#a0a0a0", text3: "#7a7a7a", accent: "#0e7ad1" },
    syn: { keyword: "#569cd6", number: "#b5cea8", string: "#ce9178", meta: "#c586c0", comment: "#6a9955" }
  },
  {
    id: "light-plus", name: "Light+ (VS Code)", mode: "light", pair: "dark-plus",
    ui: { bg: "#f3f3f3", surface: "#ffffff", surface2: "#f8f8f8", sunken: "#ececec", border: "#e0e0e0", text: "#1f1f1f", text2: "#555555", text3: "#8a8a8a", accent: "#0066b8" },
    syn: { keyword: "#0000ff", number: "#098658", string: "#a31515", meta: "#af00db", comment: "#008000" }
  },
  {
    id: "one-dark", name: "One Dark", mode: "dark", pair: null,
    ui: { bg: "#21252b", surface: "#282c34", surface2: "#2c313a", sunken: "#1b1f23", border: "#3b4048", text: "#abb2bf", text2: "#8b93a1", text3: "#6b7280", accent: "#61afef" },
    syn: { keyword: "#c678dd", number: "#d19a66", string: "#98c379", meta: "#56b6c2", comment: "#7f848e" }
  },
  {
    id: "dracula", name: "Dracula", mode: "dark", pair: null,
    ui: { bg: "#21222c", surface: "#282a36", surface2: "#2f3142", sunken: "#191a21", border: "#44475a", text: "#f8f8f2", text2: "#c4c6d0", text3: "#8c8fa3", accent: "#bd93f9" },
    syn: { keyword: "#ff79c6", number: "#bd93f9", string: "#f1fa8c", meta: "#8be9fd", comment: "#6272a4" }
  },
  {
    id: "monokai", name: "Monokai", mode: "dark", pair: null,
    ui: { bg: "#1e1f1c", surface: "#272822", surface2: "#2f302a", sunken: "#191a17", border: "#3e3d32", text: "#f8f8f2", text2: "#c2c2b8", text3: "#8a8a7c", accent: "#a6e22e" },
    syn: { keyword: "#f92672", number: "#ae81ff", string: "#e6db74", meta: "#66d9ef", comment: "#75715e" }
  },
  {
    id: "solarized-dark", name: "Solarized Dark", mode: "dark", pair: "solarized-light",
    ui: { bg: "#00252e", surface: "#002b36", surface2: "#073642", sunken: "#001f27", border: "#0f4452", text: "#93a1a1", text2: "#839496", text3: "#6f878f", accent: "#268bd2" },
    syn: { keyword: "#859900", number: "#e0579b", string: "#2aa198", meta: "#b58900", comment: "#6f878f" }
  },
  {
    id: "solarized-light", name: "Solarized Light", mode: "light", pair: "solarized-dark",
    // the classic Solarized colours are too faint to read comfortably on light paper, so these are a little deeper
    ui: { bg: "#eee8d5", surface: "#fdf6e3", surface2: "#f5eedb", sunken: "#e6dfca", border: "#d9d2bd", text: "#4b6068", text2: "#5b7077", text3: "#7d9399", accent: "#1f77b8" },
    syn: { keyword: "#6b7c00", number: "#c02c78", string: "#1d857d", meta: "#8f6700", comment: "#78898d" }
  }
];

// every CSS variable a theme can set; all are cleared before a theme is applied so nothing leaks from the last one
const MANAGED = [
  "--bg", "--surface", "--surface-2", "--sunken", "--desk", "--border", "--border-strong", "--text", "--text-2", "--text-3",
  "--primary", "--primary-hover", "--primary-press", "--on-primary", "--accent", "--accent-text", "--accent-soft", "--highlight-soft",
  "--syn-keyword", "--syn-number", "--syn-string", "--syn-meta", "--syn-comment"
];

// colours for the little sample shown on a theme's card
export function previewOf(theme) {
  if (theme.preview) return theme.preview;
  return { bg: theme.ui.bg, surface: theme.ui.surface, text: theme.ui.text, accent: theme.ui.accent, kw: theme.syn.keyword, str: theme.syn.string, num: theme.syn.number };
}

export const themeById = (id) => THEMES.find((t) => t.id === id) || null;

// the saved theme, or (for people who had only light and dark before) the Thinker theme of their old mode
export function resolveTheme(id, legacyMode = "dark") {
  return themeById(id) || themeById(legacyMode === "light" ? "thinker-light" : "thinker-dark");
}

// what the light/dark button switches to: the theme's partner, or the Thinker theme of the opposite mode
export function counterpart(theme) {
  return themeById(theme.pair) || themeById(theme.mode === "dark" ? "thinker-light" : "thinker-dark");
}

function mix(from, to, amount) {
  const part = (hex, i) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  const channel = (i) => Math.round(part(from, i) + (part(to, i) - part(from, i)) * amount).toString(16).padStart(2, "0");
  return `#${channel(0)}${channel(1)}${channel(2)}`;
}

// The CSS variables for a theme plus an optional accent. Pure, so it can be tested without a page.
export function themeVars(theme, accent = null) {
  const vars = {};
  const ui = theme.ui;
  if (ui) {
    Object.assign(vars, {
      "--bg": ui.bg, "--surface": ui.surface, "--surface-2": ui.surface2, "--sunken": ui.sunken,
      "--desk": mix(ui.sunken, "#000000", 0.35), "--border": ui.border, "--border-strong": mix(ui.border, ui.text, 0.18),
      "--text": ui.text, "--text-2": ui.text2, "--text-3": ui.text3
    });
  }
  const chosen = isHex(accent) ? accent : ui?.accent;
  if (chosen) {
    const { fill, text } = accentColors(chosen);
    Object.assign(vars, {
      "--primary": fill,
      "--primary-hover": `color-mix(in srgb, ${fill} 88%, white)`,
      "--primary-press": `color-mix(in srgb, ${fill} 82%, black)`,
      "--on-primary": text,
      "--highlight-soft": `color-mix(in srgb, ${fill} 30%, transparent)`
    });
    if (ui) {
      vars["--accent"] = fill;
      vars["--accent-text"] = mix(fill, ui.text, 0.25);
      vars["--accent-soft"] = `color-mix(in srgb, ${fill} 18%, transparent)`;
    }
  }
  if (theme.syn) {
    Object.assign(vars, {
      "--syn-keyword": theme.syn.keyword, "--syn-number": theme.syn.number, "--syn-string": theme.syn.string,
      "--syn-meta": theme.syn.meta, "--syn-comment": theme.syn.comment
    });
  }
  return vars;
}

// The colours the native window buttons (minimise, maximise, close) should use so they match the title bar.
export function titleBarColors(theme) {
  if (theme.ui) return { color: theme.ui.bg, symbolColor: theme.ui.text };
  return theme.mode === "light" ? { color: "#f4f1e9", symbolColor: "#1c1b2e" } : { color: "#121120", symbolColor: "#f3f0e6" };
}

// Puts a theme on the page. Returns the theme that was applied.
export function applyAppearance({ theme: id = null, accent = null, legacyMode = "dark" } = {}) {
  const theme = resolveTheme(id, legacyMode);
  const root = document.documentElement;
  root.setAttribute("data-theme", theme.mode);
  for (const name of MANAGED) root.style.removeProperty(name);
  for (const [name, value] of Object.entries(themeVars(theme, accent))) root.style.setProperty(name, value);
  window.electronAPI?.setTitleBarTheme?.(theme.mode, titleBarColors(theme));
  return theme;
}
