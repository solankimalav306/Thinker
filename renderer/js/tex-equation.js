// Small pure helpers for "Draw an equation": tidy what the AI model answers with, wrap the maths the way the person
// wants it in their document, and find where the ink is on the canvas so only that part is sent to the model.

// The model is told to answer with bare LaTeX, but models add fences and $ signs anyway. This takes them off.
export function cleanLatexReply(reply) {
  let text = String(reply ?? "").trim();
  if (/^UNREADABLE\b/i.test(text)) return { latex: "", unreadable: true };

  const fenced = /```[a-zA-Z]*[ \t]*\n?([\s\S]*?)```/.exec(text);
  if (fenced) text = fenced[1].trim();

  const wrappers = [
    /^\$\$([\s\S]*)\$\$$/,
    /^\\\[([\s\S]*)\\\]$/,
    /^\\\(([\s\S]*)\\\)$/,
    /^\\begin\{(equation\*?|displaymath|math)\}([\s\S]*)\\end\{\1\}$/,
    /^\$((?:[^$]|\\\$)+)\$$/
  ];
  for (let pass = 0; pass < 3; pass += 1) {
    let changed = false;
    for (const pattern of wrappers) {
      const match = pattern.exec(text);
      if (match) { text = match[match.length - 1].trim(); changed = true; break; }
    }
    if (!changed) break;
  }
  return { latex: text, unreadable: text === "" };
}

// How the maths goes into the document: inside a sentence, on its own line, or as a numbered equation.
export function wrapMath(latex, mode = "display") {
  const math = String(latex || "").trim();
  if (!math) return "";
  if (mode === "inline") return `$${math}$`;
  if (mode === "equation") return `\\begin{equation}\n  ${math}\n\\end{equation}\n`;
  return `\\[\n${math}\n\\]\n`;
}

// strokes: [{ tool, size, points: [{x, y}] }]. Only pen strokes count as ink. Returns the padded box that holds
// all the ink, kept inside the canvas, or null when nothing was drawn.
export function inkBounds(strokes, width, height, pad = 16) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const stroke of strokes || []) {
    if (stroke.tool === "eraser") continue;
    const half = (stroke.size || 2) / 2;
    for (const p of stroke.points || []) {
      minX = Math.min(minX, p.x - half);
      minY = Math.min(minY, p.y - half);
      maxX = Math.max(maxX, p.x + half);
      maxY = Math.max(maxY, p.y + half);
    }
  }
  if (!Number.isFinite(minX)) return null;
  const x = Math.max(0, Math.floor(minX - pad));
  const y = Math.max(0, Math.floor(minY - pad));
  const right = Math.min(width, Math.ceil(maxX + pad));
  const bottom = Math.min(height, Math.ceil(maxY + pad));
  if (right <= x || bottom <= y) return null;
  return { x, y, w: right - x, h: bottom - y };
}

// The size to send: the ink's box at the screen's own resolution, never bigger than `limit` on its long side, and
// blown up to at least `floor` (up to 4 times) because vision models read a small drawing better when it is larger.
export function outputSize(box, scale = 1, limit = 1400, floor = 480) {
  let w = Math.max(1, Math.round(box.w * scale));
  let h = Math.max(1, Math.round(box.h * scale));
  const longest = Math.max(w, h);
  const factor = longest > limit ? limit / longest : longest < floor ? Math.min(4, floor / longest) : 1;
  w = Math.max(1, Math.round(w * factor));
  h = Math.max(1, Math.round(h * factor));
  return { w, h };
}

export const EQUATION_SYSTEM_PROMPT = [
  "You read hand-drawn mathematics from an image and reply with LaTeX only.",
  "Reply with just the LaTeX for the expression: no dollar signs, no \\[ \\], no code fences, no explanation.",
  "Use standard amsmath commands (\\frac, \\sqrt, \\int, \\sum, \\mathbb, \\mathbf, ...).",
  "If the drawing holds several lines, put them in one \\begin{aligned} ... \\end{aligned} block, one line per row, aligned at the = signs.",
  "Do not solve, simplify or correct the maths. Write what is drawn.",
  "If you cannot read it, reply with exactly: UNREADABLE"
].join(" ");
