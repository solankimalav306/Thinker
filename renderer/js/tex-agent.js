// The ThinkerTex agent panel: ask for LaTeX and it works in steps, like a person at the keyboard. It reads and searches
// the project, edits, compiles a scratch copy, reads what the compiler said and carries on until it works or it is
// honestly stuck. The steps show live; what it wants to change comes as a diff to Apply or Reject.
// Nothing touches your files until you press Apply.
import { trackAiUsage, createUsageLine } from "./ai-usage.js";
import { getApiProfiles, getActiveApiProfileId } from "./state.js";
import { friendlyAgentError } from "./chat-groups.js";
import { QUICK_ACTIONS, minimalEdit, lineDiff, diffStats } from "./tex-agent-core.js";
import { AGENT_SYSTEM_PROMPT, MAX_STEPS, runAgentLoop } from "./tex-agent-loop.js";

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function btn(label, className, icon, onClick, title) {
  const b = el("button", className);
  b.type = "button";
  if (icon) { b.append(el("i", `fa-solid ${icon}`)); if (label) b.append(document.createTextNode(` ${label}`)); } else b.textContent = label;
  if (title) { b.title = title; b.setAttribute("aria-label", title); }
  if (onClick) b.addEventListener("click", onClick);
  return b;
}

export function createTexAgent(root, deps) {
  const { getContext, applyEdits, setFileText, tryChange, setStatus } = deps;
  const history = [];
  let busy = false;
  let cancelled = false;
  let stopNow = null; // resolves the moment Stop is pressed, so waiting on the model ends at once
  let useSources = false;
  let connect = null; // the "connect a model" prompt in the welcome box

  root.textContent = "";
  root.classList.add("ta-root");

  const head = el("div", "ta-head");
  const title = el("div", "ta-title");
  title.append(el("strong", "", "Ask ThinkerTex"), el("small", "", ""));
  const sourcesLabel = el("label", "ta-sources");
  const sourcesBox = el("input");
  sourcesBox.type = "checkbox";
  sourcesBox.addEventListener("change", () => { useSources = sourcesBox.checked; });
  sourcesLabel.append(sourcesBox, document.createTextNode(" Use my Thinkspace PDFs"));
  sourcesLabel.title = "Let the AI read short passages from the PDFs in this project's Thinkspace";
  sourcesLabel.hidden = true;
  head.append(title, sourcesLabel);

  const messages = el("div", "ta-messages");
  messages.setAttribute("aria-live", "polite");
  const chips = el("div", "ta-chips");
  const form = el("form", "ta-form");
  const input = el("textarea", "ta-input");
  input.rows = 2;
  input.placeholder = "Ask for a section, a table, a fix, or a rewrite of what you selected…";
  input.setAttribute("aria-label", "Ask ThinkerTex");
  const send = btn("", "btn primary ta-send", "fa-arrow-up", null, "Send");
  send.type = "submit";
  form.append(input, send);
  const usageLine = createUsageLine("ta-tokens");
  root.append(head, messages, chips, form, usageLine);

  const profile = () => {
    const all = getApiProfiles();
    return all.find((p) => p.id === getActiveApiProfileId()) || all[0] || null;
  };

  function refreshHeader() {
    const p = profile();
    title.querySelector("small").textContent = p ? `${p.label || "Your model"} · ${p.model}` : "No model connected";
    const ctx = getContext();
    sourcesLabel.hidden = !ctx.spaceId;
  }

  function addMessage(role, text) {
    const bubble = el("div", `ta-msg ${role}`);
    bubble.textContent = text;
    messages.append(bubble);
    messages.scrollTop = messages.scrollHeight;
    return bubble;
  }

  function welcome() {
    messages.textContent = "";
    const box = el("div", "ta-welcome");
    box.append(el("h3", "", "What shall we write?"),
      el("p", "", "Ask for a section, a table or a fix. I try each change on a copy first, and nothing touches your files until you press Apply."));
    // with no model yet, the way forward is right here instead of a dead end
    connect = el("div", "ta-connect");
    connect.append(el("p", "", "Ask AI needs a model first. A Gemini key takes a minute."),
      btn("Connect an AI model", "btn primary", "fa-plug", () => window.dispatchEvent(new CustomEvent("tt-open-settings", { detail: { section: "ai" } }))));
    connect.hidden = Boolean(profile());
    box.append(connect);
    messages.append(box);
  }

  QUICK_ACTIONS.forEach((action) => {
    const chip = btn(action.label, "ta-chip", "", () => run(action.request, action.id === "fix" ? "fix" : "write"));
    chips.append(chip);
  });

  function setBusy(on) {
    busy = on;
    input.disabled = on;
    send.innerHTML = on ? '<i class="fa-solid fa-stop"></i>' : '<i class="fa-solid fa-arrow-up"></i>';
    send.title = on ? "Stop" : "Send";
    chips.querySelectorAll("button").forEach((b) => { b.disabled = on; });
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (busy) { cancelled = true; if (stopNow) stopNow(); return; }
    const request = input.value.trim();
    if (!request) return;
    input.value = "";
    run(request, "write");
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); form.requestSubmit(); }
  });

  // ---- one request, from words to a checked proposal -------------------------------------------------
  async function ask(prompt) {
    const p = profile();
    if (!p) throw new Error("Connect an AI model first. Open Settings and add a Gemini key, or point Thinker at a local model.");
    const result = await window.electronAPI.askLLM({
      profile: p, model: p.model, apiKey: p.key || "", parts: [{ text: prompt }],
      system: AGENT_SYSTEM_PROMPT, maxTokens: 8000, timeoutMs: 150000
    });
    if (!result?.ok) throw new Error(friendlyAgentError(result?.error));
    trackAiUsage({ source: "ThinkerTex", profile: p, usage: result.usage });
    return result.text || "";
  }

  async function gatherSources(request, ctx) {
    if (!useSources || !ctx.spaceId) return [];
    try {
      const space = await window.electronAPI.getWorkspace(ctx.spaceId);
      const storagePath = await window.electronAPI.getUserDataPath();
      const found = [];
      for (const doc of space.documents.slice(0, 8)) {
        if (!doc.path) continue;
        const pdfId = await window.electronAPI.getPdfId(doc.path);
        const res = await window.electronAPI.queryPDF({ query: request, pdfId, storagePath, k: 2 });
        for (const chunk of res?.result?.chunks || []) found.push({ title: doc.title, page: chunk.page, text: String(chunk.text).slice(0, 700) });
      }
      return found.slice(0, 6);
    } catch {
      return [];
    }
  }

  function bibKeysFrom(ctx) {
    return ctx.files.filter((f) => /\.bib$/i.test(f.path)).map((f) => f.path);
  }

  async function bibKeys(ctx) {
    const keys = [];
    for (const path of bibKeysFrom(ctx)) {
      try {
        const text = await ctx.readFile(path);
        for (const m of String(text).matchAll(/@\w+\s*\{\s*([^,\s]+)\s*,/g)) keys.push(m[1]);
      } catch { /* an unreadable .bib adds no keys */ }
    }
    return keys;
  }

  // One line per thing the agent does, shown while it works and kept (folded) afterwards.
  function createActivity() {
    const box = el("details", "ta-msg status ta-activity");
    box.open = true;
    const summary = el("summary", "ta-activity-head", "Starting…");
    const list = el("ul", "ta-activity-list");
    box.append(summary, list);
    messages.append(box);
    messages.scrollTop = messages.scrollHeight;
    let steps = 0;
    return {
      node: box,
      handle(event) {
        if (event.kind === "step") { steps = event.n; summary.textContent = `${event.text}  (step ${event.n} of ${MAX_STEPS})`; return; }
        if (event.kind === "working") { summary.textContent = event.text; return; }
        const item = el("li", `ta-act ${event.kind}${event.ok === false ? " bad" : event.ok === true ? " good" : ""}`);
        const icon = { say: "fa-comment", read: "fa-file-lines", search: "fa-magnifying-glass", edit: "fa-pen", compile: "fa-hammer" }[event.kind] || "fa-circle";
        item.append(el("i", `fa-solid ${icon}`), el("span", "", event.text));
        list.append(item);
        messages.scrollTop = messages.scrollHeight;
      },
      finish(label) {
        summary.textContent = label || (steps > 1 ? `Worked through ${steps} steps` : "Worked on it");
        box.open = false;
        if (!list.children.length) box.remove();
      },
      remove() { box.remove(); }
    };
  }

  async function run(request, mode) {
    if (busy) return;
    const ctx = getContext();
    refreshHeader();
    if (!messages.querySelector(".ta-msg")) messages.textContent = "";
    addMessage("user", mode === "fix" ? "Fix the compile errors." : request);
    const activity = createActivity();
    setBusy(true);
    cancelled = false;
    const stopped = new Promise((resolve) => { stopNow = resolve; });

    try {
      const sources = await gatherSources(request, ctx);
      const keys = await bibKeys(ctx);
      const result = await runAgentLoop({
        request, mode, ctx, bibKeys: keys, sources, history: history.slice(-6),
        ask, readFile: ctx.readFile, tryChange,
        onEvent: (event) => activity.handle(event),
        isCancelled: () => cancelled, cancelled: stopped
      });

      const paths = Object.keys(result.candidate);
      if (!paths.length) {
        activity.finish();
        addMessage("agent", result.message || "I did not find anything to change.");
        remember(request, result.message || "(no change)");
        return;
      }
      activity.finish();
      const original = async (path) => result.originals[path] ?? null;
      await showProposal({ message: result.message, candidate: result.candidate, original, verified: result.verified, problems: result.problems, ctx, result });
      remember(request, result.message);
    } catch (error) {
      activity.remove();
      addMessage("agent error", error.message);
    } finally {
      stopNow = null;
      setBusy(false);
    }
  }

  function remember(request, message) {
    history.push({ role: "user", text: request }, { role: "agent", text: message || "(no message)" });
    while (history.length > 12) history.shift();
  }

  // What to tell the user about the state of the change, in plain words.
  function verdictText({ verified, problems, result }) {
    const errors = problems.filter((p) => p.severity === "error");
    const first = errors[0] ? `: ${errors[0].message}` : "";
    const worked = result.compiles > 1 ? ` after ${result.compiles} compiles` : "";
    if (verified === true) return `✓ I compiled this on a copy${worked} and it works.`;
    if (verified === false) {
      const why = result.stopReason === "stalled" ? " I stopped because the same error kept coming back."
        : result.stopReason === "steps" ? ` I used all ${MAX_STEPS} steps.` : "";
      return `✗ It still has ${errors.length || 1} error(s)${first}.${why} You can apply it and fix the rest by hand, or ask me again.`;
    }
    if (result.stopReason === "error") return `I was cut off (${result.error}) before I could check it. This is what I had so far; review it before applying.`;
    return "I could not compile it to check (ThinkerTex is not set up yet). Review the changes before applying.";
  }

  async function showProposal({ message, candidate, original, verified, problems, ctx, result }) {
    const card = el("div", "ta-proposal");
    if (message) card.append(el("p", "ta-note", message));

    const files = [];
    for (const path of Object.keys(candidate)) {
      const before = (await original(path)) ?? "";
      const rows = lineDiff(before, candidate[path]);
      const stats = diffStats(rows);
      files.push({ path, before, after: candidate[path] });
      const box = el("div", "ta-file");
      const bar = el("div", "ta-file-head");
      bar.append(el("strong", "", path), el("span", "ta-stat", `+${stats.added} −${stats.removed}`));
      if (before === "") bar.append(el("span", "ta-new", "new file"));
      box.append(bar);
      const diff = el("div", "ta-diff");
      rows.slice(0, 220).forEach((row) => {
        const line = el("div", `ta-line ${row.type}`);
        line.append(el("span", "ta-sign", row.type === "add" ? "+" : row.type === "del" ? "−" : row.type === "gap" ? "" : " "), el("span", "ta-text", row.text));
        diff.append(line);
      });
      if (rows.length > 220) diff.append(el("div", "ta-line gap", `… ${rows.length - 220} more lines`));
      box.append(diff);
      card.append(box);
    }

    const state = el("div", "ta-verdict " + (verified === true ? "ok" : verified === false ? "bad" : "unknown"));
    state.textContent = verdictText({ verified, problems, result });
    card.append(state);

    const actions = el("div", "ta-actions");
    const apply = btn("Apply", "btn primary", "fa-check", async () => {
      apply.disabled = true;
      reject.disabled = true;
      try {
        for (const f of files) {
          if (f.before === "" && !ctx.files.some((x) => x.path === f.path)) await setFileText(f.path, f.after);
          else if (f.path === ctx.path) {
            const edit = minimalEdit(f.before, f.after);
            await applyEdits(f.path, [{ from: edit.from, to: edit.to, insert: edit.insert }]);
          } else await setFileText(f.path, f.after);
        }
        actions.replaceChildren(el("span", "ta-done", "Applied. Press Ctrl+Z in the editor to undo."));
        setStatus("Changes applied.");
      } catch (error) {
        actions.replaceChildren(el("span", "ta-done bad", "Could not apply: " + error.message));
      }
    });
    const reject = btn("Reject", "btn", "fa-xmark", () => { actions.replaceChildren(el("span", "ta-done", "Rejected. Nothing was changed.")); });
    actions.append(apply, reject);
    card.append(actions);

    const bubble = el("div", "ta-msg agent wide");
    bubble.append(card);
    messages.append(bubble);
    messages.scrollTop = messages.scrollHeight;
  }

  welcome();
  refreshHeader();

  // saving a model in Settings updates this panel at once
  const onModel = () => { refreshHeader(); if (connect) connect.hidden = Boolean(profile()); };
  window.addEventListener("tt-model-changed", onModel);

  return {
    focus() { refreshHeader(); input.focus(); },
    fixErrors() { run("Fix the compiler errors.", "fix"); },
    dispose() { window.removeEventListener("tt-model-changed", onModel); }
  };
}
