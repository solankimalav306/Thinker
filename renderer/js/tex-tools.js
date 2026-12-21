// ThinkerTex's Insert tools: Markdown to LaTeX, and Draw an equation. Each is a small dialog that hands text back to the
// editor through a few hooks (the studio passes them), so neither needs to know how the editor works.
//
// hooks: { getSelection(), getValue(), insert(text), applyEdits(edits), replaceAll(text), say(message) }
import { markdownToLatex, planInsertion } from "./tex-markdown.js";
import { cleanLatexReply, wrapMath, inkBounds, outputSize, EQUATION_SYSTEM_PROMPT } from "./tex-equation.js";
import { getApiProfiles, getActiveApiProfileId } from "./state.js";
import { friendlyAgentError } from "./chat-groups.js";
import { trackAiUsage } from "./ai-usage.js";
import { loadKatex, renderMath } from "./visual-editor.js";

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(label, className, onClick, icon) {
  const b = el("button", className);
  b.type = "button";
  if (icon) b.append(el("i", icon), document.createTextNode(` ${label}`));
  else b.textContent = label;
  if (onClick) b.addEventListener("click", onClick);
  return b;
}

let radioCount = 0;
function choice(group, label, checked = false) {
  const row = el("label", "tt-choice");
  const input = el("input");
  input.type = "radio";
  input.name = group;
  input.checked = checked;
  row.append(input, document.createTextNode(label));
  return { row, input };
}

function check(label, checked) {
  const row = el("label", "tt-check");
  const input = el("input");
  input.type = "checkbox";
  input.checked = checked;
  row.append(input, document.createTextNode(` ${label}`));
  return { row, input };
}

// A modal dialog: Escape and a click outside close it. Returns the box to fill and a close function.
function openTool(label, className = "") {
  const backdrop = el("div", "tt-dialog-backdrop");
  const box = el("div", `tt-dialog tt-tool ${className}`.trim());
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.setAttribute("aria-label", label);
  backdrop.append(box);
  const handlers = { onClose: null };
  const onKey = (event) => { if (event.key === "Escape") { event.stopPropagation(); close(); } };
  const close = () => {
    document.removeEventListener("keydown", onKey, true);
    backdrop.remove();
    handlers.onClose?.();
  };
  backdrop.addEventListener("mousedown", (event) => { if (event.target === backdrop) close(); });
  document.addEventListener("keydown", onKey, true);
  document.body.append(backdrop);
  return { box, close, handlers };
}

// ================================================================================ Markdown to LaTeX
export function openMarkdownDialog(hooks) {
  const { box, close } = openTool("Markdown to LaTeX");
  const group = `md-mode-${(radioCount += 1)}`;

  const input = el("textarea", "tt-tool-input");
  input.rows = 9;
  input.spellcheck = false;
  input.placeholder = "Paste Markdown here, or open a .md file.";
  input.setAttribute("aria-label", "Markdown to convert");
  input.value = hooks.getSelection?.()?.text || "";

  const file = el("input");
  file.type = "file";
  file.accept = ".md,.markdown,.txt,text/markdown,text/plain";
  file.hidden = true;
  const open = button("Open a .md file", "btn", () => file.click(), "fa-solid fa-folder-open");
  const numbered = check("Number the headings", true);
  const top = el("div", "tt-tool-row");
  top.append(open, numbered.row, file);

  const atCursor = choice(group, "Just the content, put at my cursor", true);
  const full = choice(group, "A full document that replaces this file (Ctrl+Z brings the old one back)");
  const packages = check("Add the packages it needs to the top of this file", true);
  const modes = el("div", "tt-tool-modes");
  modes.append(atCursor.row, full.row, packages.row);

  const output = el("pre", "tt-tool-output");
  output.setAttribute("aria-label", "The LaTeX it will insert");
  const note = el("p", "tt-tool-note");
  note.setAttribute("aria-live", "polite");

  const cancel = button("Cancel", "btn", close);
  const go = button("Insert", "btn primary");
  const actions = el("div", "tt-dialog-actions");
  actions.append(cancel, go);

  box.append(
    el("h2", "", "Markdown to LaTeX"),
    el("p", "", "It is converted here, on your computer. Nothing is sent anywhere."),
    top, input, modes, output, note, actions
  );

  const convert = () => markdownToLatex(input.value, { standalone: full.input.checked, numbered: numbered.input.checked });
  function refresh() {
    const has = Boolean(input.value.trim());
    packages.input.disabled = full.input.checked;
    packages.row.classList.toggle("disabled", full.input.checked);
    go.disabled = !has;
    if (!has) { output.textContent = "The converted LaTeX appears here."; note.textContent = ""; return; }
    const result = convert();
    output.textContent = result.latex || "(nothing to convert)";
    note.textContent = result.needs.length && !full.input.checked ? `It uses: ${result.needs.join(", ")}.` : "";
  }

  let timer = null;
  input.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(refresh, 150); });
  numbered.input.addEventListener("change", refresh);
  atCursor.input.addEventListener("change", refresh);
  full.input.addEventListener("change", refresh);

  file.addEventListener("change", async () => {
    const picked = file.files?.[0];
    if (!picked) return;
    if (picked.size > 2_000_000) { note.textContent = "That file is too big (over 2 MB)."; return; }
    input.value = await picked.text();
    refresh();
  });

  go.addEventListener("click", () => {
    const result = convert();
    if (full.input.checked) {
      hooks.replaceAll(result.latex);
      hooks.say("Replaced this file with the converted document. Ctrl+Z undoes it.");
    } else {
      const plan = planInsertion(hooks.getValue(), hooks.getSelection(), `${result.body}\n`, result.needs, { addNeeded: packages.input.checked });
      hooks.applyEdits(plan.edits);
      hooks.say(plan.added.length ? `Inserted, and added ${plan.added.join(", ")} at the top.` : "Inserted.");
    }
    close();
  });

  refresh();
  input.focus();
}

// ================================================================================ Draw an equation
const INK = "#111111";

export function openEquationDialog(hooks) {
  const { box, close, handlers } = openTool("Draw an equation", "tt-eq");
  const group = `eq-mode-${(radioCount += 1)}`;
  let closed = false;
  handlers.onClose = () => { closed = true; };

  const profile = () => {
    const all = getApiProfiles();
    return all.find((p) => p.id === getActiveApiProfileId()) || all[0] || null;
  };

  const paper = el("div", "tt-eq-paper");
  const canvas = el("canvas", "tt-eq-canvas");
  canvas.tabIndex = 0;
  canvas.setAttribute("aria-label", "Drawing area. Draw the equation here with the mouse, a pen or a finger.");
  const hint = el("span", "tt-eq-hint", "Draw your equation here");
  paper.append(canvas, hint);

  let tool = "pen";
  const pen = button("Pen", "btn tt-eq-tool", () => setTool("pen"), "fa-solid fa-pen");
  const eraser = button("Eraser", "btn tt-eq-tool", () => setTool("eraser"), "fa-solid fa-eraser");
  const undo = button("Undo", "btn", () => { strokes.pop(); paint(); }, "fa-solid fa-rotate-left");
  const clear = button("Clear", "btn", () => { strokes = []; paint(); }, "fa-solid fa-trash-can");
  const read = button("Read it", "btn primary", () => readDrawing(), "fa-solid fa-wand-magic-sparkles");
  const tools = el("div", "tt-tool-row");
  const spacer = el("span", "tt-grow");
  tools.append(pen, eraser, undo, clear, spacer, read);

  const latexLabel = el("label", "", "LaTeX (change it by hand if the reading is not quite right)");
  const latexInput = el("textarea", "tt-tool-input tt-eq-latex");
  latexInput.rows = 2;
  latexInput.spellcheck = false;
  latexInput.placeholder = "\\frac{a}{b} + \\sqrt{x}";
  latexLabel.append(latexInput);
  const preview = el("div", "tt-eq-preview");
  preview.setAttribute("aria-label", "Preview of the equation");

  const inline = choice(group, "In a sentence: $ … $");
  const display = choice(group, "On its own line: \\[ … \\]", true);
  const numberedEq = choice(group, "A numbered equation");
  const modes = el("div", "tt-tool-modes tt-eq-modes");
  modes.append(inline.row, display.row, numberedEq.row);

  const note = el("p", "tt-tool-note");
  note.setAttribute("aria-live", "polite");
  const cancel = button("Cancel", "btn", close);
  const go = button("Insert", "btn primary");
  const actions = el("div", "tt-dialog-actions");
  actions.append(cancel, go);

  box.append(
    el("h2", "", "Draw an equation"),
    el("p", "", "Draw it with the mouse, a pen or a finger. Your AI model reads the drawing and gives you the LaTeX."),
    paper, tools, latexLabel, preview, modes, note, actions
  );

  // ---- the drawing
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  const W = Math.max(200, Math.round(rect.width));
  const H = Math.max(120, Math.round(rect.height));
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  const ctx = canvas.getContext("2d");
  let strokes = [];
  let current = null;

  function drawStroke(stroke) {
    const pts = stroke.points;
    ctx.strokeStyle = stroke.tool === "eraser" ? "#ffffff" : INK;
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = stroke.size;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (pts.length === 1) {
      ctx.beginPath();
      ctx.arc(pts[0].x, pts[0].y, stroke.size / 2, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length - 1; i += 1) {
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, (pts[i].x + pts[i + 1].x) / 2, (pts[i].y + pts[i + 1].y) / 2);
    }
    ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
    ctx.stroke();
  }

  function paint() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);
    for (const stroke of strokes) drawStroke(stroke);
    hint.hidden = strokes.length > 0;
    undo.disabled = strokes.length === 0;
    clear.disabled = strokes.length === 0;
    read.disabled = !strokes.some((s) => s.tool === "pen");
  }

  function setTool(next) {
    tool = next;
    pen.setAttribute("aria-pressed", String(next === "pen"));
    eraser.setAttribute("aria-pressed", String(next === "eraser"));
    pen.classList.toggle("active", next === "pen");
    eraser.classList.toggle("active", next === "eraser");
  }

  const point = (event) => {
    const r = canvas.getBoundingClientRect();
    return { x: ((event.clientX - r.left) / r.width) * W, y: ((event.clientY - r.top) / r.height) * H };
  };
  canvas.addEventListener("pointerdown", (event) => {
    if (event.button > 0) return;
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    current = { tool, size: tool === "eraser" ? 20 : 2.8, points: [point(event)] };
    strokes.push(current);
    paint();
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!current) return;
    current.points.push(point(event));
    paint();
  });
  const end = () => { current = null; };
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);
  box.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z" && event.target === canvas) { event.preventDefault(); strokes.pop(); paint(); }
  });

  // The ink only, cropped, as a PNG. Returns null when nothing visible was drawn.
  function exportImage() {
    const bounds = inkBounds(strokes, W, H, 18);
    if (!bounds) return null;
    const size = outputSize(bounds, dpr);
    const out = document.createElement("canvas");
    out.width = size.w;
    out.height = size.h;
    const octx = out.getContext("2d", { willReadFrequently: true });
    octx.fillStyle = "#ffffff";
    octx.fillRect(0, 0, size.w, size.h);
    octx.drawImage(canvas, bounds.x * dpr, bounds.y * dpr, bounds.w * dpr, bounds.h * dpr, 0, 0, size.w, size.h);
    const data = octx.getImageData(0, 0, size.w, size.h).data;
    let inked = false;
    for (let i = 0; i < data.length; i += 4) { if (data[i] < 160) { inked = true; break; } }
    if (!inked) return null;
    return { base64: out.toDataURL("image/png").split(",")[1], width: size.w, height: size.h };
  }

  // ---- the LaTeX and its preview
  let previewRun = 0;
  async function showPreview() {
    const run = (previewRun += 1);
    const source = latexInput.value.trim();
    go.disabled = !source;
    if (!source) { preview.textContent = ""; preview.append(el("span", "tt-eq-empty", "The equation appears here.")); return; }
    await loadKatex();
    if (run !== previewRun || closed) return;
    preview.textContent = "";
    renderMath(preview, source, true);
  }
  latexInput.addEventListener("input", showPreview);

  const noModel = () => {
    note.textContent = "";
    note.append(document.createTextNode("Reading a drawing needs an AI model that can see images, such as Gemini. "));
    const connect = button("Connect one", "btn tt-link", () => { close(); window.dispatchEvent(new CustomEvent("tt-open-settings", { detail: { section: "ai" } })); });
    note.append(connect);
  };

  async function readDrawing() {
    const p = profile();
    if (!p) { noModel(); return; }
    const image = exportImage();
    if (!image) { note.textContent = "Draw something first."; return; }
    read.disabled = true;
    note.textContent = "Reading your drawing…";
    try {
      const result = await window.electronAPI.askLLM({
        profile: p, model: p.model, apiKey: p.key || "",
        parts: [{ text: "Write the LaTeX for the equation drawn in this image." }, { inlineData: { mimeType: "image/png", data: image.base64 } }],
        system: EQUATION_SYSTEM_PROMPT, maxTokens: 1500, timeoutMs: 60000
      });
      if (closed) return;
      if (!result?.ok) throw new Error(friendlyAgentError(result?.error));
      trackAiUsage({ source: "ThinkerTex", profile: p, usage: result.usage });
      const { latex, unreadable } = cleanLatexReply(result.text);
      if (unreadable) {
        note.textContent = "I could not read that. Try writing larger and more clearly, or type the LaTeX in the box.";
      } else {
        latexInput.value = latex;
        await showPreview();
        note.textContent = "Check the preview and fix anything by hand, then insert it.";
      }
    } catch (error) {
      if (!closed) note.textContent = `${error.message} Reading a drawing needs a model that can see images, such as Gemini.`;
    } finally {
      if (!closed) paint();
    }
  }

  go.addEventListener("click", () => {
    const source = latexInput.value.trim();
    if (!source) return;
    const mode = inline.input.checked ? "inline" : numberedEq.input.checked ? "equation" : "display";
    hooks.insert(wrapMath(source, mode));
    hooks.say("Equation inserted.");
    close();
  });

  setTool("pen");
  paint();
  showPreview();
  if (!profile()) noModel();
}

// ================================================================================ the Insert menu
// A small button that opens a list. items: [{ label, hint, icon, run }]
export function createInsertMenu(items, { label = "Insert" } = {}) {
  const wrap = el("div", "tt-menu");
  const trigger = el("button", "btn tt-menu-btn");
  trigger.type = "button";
  trigger.setAttribute("aria-haspopup", "menu");
  trigger.setAttribute("aria-expanded", "false");
  trigger.title = "Insert something into this file";
  trigger.append(el("i", "fa-solid fa-plus"), document.createTextNode(` ${label} `), el("i", "fa-solid fa-chevron-down tt-menu-caret"));

  const list = el("div", "tt-menu-list");
  list.setAttribute("role", "menu");
  list.hidden = true;
  const entries = items.map((item) => {
    const row = el("button", "tt-menu-item");
    row.type = "button";
    row.setAttribute("role", "menuitem");
    const text = el("span", "tt-menu-text");
    text.append(el("strong", "", item.label), el("small", "", item.hint || ""));
    row.append(el("i", item.icon), text);
    row.addEventListener("click", () => { hide(); item.run(); });
    list.append(row);
    return row;
  });
  wrap.append(trigger, list);

  const outside = (event) => { if (!wrap.contains(event.target)) hide(); };
  function hide(returnFocus = false) {
    if (list.hidden) return;
    list.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
    document.removeEventListener("mousedown", outside, true);
    if (returnFocus) trigger.focus();
  }
  function show() {
    const r = trigger.getBoundingClientRect();
    list.style.top = `${Math.round(r.bottom + 4)}px`;
    list.style.right = `${Math.max(8, Math.round(window.innerWidth - r.right))}px`;
    list.hidden = false;
    trigger.setAttribute("aria-expanded", "true");
    document.addEventListener("mousedown", outside, true);
    entries[0]?.focus();
  }
  trigger.addEventListener("click", () => (list.hidden ? show() : hide()));
  wrap.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !list.hidden) { event.stopPropagation(); hide(true); return; }
    if (list.hidden || !["ArrowDown", "ArrowUp"].includes(event.key)) return;
    event.preventDefault();
    const at = entries.indexOf(document.activeElement);
    const next = event.key === "ArrowDown" ? (at + 1) % entries.length : (at - 1 + entries.length) % entries.length;
    entries[next].focus();
  });
  return wrap;
}
