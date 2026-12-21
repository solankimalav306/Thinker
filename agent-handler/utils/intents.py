import re

# In Document-only mode the answer must come from the document. Two routes would leave it:
# "define" asks a dictionary (general knowledge) and "search" sends the question to the web.
DOCUMENT_ONLY_ALLOWED = {"ask", "highlight", "note", "mindmap", "comment"}


def constrain_intent(intent, mode, multi=False):
    """Return the intent to run for this mode. Anything that would leave the document becomes "ask".

    A question asked across several documents is always an "ask": notes, highlights, mind maps and
    sticky notes belong to one document at a time.
    """
    if multi:
        return "ask"
    if mode == "document" and intent not in DOCUMENT_ONLY_ALLOWED:
        return "ask"
    return intent


# ---- rules first: only call the model to pick a route when the words are not clear -----------------------------------
#
# Most messages are plain questions. Asking a model "which route is this?" before the real answer costs a whole extra
# round trip, so the obvious cases are decided here from the words. classify_intent() returns None ("unsure") for
# anything it is not sure of, and the caller then asks the model exactly as before.

_LEAD = r"^\s*(?:(?:please|pls|hey|ok|okay|now|and|then)[ ,]+)*(?:(?:can|could|would|will) you\s+(?:please\s+)?|i (?:want|need|would like) you to\s+|i(?:'d| would) like (?:you to\s+)?)?(?:please\s+)?"
_MAKE = r"(?:make|create|draw|generate|build|produce|give|show|write|draft|prepare|do)"

_RE_HIGHLIGHT = re.compile(_LEAD + r"(?:highlight|underline)\b", re.I)
_RE_MINDMAP = re.compile(_LEAD + _MAKE + r"\b[^.?!]{0,30}\b(?:mind ?map|concept map)\b", re.I)
_RE_NOTE = re.compile(_LEAD + r"(?:" + _MAKE + r"|take)\b[^.?!]{0,25}\b(?:notes|study guide)\b", re.I)
_RE_COMMENT = re.compile(_LEAD + r"(?:add|put|leave|place|attach|insert)\b[^.?!]{0,20}\b(?:sticky(?: note)?|comment)\b", re.I)
_RE_SEARCH = re.compile(_LEAD + r"(?:search|google|look up)\b[^.?!]{0,20}\b(?:the )?(?:web|internet|online)\b", re.I)
_TERM = r"[\w][\w\-]{0,29}"
_RE_DEFINE = re.compile(r"^\s*(?:please\s+)?(?:define|definition of)\s+[\"'“]?(" + _TERM + r")[\"'”]?\s*[?.!]*\s*$|"
                        r"^\s*what(?:'s| is| does)\s+[\"'“]?(" + _TERM + r")[\"'”]?\s+mean\??\s*$|"
                        r"^\s*what is the (?:meaning|definition) of\s+[\"'“]?(" + _TERM + r")[\"'”]?\s*\??\s*$", re.I)
_RE_QUESTION = re.compile(
    r"^\s*(?:(?:and|so|ok|okay|also|but)[ ,]+)?(?:what|whats|what's|how|why|who|whom|whose|when|where|which|explain|summari[sz]e|"
    r"describe|compare|list|tell me|walk me through|is|are|was|were|does|do|did|can|could|should|will|would|has|have)\b", re.I)
# a question about the outside world, not the document: leave it to the model (it may be a web search)
_RE_OUTSIDE = re.compile(r"\b(?:current(?:ly)?|latest|today|tonight|tomorrow|yesterday|news|price of|stock|weather|score|"
                         r"live|right now|this (?:week|month|year)|online|internet|google|http|www\.|\.com|\.org)\b|\b20[2-9]\d\b", re.I)


def classify_intent(query, artifacts=False):
    """The route the words make clear, or None when unsure (then the model decides).

    Returns one of: ask, define, highlight, note, mindmap, search, comment. A request to make a quiz, flashcards, a table
    or a timeline comes back as "ask": the artifact step that runs after routing turns it into the artifact.
    """
    text = str(query or "").strip()
    if not text:
        return None
    if artifacts:
        from utils.artifacts import identify
        found = identify(text)
        if found["explicit"] or (found["kind"] and found["verb"] and found["plain"]):
            return "ask"          # decided by the artifact step, which reads the same words
        if found["verb"] and not _RE_QUESTION.match(text):
            return None           # "make me a ..." something we do not recognise: let the model look at it
    if _RE_HIGHLIGHT.match(text):
        return "highlight"
    if _RE_MINDMAP.match(text):
        return "mindmap"
    if _RE_NOTE.match(text):
        return "note"
    if _RE_COMMENT.match(text):
        return "comment"
    if _RE_SEARCH.match(text):
        return "search"
    if _RE_DEFINE.match(text):
        return "define"
    if _RE_OUTSIDE.search(text):
        return None
    if _RE_QUESTION.match(text):
        return "ask"
    return None
