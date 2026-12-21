"""Making sure a highlight the AI picked is really in the document.

The model is asked to copy short spans exactly, but it sometimes paraphrases. A highlight that is not in the text cannot
be drawn, so each span is checked against the passages the answer was built from. A near miss is replaced by the closest
real sentence; a span with no match at all is dropped.
"""
import re


def norm(value):
    return re.sub(r"\s+", " ", str(value or "")).strip().lower()


def _words(value):
    return set(re.findall(r"[a-z0-9]+", norm(value)))


def _sentences(text):
    flat = re.sub(r"\s+", " ", str(text or "")).strip()
    return [s.strip() for s in re.split(r"(?<=[.!?:])\s+(?=[A-Z0-9\"'(])", flat) if len(s.strip()) > 3]


def _clip(sentence, limit=160):
    if len(sentence) <= limit:
        return sentence
    cut = sentence[:limit].rsplit(" ", 1)[0]
    return cut or sentence[:limit]


def resolve_spans(spans, hits, min_overlap=0.4):
    """spans: [{"text", "page"}] as the model gave them. hits: retrieved passages [{"text", "page"}].
    Returns [{"type": "highlight", "text", "page"}] with only text that is really in a passage."""
    passages = [(h.get("page"), re.sub(r"\s+", " ", str(h.get("text", ""))).strip()) for h in hits if str(h.get("text", "")).strip()]
    out, seen = [], set()

    def keep(text, page):
        key = norm(text)
        if key and key not in seen:
            seen.add(key)
            out.append({"type": "highlight", "text": text, "page": page})

    for span in spans:
        text = re.sub(r"\s+", " ", str(span.get("text", ""))).strip()
        if len(text) < 3:
            continue
        wanted = span.get("page")
        # 1. the exact words are in a passage (the one for the page the model named first)
        ordered = sorted(passages, key=lambda p: 0 if p[0] == wanted else 1)
        exact = next(((page, body) for page, body in ordered if norm(text) in norm(body)), None)
        if exact:
            keep(text, exact[0])
            continue
        # 2. a paraphrase: the real sentence that shares the most words with it
        mine = _words(text)
        best, best_score = None, 0.0
        for page, body in ordered:
            for sentence in _sentences(body):
                theirs = _words(sentence)
                if not theirs or not mine:
                    continue
                score = len(mine & theirs) / len(mine | theirs)
                if score > best_score:
                    best, best_score = (page, sentence), score
        if best and best_score >= min_overlap:
            keep(_clip(best[1]), best[0])
    return out


def describe(highlights):
    """The sentence shown in the chat, true to what was found."""
    if not highlights:
        return "I could not find a passage in this PDF to highlight for that."
    pages = sorted({h["page"] for h in highlights if isinstance(h.get("page"), int)})
    count = f"{len(highlights)} passage" + ("" if len(highlights) == 1 else "s")
    where = (" on page " if len(pages) == 1 else " on pages ") + ", ".join(str(p) for p in pages) if pages else ""
    return f"I highlighted {count}{where}."
