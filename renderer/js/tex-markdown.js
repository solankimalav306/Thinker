// Markdown to LaTeX, done locally (no AI, no network): headings, paragraphs, bold/italic/strike, code, links, images,
// lists (nested, numbered, task lists), block quotes, tables, rules and maths ($...$, $$...$$, \(...\), \[...\]) all
// become the LaTeX a paper would use. Plain text is escaped, so # & % _ and friends never break the build.
//
// markdownToLatex(markdown, { standalone, numbered })
//   -> { latex, body, needs, title }   needs = LaTeX packages the result relies on (so the caller can add them)
// addPackages(source, needs) puts the missing \usepackage lines into an existing document.

const OPEN = "\uE000";
const CLOSE = "\uE001";
const BOLD = ["\uE010", "\uE011"];
const ITAL = ["\uE012", "\uE013"];
const STRIKE = ["\uE014", "\uE015"];
const HARD_BREAK = "\uE020";

const ESCAPES = {
  "\\": "\\textbackslash{}", "{": "\\{", "}": "\\}", "$": "\\$", "&": "\\&", "%": "\\%", "#": "\\#", "_": "\\_",
  "^": "\\^{}", "~": "\\textasciitilde{}", "<": "\\textless{}", ">": "\\textgreater{}", "|": "\\textbar{}"
};

export function escapeLatex(text) {
  return String(text).replace(/[\\{}$&%#_^~<>|]/g, (c) => ESCAPES[c]);
}

const hrefUrl = (url) => String(url).replace(/([%#])/g, "\\$1");
const isRemote = (src) => /^[a-z][a-z0-9+.-]*:\/\//i.test(src);

// ---------------------------------------------------------------------------------------------------------
// inline text
// ---------------------------------------------------------------------------------------------------------
function restore(text, store) {
  const pattern = new RegExp(`${OPEN}(\\d+)${CLOSE}`, "g");
  let current = text;
  for (let guard = 0; guard < 12; guard += 1) {
    const next = current.replace(pattern, (_m, i) => store[Number(i)]);
    if (next === current) break;
    current = next;
  }
  return current;
}

function imageLatex(alt, src, ctx) {
  if (isRemote(src)) return `\\href{${hrefUrl(src)}}{[image: ${escapeLatex(alt || "link")}]}`;
  ctx.needs.add("graphicx");
  return `\\includegraphics[width=0.9\\linewidth]{${src.replace(/[{}]/g, "")}}`;
}

function inner(source, ctx, store) {
  const keep = (latex) => OPEN + (store.push(latex) - 1) + CLOSE;
  let s = String(source).replace(/<!--[\s\S]*?-->/g, "");

  // code spans first: nothing inside them is touched again
  s = s.replace(/(`+)(?!`)([\s\S]*?[^`])\1(?!`)/g, (_m, _ticks, code) => keep(`\\texttt{${escapeLatex(code.replace(/\n/g, " ").trim())}}`));
  // maths is LaTeX already, so it passes straight through
  s = s.replace(/\$\$([\s\S]+?)\$\$/g, (_m, math) => keep(`\\[${math.trim()}\\]`));
  s = s.replace(/\\\[([\s\S]+?)\\\]/g, (m) => keep(m));
  s = s.replace(/\\\(([\s\S]+?)\\\)/g, (m) => keep(m));
  s = s.replace(/(?<!\\)\$(?!\s)((?:[^$\n\\]|\\.)+?)(?<!\s)\$(?!\d)/g, (_m, math) => keep(`$${math}$`));
  // a backslash before punctuation means that character, literally
  s = s.replace(/\\([!-/:-@[-`{-~])/g, (_m, ch) => keep(escapeLatex(ch)));
  // images, then links (a link's text may hold emphasis or an image)
  s = s.replace(/!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g, (_m, alt, src) => keep(imageLatex(alt, src, ctx)));
  s = s.replace(/\[([^\]]+)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g, (_m, text, url) => {
    ctx.needs.add("hyperref");
    return keep(`\\href{${hrefUrl(url)}}{${inner(text, ctx, store)}}`);
  });
  s = s.replace(/<((?:https?|ftp):\/\/[^>\s]+)>/g, (_m, url) => { ctx.needs.add("hyperref"); return keep(`\\url{${url}}`); });
  s = s.replace(/<([^<>\s@]+@[^<>\s@]+\.[^<>\s@]+)>/g, (_m, mail) => { ctx.needs.add("hyperref"); return keep(`\\href{mailto:${mail}}{${escapeLatex(mail)}}`); });
  s = s.replace(/(^|[\s(])((?:https?:\/\/)[^\s<>]+?)(?=[.,;:!?)]*(?:\s|$))/g, (_m, lead, url) => { ctx.needs.add("hyperref"); return `${lead}${keep(`\\url{${url}}`)}`; });
  s = s.replace(/<br\s*\/?>/gi, HARD_BREAK);

  // emphasis, as markers, so the text between them can still be escaped
  s = s.replace(/\*\*\*(?=\S)([\s\S]*?\S)\*\*\*/g, `${BOLD[0]}${ITAL[0]}$1${ITAL[1]}${BOLD[1]}`);
  s = s.replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, `${BOLD[0]}$1${BOLD[1]}`);
  s = s.replace(/(?<!\w)__(?=\S)([\s\S]*?\S)__(?!\w)/g, `${BOLD[0]}$1${BOLD[1]}`);
  s = s.replace(/(?<!\*)\*(?=[^\s*])([^*]*?[^\s*])\*(?!\*)/g, `${ITAL[0]}$1${ITAL[1]}`);
  s = s.replace(/(?<!\w)_(?=[^\s_])([^_]*?[^\s_])_(?!\w)/g, `${ITAL[0]}$1${ITAL[1]}`);
  s = s.replace(/~~(?=\S)([\s\S]*?\S)~~/g, (_m, text) => { ctx.needs.add("ulem"); return `${STRIKE[0]}${text}${STRIKE[1]}`; });
  return finishInline(s);
}

function finishInline(s) {
  const escaped = escapeLatex(s);
  return escaped
    .split(BOLD[0]).join("\\textbf{").split(BOLD[1]).join("}")
    .split(ITAL[0]).join("\\emph{").split(ITAL[1]).join("}")
    .split(STRIKE[0]).join("\\sout{").split(STRIKE[1]).join("}")
    .split(HARD_BREAK).join("\\\\");
}

export function convertInline(source, ctx = { needs: new Set() }) {
  const store = [];
  return restore(inner(source, ctx, store), store);
}

// ---------------------------------------------------------------------------------------------------------
// blocks
// ---------------------------------------------------------------------------------------------------------
const FENCE = /^ {0,3}(`{3,}|~{3,})\s*([^\s`]*)/;
const ATX = /^ {0,3}(#{1,6})(?:\s+(.*?))?\s*#*\s*$/;
const RULE = /^ {0,3}([-*_])(?: *\1){2,} *$/;
const QUOTE = /^ {0,3}>/;
const LIST = /^( *)([-*+]|\d{1,9}[.)])(\s+|$)/;
const TABLE_SEPARATOR = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;
const MATH_BLOCK = /^\s*\$\$/;
const SOLO_IMAGE = /^!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)\s*$/;
const SECTION_COMMANDS = ["section", "subsection", "subsubsection", "paragraph", "subparagraph", "subparagraph"];

const indentOf = (line) => /^ */.exec(line)[0].length;
const isBlank = (line) => !line || !line.trim();

function startsTable(lines, i) {
  return i + 1 < lines.length && lines[i].includes("|") && TABLE_SEPARATOR.test(lines[i + 1]) && lines[i + 1].includes("-") && (lines[i + 1].includes("|") || lines[i].trim().split("|").length > 1);
}

// does this line begin a block of its own (so a paragraph must stop before it)?
function interruptsParagraph(lines, i) {
  const line = lines[i];
  if (isBlank(line)) return true;
  if (FENCE.test(line) || ATX.test(line) || RULE.test(line) || QUOTE.test(line) || MATH_BLOCK.test(line)) return true;
  const list = LIST.exec(line);
  if (list && (!/\d/.test(list[2]) || /^1[.)]/.test(list[2])) && line.trim().length > list[2].length) return true;
  return startsTable(lines, i);
}

function splitRow(line) {
  let row = line.trim();
  if (row.startsWith("|")) row = row.slice(1);
  if (row.endsWith("|") && !row.endsWith("\\|")) row = row.slice(0, -1);
  const cells = [];
  let current = "";
  let ticks = false;
  for (let i = 0; i < row.length; i += 1) {
    const c = row[i];
    if (c === "\\" && row[i + 1] === "|") { current += "|"; i += 1; continue; }
    if (c === "`") ticks = !ticks;
    if (c === "|" && !ticks) { cells.push(current.trim()); current = ""; continue; }
    current += c;
  }
  cells.push(current.trim());
  return cells;
}

function tableLatex(lines, ctx) {
  const header = splitRow(lines[0]);
  const aligns = splitRow(lines[1]).map((cell) => (cell.startsWith(":") && cell.endsWith(":") ? "c" : cell.endsWith(":") ? "r" : "l"));
  const columns = Math.max(header.length, aligns.length);
  const fit = (cells) => Array.from({ length: columns }, (_v, i) => cells[i] ?? "");
  const spec = Array.from({ length: columns }, (_v, i) => aligns[i] || "l").join("");
  const row = (cells, bold) => fit(cells).map((cell) => { const t = convertInline(cell, ctx); return bold && t ? `\\textbf{${t}}` : t; }).join(" & ") + " \\\\";
  ctx.needs.add("booktabs");
  const body = lines.slice(2).map((line) => row(splitRow(line), false));
  return ["\\begin{center}", `\\begin{tabular}{${spec}}`, "\\toprule", row(header, true), "\\midrule", ...body, "\\bottomrule", "\\end{tabular}", "\\end{center}"].join("\n");
}

function headingLatex(level, text, ctx) {
  const command = SECTION_COMMANDS[Math.min(level, 6) - 1];
  return `\\${command}${ctx.numbered ? "" : "*"}{${convertInline(text, ctx)}}`;
}

function listLatex(lines, start, ctx) {
  const first = LIST.exec(lines[start]);
  const base = first[1].length;
  const ordered = /\d/.test(first[2]);
  const startNumber = ordered ? parseInt(first[2], 10) : 1;
  const items = [];
  let i = start;
  while (i < lines.length) {
    const match = LIST.exec(lines[i]);
    if (!match || match[1].length !== base || /\d/.test(match[2]) !== ordered) break;
    const gap = match[3].length > 4 ? 1 : Math.max(match[3].length, 1);
    const contentIndent = base + match[2].length + gap;
    const content = [lines[i].slice(Math.min(contentIndent, lines[i].length))];
    i += 1;
    while (i < lines.length) {
      const line = lines[i];
      if (isBlank(line)) {
        let next = i + 1;
        while (next < lines.length && isBlank(lines[next])) next += 1;
        if (next < lines.length && indentOf(lines[next]) > base) { content.push(""); i += 1; continue; }
        break;
      }
      const indent = indentOf(line);
      if (indent > base) { content.push(line.slice(Math.min(indent, contentIndent))); i += 1; continue; }
      // a line flush with the list text that is not a new item or block carries the paragraph on
      if (!LIST.test(line) && !interruptsParagraph(lines, i) && !isBlank(content[content.length - 1])) { content.push(line.trim()); i += 1; continue; }
      break;
    }
    while (i < lines.length && isBlank(lines[i]) && LIST.test(lines[i + 1] || "") && indentOf(lines[i + 1]) === base) i += 1;
    items.push(content);
  }
  const tag = ordered ? "enumerate" : "itemize";
  const out = [`\\begin{${tag}}`];
  if (ordered && startNumber !== 1) out.push(`\\setcounter{enumi}{${startNumber - 1}}`);
  for (const content of items) {
    // a nested list sits directly under its item text, with no blank line between
    let text = blocks(content.join("\n"), ctx).replace(/\n\n(\\begin\{(?:itemize|enumerate)\})/g, "\n$1");
    const task = /^\[([ xX])\]\s+/.exec(content[0] || "");
    let label = "";
    if (task) {
      ctx.needs.add("amssymb");
      label = `[$${task[1] === " " ? "\\square" : "\\boxtimes"}$] `;
      text = text.replace(/^\[[ xX]\]\s+/, "");
    }
    out.push(label ? `\\item${label}${text}` : `\\item ${text}`);
  }
  out.push(`\\end{${tag}}`);
  return { latex: out.join("\n"), next: i };
}

function blocks(source, ctx) {
  const lines = String(source).replace(/\r\n?/g, "\n").split("\n").map((l) => l.replace(/\t/g, "    "));
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (isBlank(line)) { i += 1; continue; }
    if (/^\s*<!--.*-->\s*$/.test(line)) { i += 1; continue; }

    const fence = FENCE.exec(line);
    if (fence) {
      const mark = fence[1];
      const code = [];
      i += 1;
      while (i < lines.length && !(lines[i].trim().startsWith(mark[0].repeat(mark.length)) && /^[`~]+$/.test(lines[i].trim()))) { code.push(lines[i]); i += 1; }
      i += 1;
      out.push(["\\begin{verbatim}", ...code.map((l) => l.replace(/\\end\{verbatim\}/g, "\\end {verbatim}")), "\\end{verbatim}"].join("\n"));
      continue;
    }

    if (MATH_BLOCK.test(line)) {
      const rest = line.trim().slice(2);
      const closes = rest.indexOf("$$");
      if (closes >= 0) { out.push(`\\[\n${rest.slice(0, closes).trim()}\n\\]`); i += 1; continue; }
      const math = [rest];
      i += 1;
      while (i < lines.length && !lines[i].includes("$$")) { math.push(lines[i]); i += 1; }
      if (i < lines.length) math.push(lines[i].slice(0, lines[i].indexOf("$$")));
      i += 1;
      out.push(`\\[\n${math.join("\n").trim()}\n\\]`);
      continue;
    }

    const heading = ATX.exec(line);
    if (heading) { out.push(headingLatex(heading[1].length, heading[2] || "", ctx)); i += 1; continue; }

    if (RULE.test(line)) { out.push("\\medskip\\hrule\\medskip"); i += 1; continue; }

    if (QUOTE.test(line)) {
      const quoted = [];
      while (i < lines.length && !isBlank(lines[i]) && (QUOTE.test(lines[i]) || (quoted.length && !interruptsParagraph(lines, i)))) {
        quoted.push(lines[i].replace(/^ {0,3}> ?/, ""));
        i += 1;
      }
      out.push(`\\begin{quote}\n${blocks(quoted.join("\n"), ctx)}\n\\end{quote}`);
      continue;
    }

    if (startsTable(lines, i)) {
      const rows = [lines[i], lines[i + 1]];
      i += 2;
      while (i < lines.length && !isBlank(lines[i]) && lines[i].includes("|")) { rows.push(lines[i]); i += 1; }
      out.push(tableLatex(rows, ctx));
      continue;
    }

    const list = LIST.exec(line);
    if (list) {
      const result = listLatex(lines, i, ctx);
      out.push(result.latex);
      i = result.next;
      continue;
    }

    if (/^ {4,}\S/.test(line)) {
      const code = [];
      while (i < lines.length && (isBlank(lines[i]) || /^ {4,}/.test(lines[i]))) { code.push(lines[i].slice(4)); i += 1; }
      while (code.length && isBlank(code[code.length - 1])) code.pop();
      out.push(["\\begin{verbatim}", ...code, "\\end{verbatim}"].join("\n"));
      continue;
    }

    // a paragraph, or a Setext heading when an underline follows it
    const paragraph = [];
    let setext = 0;
    while (i < lines.length) {
      if (paragraph.length && /^ {0,3}=+\s*$/.test(lines[i])) { setext = 1; i += 1; break; }
      if (paragraph.length && /^ {0,3}-{2,}\s*$/.test(lines[i])) { setext = 2; i += 1; break; }
      if (paragraph.length && interruptsParagraph(lines, i)) break;
      paragraph.push(lines[i]);
      i += 1;
    }
    if (setext) { out.push(headingLatex(setext, paragraph.map((l) => l.trim()).join(" "), ctx)); continue; }
    const solo = paragraph.length === 1 ? SOLO_IMAGE.exec(paragraph[0].trim()) : null;
    if (solo && !isRemote(solo[2])) {
      ctx.needs.add("graphicx");
      const caption = solo[1].trim() ? `\n\\caption{${convertInline(solo[1], ctx)}}` : "";
      out.push(`\\begin{figure}[htbp]\n\\centering\n\\includegraphics[width=0.85\\linewidth]{${solo[2].replace(/[{}]/g, "")}}${caption}\n\\end{figure}`);
      continue;
    }
    const joined = paragraph.map((l, index) => {
      const hard = index < paragraph.length - 1 && (/ {2,}$/.test(l) || /\\$/.test(l));
      return (hard ? l.replace(/(?: {2,}|\\)$/, "") + HARD_BREAK : l.trim());
    }).join("\n");
    out.push(convertInline(joined, ctx));
  }
  return out.join("\n\n");
}

// ---------------------------------------------------------------------------------------------------------
// a whole document
// ---------------------------------------------------------------------------------------------------------
function frontMatter(text) {
  const match = /^---\n([\s\S]*?)\n---[ \t]*(?:\n|$)/.exec(text);
  if (!match) return { meta: {}, rest: text };
  const meta = {};
  for (const line of match[1].split("\n")) {
    const pair = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line);
    if (pair) meta[pair[1].toLowerCase()] = pair[2].replace(/^["']|["']$/g, "").trim();
  }
  if (!Object.keys(meta).length) return { meta: {}, rest: text };
  return { meta, rest: text.slice(match[0].length) };
}

const PACKAGE_LINES = {
  amssymb: "\\usepackage{amssymb}",
  graphicx: "\\usepackage{graphicx}",
  booktabs: "\\usepackage{booktabs}",
  hyperref: "\\usepackage[hidelinks]{hyperref}",
  ulem: "\\usepackage[normalem]{ulem}"
};

export function markdownToLatex(markdown, { standalone = false, numbered = true } = {}) {
  const ctx = { needs: new Set(), numbered };
  const normalised = String(markdown ?? "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const { meta, rest } = frontMatter(normalised);
  const body = blocks(rest, ctx);
  const needs = ["amssymb", "graphicx", "booktabs", "hyperref", "ulem"].filter((name) => ctx.needs.has(name));
  const title = meta.title ? convertInline(meta.title, { needs: new Set() }) : "";
  if (!standalone) return { latex: body, body, needs, title };

  // amsmath and amssymb are always loaded: maths is the main reason to be in LaTeX
  const head = ["\\documentclass[11pt]{article}", "\\usepackage{amsmath}", ...new Set(["amssymb", ...needs])].map((entry) => PACKAGE_LINES[entry] || entry);
  const top = [];
  if (title) top.push(`\\title{${title}}`);
  if (meta.author) top.push(`\\author{${convertInline(meta.author, { needs: new Set() })}}`);
  if (meta.date || title) top.push(`\\date{${meta.date ? convertInline(meta.date, { needs: new Set() }) : "\\today"}}`);
  const document = [...head, "", ...top, "", "\\begin{document}", title ? "\\maketitle\n" : "", body, "", "\\end{document}", ""].join("\n");
  return { latex: document, body, needs, title };
}

// Adds the \usepackage lines a converted piece needs, if the document does not already load them.
export function addPackages(source, needs) {
  const text = String(source);
  const missing = (needs || []).filter((name) => PACKAGE_LINES[name] && !new RegExp(`\\\\usepackage(?:\\[[^\\]]*\\])?\\{[^}]*\\b${name}\\b[^}]*\\}`).test(text));
  if (!missing.length) return { source: text, added: [] };
  const lines = missing.map((name) => PACKAGE_LINES[name]).join("\n");
  const anchor = /\\documentclass(?:\[[^\]]*\])?\{[^}]*\}[^\n]*\n?/.exec(text);
  if (!anchor) return { source: text, added: [] };
  const at = anchor.index + anchor[0].length;
  const insert = `${anchor[0].endsWith("\n") ? "" : "\n"}${lines}\n`;
  return { source: `${text.slice(0, at)}${insert}${text.slice(at)}`, added: missing, at, insert };
}

// Where inserted text should go. A cursor sitting in the preamble (a fresh file's cursor is at the very top) or
// after \end{document} would break the paper, so it moves into the body. A real selection is left alone.
export function placeInBody(source, selection) {
  const from = selection?.from ?? 0;
  const to = selection?.to ?? from;
  if (from !== to) return { from, to };
  const text = String(source);
  const begin = /\\begin\{document\}[^\n]*\n?/.exec(text);
  if (begin) {
    const bodyStart = begin.index + begin[0].length;
    if (from < bodyStart) {
      // the body proper starts after the title block, the contents list and the abstract
      const frontMatter = [/^[ \t]*\n/, /^[ \t]*\\(?:maketitle|tableofcontents)\b[^\n]*\n?/, /^[ \t]*\\begin\{abstract\}[\s\S]*?\\end\{abstract\}[^\n]*\n?/];
      let at = bodyStart;
      for (;;) {
        const rest = text.slice(at);
        const hit = frontMatter.map((pattern) => pattern.exec(rest)).find((m) => m && m[0]);
        if (!hit) break;
        at += hit[0].length;
      }
      return { from: at, to: at, moved: true };
    }
    const end = text.lastIndexOf("\\end{document}");
    if (end >= 0 && from > end) return { from: end, to: end, moved: true };
  }
  return { from, to };
}

// The edits that put a converted piece into a document: the text itself (replacing any selection) and, when asked,
// the packages it needs at the top. Applied together they are one undo step. { edits, added }
export function planInsertion(source, selection, body, needs, { addNeeded = true } = {}) {
  const { from, to } = placeInBody(source, selection);
  const edits = [{ from, to, insert: body }];
  let added = [];
  if (addNeeded && needs?.length) {
    const result = addPackages(source, needs);
    // a selection that straddles the spot where the packages go cannot take both edits, so skip the packages then
    if (result.added.length && !(from < result.at && to > result.at)) {
      edits.unshift({ from: result.at, to: result.at, insert: result.insert });
      added = result.added;
    }
  }
  return { edits, added };
}
