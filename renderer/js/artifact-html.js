// The pure parts of artifacts: finding them in a reply and reading their data.
// (Showing them safely is artifact-view.js and the sandboxed frame.)

const MAX_TITLE = 80;

export function cleanTitle(raw) {
  return decode(String(raw || "").replace(/<[^>]*>/g, "")).replace(/\s+/g, " ").trim().slice(0, MAX_TITLE) || "Artifact";
}

const ENTITIES = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&#x27;": "'", "&apos;": "'" };
const decode = (text) => String(text).replace(/&(?:amp|lt|gt|quot|apos|#39|#x27);/g, (m) => ENTITIES[m] ?? m);

// The kinds an artifact can be (see artifact-spec.js for what each is). Kept in step with that list.
export const ARTIFACT_KINDS = ["quiz", "flashcards", "table", "timeline"];
const spec = () => globalThis.TKSpec;

// The kind the model named, or "" when it is not one this app makes (an older reply may name a kind that was removed).
export function artifactKind(declared) {
  const named = String(declared || "").trim().toLowerCase();
  return ARTIFACT_KINDS.includes(named) ? named : "";
}

// Splits a reply into text and artifact parts. An artifact that was never closed (the reply was cut off)
// is still shown, marked incomplete.
export function splitArtifacts(reply) {
  const text = String(reply ?? "")
    .replace(/```(?:html)?\s*(<artifact\b)/gi, "$1")
    .replace(/(<\/artifact>)\s*```/gi, "$1");
  const parts = [];
  const open = /<artifact\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi;
  let cursor = 0;
  let match;
  while ((match = open.exec(text)) !== null) {
    if (match.index > cursor) parts.push({ type: "text", text: text.slice(cursor, match.index) });
    const bodyStart = match.index + match[0].length;
    const closeAt = text.toLowerCase().indexOf("</artifact>", bodyStart);
    const complete = closeAt !== -1;
    const body = text.slice(bodyStart, complete ? closeAt : text.length);
    const title = /\btitle\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(match[1]);
    const type = /\btype\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(match[1]);
    const html = body.trim();
    const kind = artifactKind(type ? type[1] ?? type[2] : "");
    const part = { type: "artifact", title: cleanTitle(title ? title[1] ?? title[2] : ""), html, kind, complete };
    // a kind drawn from data arrives as JSON; what cannot be read is shown as a note, never as a broken card
    if (kind && spec()?.isLive(kind)) {
      const parsed = spec().parse(kind, html);
      if (parsed.ok) { part.html = ""; part.spec = parsed.spec; }
      else { part.html = ""; part.error = complete ? parsed.error : "This one was cut off before it was finished."; }
    } else {
      part.html = "";
      part.error = "That kind of artifact is no longer made, so it can't be shown.";
    }
    parts.push(part);
    cursor = complete ? closeAt + "</artifact>".length : text.length;
    open.lastIndex = cursor;
  }
  if (cursor < text.length) parts.push({ type: "text", text: text.slice(cursor) });
  return parts.filter((p) => p.type === "artifact" || p.text.trim() !== "");
}

// Colour tokens passed into the frame, named by the app's own CSS variables.
export const TOKEN_MAP = {
  "--tk-bg": "--surface",
  "--tk-surface": "--surface-2",
  "--tk-sunken": "--sunken",
  "--tk-text": "--text",
  "--tk-text-2": "--text-2",
  "--tk-text-3": "--text-3",
  "--tk-border": "--border",
  "--tk-primary": "--primary",
  "--tk-on-primary": "--on-primary",
  "--tk-bad": "--danger"
};
