// The pieces of the ThinkerTex agent that do not depend on how it is driven: applying find/replace edits, showing a
// change as a diff, and showing a long file to the model. The step-by-step loop is in tex-agent-loop.js. Kept pure so
// every rule here is tested.

const BS = String.fromCharCode(92);
export const MAX_FILE_CHARS = 40000;

// ---- applying changes ---------------------------------------------------------------------------------

function countOccurrences(text, needle) {
  if (!needle) return 0;
  let count = 0;
  let at = text.indexOf(needle);
  while (at !== -1) { count += 1; at = text.indexOf(needle, at + needle.length); }
  return count;
}

// Applies find/replace edits one after another. A "find" that is missing or ambiguous is an error the
// agent is told about, never guessed at.
export function applyEdits(oldText, edits) {
  let text = oldText;
  edits.forEach((edit, i) => {
    let find = edit.find;
    let n = countOccurrences(text, find);
    if (n === 0) {
      // models often drop trailing spaces or use \n for \r\n
      const normal = find.replace(/\r\n/g, "\n").replace(/[ \t]+$/gm, "");
      const lines = text.split("\n");
      const hit = lines.findIndex((_l, idx) => lines.slice(idx, idx + normal.split("\n").length).map((l) => l.replace(/[ \t]+$/g, "")).join("\n") === normal);
      if (hit >= 0) {
        find = lines.slice(hit, hit + normal.split("\n").length).join("\n");
        n = countOccurrences(text, find);
      }
    }
    if (n === 0) throw new Error(`Edit ${i + 1}: the text to replace was not found in the file.`);
    if (n > 1) throw new Error(`Edit ${i + 1}: the text to replace appears ${n} times; it must be unique.`);
    text = text.replace(find, () => edit.replace);
  });
  return text;
}

// The smallest single replacement that turns `oldText` into `newText`, so applying it keeps the
// cursor and scroll position of the rest of the file.
export function minimalEdit(oldText, newText) {
  let start = 0;
  const shortest = Math.min(oldText.length, newText.length);
  while (start < shortest && oldText[start] === newText[start]) start += 1;
  let endOld = oldText.length;
  let endNew = newText.length;
  while (endOld > start && endNew > start && oldText[endOld - 1] === newText[endNew - 1]) { endOld -= 1; endNew -= 1; }
  return { from: start, to: endOld, insert: newText.slice(start, endNew) };
}

// ---- showing the change ---------------------------------------------------------------------------------

// A line diff with a few lines of context. Returns rows { type: 'same'|'add'|'del'|'gap', text }.
export function lineDiff(oldText, newText, context = 2) {
  const a = oldText.split("\n");
  const b = newText.split("\n");
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head += 1;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail += 1;
  const A = a.slice(head, a.length - tail);
  const B = b.slice(head, b.length - tail);

  // longest common subsequence on the changed middle only (bounded, so a huge rewrite stays fast)
  const ops = [];
  if (A.length * B.length > 4_000_000) {
    A.forEach((t) => ops.push({ type: "del", text: t }));
    B.forEach((t) => ops.push({ type: "add", text: t }));
  } else {
    const table = Array.from({ length: A.length + 1 }, () => new Uint32Array(B.length + 1));
    for (let i = A.length - 1; i >= 0; i -= 1) {
      for (let j = B.length - 1; j >= 0; j -= 1) {
        table[i][j] = A[i] === B[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < A.length && j < B.length) {
      if (A[i] === B[j]) { ops.push({ type: "same", text: A[i] }); i += 1; j += 1; }
      else if (table[i + 1][j] >= table[i][j + 1]) { ops.push({ type: "del", text: A[i] }); i += 1; }
      else { ops.push({ type: "add", text: B[j] }); j += 1; }
    }
    while (i < A.length) { ops.push({ type: "del", text: A[i] }); i += 1; }
    while (j < B.length) { ops.push({ type: "add", text: B[j] }); j += 1; }
  }

  const rows = [];
  const before = a.slice(Math.max(0, head - context), head).map((text) => ({ type: "same", text }));
  if (head - context > 0) rows.push({ type: "gap", text: `${head - context} unchanged lines` });
  rows.push(...before, ...ops);
  const after = a.slice(a.length - tail, a.length - tail + context).map((text) => ({ type: "same", text }));
  rows.push(...after);
  if (tail - context > 0) rows.push({ type: "gap", text: `${tail - context} unchanged lines` });
  return rows;
}

export function diffStats(rows) {
  return { added: rows.filter((r) => r.type === "add").length, removed: rows.filter((r) => r.type === "del").length };
}

// ---- building the prompt ----------------------------------------------------------------------------------

// A file for the prompt, shortened around `focusLine` when it is very long.
export function fileForPrompt(path, text, focusLine = 1) {
  if (text.length <= MAX_FILE_CHARS) return `<<<FILE ${path}>>>\n${text}\n<<<END FILE>>>`;
  const lines = text.split("\n");
  const per = Math.floor(MAX_FILE_CHARS / 2 / 60);
  const from = Math.max(0, focusLine - 1 - per);
  const to = Math.min(lines.length, focusLine - 1 + per);
  return `<<<FILE ${path} (only lines ${from + 1}-${to} of ${lines.length} are shown)>>>\n${lines.slice(from, to).join("\n")}\n<<<END FILE>>>`;
}

export const QUICK_ACTIONS = [
  { id: "fix", label: "Fix errors", request: "Fix the compiler errors." },
  { id: "improve", label: "Improve selection", request: "Improve the selected text: clearer, tighter, same meaning. Keep all LaTeX commands." },
  { id: "table", label: "Add a table", request: "Add a small, well-formatted table (booktabs) that fits here, with placeholder data I can replace." },
  { id: "abstract", label: "Write an abstract", request: "Write a short abstract for this document based on its content." }
];

export { BS };
