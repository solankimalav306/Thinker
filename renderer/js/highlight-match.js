// Finding a phrase inside a page's text layer. A PDF's text comes in pieces, and a line wrap or an extra space inside a
// sentence is normal ("a fleet of 14  vessels"), so matching ignores differences in spacing and capital letters.

// lower case, and every run of white space becomes one space
export function normalize(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim().toLowerCase();
}

// does the page's text contain the phrase?
export function pageHasPhrase(pageText, phrase) {
  const target = normalize(phrase);
  return target.length >= 2 && normalize(pageText).includes(target);
}

// The pieces of text are joined with a space. Returns where the phrase starts and ends as { span, offset } pairs inside
// the original pieces, or null. A phrase made only of letters and spaces must not start or end inside a longer word.
export function findPhrase(pieces, phrase, from = 0) {
  const target = normalize(phrase);
  if (target.length < 2) return null;
  const chars = []; // normalised characters, each remembering the piece and offset it came from
  let pendingSpace = null;
  pieces.forEach((piece, span) => {
    const text = String(piece ?? "");
    if (chars.length && !pendingSpace) pendingSpace = true; // the join between two pieces counts as one space
    for (let offset = 0; offset < text.length; offset += 1) {
      const ch = text[offset];
      if (/\s/.test(ch)) {
        if (chars.length) pendingSpace = true;
        continue;
      }
      if (pendingSpace) { chars.push({ ch: " ", span, offset }); pendingSpace = null; }
      chars.push({ ch: ch.toLowerCase(), span, offset });
    }
  });
  const flat = chars.map((c) => c.ch).join("");
  const plain = /^[\w ]+$/.test(target);
  let at = flat.indexOf(target, from);
  while (at !== -1) {
    const before = flat.charAt(at - 1);
    const after = flat.charAt(at + target.length);
    if (!plain || (!/\w/.test(before) && !/\w/.test(after))) {
      const last = chars[at + target.length - 1];
      return { start: { span: chars[at].span, offset: chars[at].offset }, end: { span: last.span, offset: last.offset + 1 }, next: at + target.length };
    }
    at = flat.indexOf(target, at + 1);
  }
  return null;
}

// The character ranges to mark in every piece: Map(span -> [[from, to], ...]) for all the phrases
export function markRanges(pieces, phrases) {
  const marks = new Map();
  const add = (span, from, to) => {
    if (to <= from) return;
    if (!marks.has(span)) marks.set(span, []);
    marks.get(span).push([from, to]);
  };
  for (const phrase of phrases) {
    const hit = findPhrase(pieces, phrase);
    if (!hit) continue;
    for (let span = hit.start.span; span <= hit.end.span; span += 1) {
      const length = String(pieces[span] ?? "").length;
      add(span, span === hit.start.span ? hit.start.offset : 0, span === hit.end.span ? hit.end.offset : length);
    }
  }
  for (const [span, ranges] of marks) {
    ranges.sort((a, b) => a[0] - b[0]);
    const merged = [];
    for (const r of ranges) {
      const last = merged[merged.length - 1];
      if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
      else merged.push([...r]);
    }
    marks.set(span, merged);
  }
  return marks;
}
