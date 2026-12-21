// ThinkerTex as its own app: the studio on one screen, a small AI-model dialog for the writing helper, and a
// light/dark switch. Everything else (projects, compile, preview, the editor) is the studio itself.
import { createTexStudio } from "./tex-studio.js";
import { applyTheme } from "./theme.js";
import { getTheme, setTheme, getApiProfiles, upsertApiProfile, getActiveApiProfileId, setActiveApiProfileId, DEFAULT_CHAT_MODEL } from "./state.js";

const toast = document.getElementById("status-toast");
const toastText = document.getElementById("status-text");

function toastIconFor(text) {
  if (/failed|could not|can't|cannot|error|missing|no model|unable/i.test(text)) return "fa-triangle-exclamation";
  if (/(saved|deleted|updated|added|copied|done|ready\.?|loaded|opened|created)/i.test(text)) return "fa-circle-check";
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

// One AI model is enough here: a Gemini key, or any OpenAI-compatible address (including a local model).
function openAiDialog() {
  const current = getApiProfiles().find((p) => p.id === getActiveApiProfileId()) || getApiProfiles()[0] || null;
  const backdrop = el("div", "tt-dialog-backdrop");
  const box = el("div", "tt-dialog");
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.setAttribute("aria-label", "AI model");
  box.append(el("h2", "", "AI model"), el("p", "", "The writing helper asks this model for LaTeX. The key is stored encrypted on this computer and is only sent to the model you choose."));

  const field = (label, input) => { const l = el("label", "", label); l.append(input); return l; };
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

  const actions = el("div", "tt-dialog-actions");
  const cancel = el("button", "btn", "Cancel");
  cancel.type = "button";
  const save = el("button", "btn primary", "Save");
  save.type = "button";
  const close = () => { document.removeEventListener("keydown", onKey, true); backdrop.remove(); };
  const onKey = (e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
  cancel.addEventListener("click", close);
  save.addEventListener("click", () => {
    const id = current?.id || `tt-${Date.now().toString(36)}`;
    const typedKey = key.value.trim();
    if (!typedKey && !current) { setStatus("Paste a key first."); key.focus(); return; }
    // an empty key box keeps the saved key: the profile is rewritten with the stored placeholder
    upsertApiProfile({ id, label: "ThinkerTex AI", key: typedKey || current?.key || "", format: format.value, url: url.value.trim(), model: model.value.trim() || DEFAULT_CHAT_MODEL });
    setActiveApiProfileId(id);
    setStatus("AI model saved.");
    close();
  });
  actions.append(cancel, save);
  box.append(actions);
  backdrop.append(box);
  backdrop.addEventListener("mousedown", (e) => { if (e.target === backdrop) close(); });
  document.addEventListener("keydown", onKey, true);
  document.body.append(backdrop);
  (current ? model : key).focus();
}

applyTheme();
const studio = createTexStudio({
  container: document.getElementById("tex-root"),
  setStatus,
  go: () => {},
  onItem: () => {}
});
studio.showHome();

document.getElementById("tt-ai").addEventListener("click", openAiDialog);
document.getElementById("tt-theme").addEventListener("click", () => { setTheme(getTheme() === "dark" ? "light" : "dark"); applyTheme(); });
document.addEventListener("visibilitychange", () => { if (document.hidden) studio.flush(); });
window.addEventListener("beforeunload", () => { studio.flush(); });
// thinkertex://new from Thinker opens the "new project" page
window.electronAPI.onLink?.((link) => { if (link?.action === "new") studio.showNewProject(null); });
