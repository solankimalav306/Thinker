"""Reading the text of a scanned page (a page that has no text layer).

Two ways, chosen by the person in Preferences:
  "ai"    : the page picture goes to the AI model they already use (Gemini by default). Best on messy scans, handwriting
            and tables. The page leaves the computer, and it costs a few tokens.
  "local" : OCRia-nano, a small model that runs on any CPU through LiteParse. Nothing leaves the computer, and it is free.
            It is weaker on old scans, handwriting and maths.
"""
import base64
import json
import os
import tempfile
import threading
import time

PROMPT = (
    "Transcribe all the text on this page image exactly as written, in reading order.\n"
    "- Plain text only. Keep paragraphs apart with a blank line. Write tables as Markdown tables.\n"
    "- Write maths as LaTeX between dollar signs.\n"
    "- Do not describe pictures, do not add comments, do not translate, do not fix mistakes.\n"
    "- If the page has no readable text, reply with nothing at all."
)

_MAX_IMAGE_BYTES = 8 * 1024 * 1024


def _decode(image):
    """The bytes and the extension of a data URL or a bare base64 string."""
    text = str(image or "")
    ext = "png"
    if text.startswith("data:"):
        head, _, text = text.partition(",")
        if "jpeg" in head or "jpg" in head:
            ext = "jpg"
    raw = base64.b64decode(text, validate=False)
    if not raw or len(raw) > _MAX_IMAGE_BYTES:
        raise ValueError("The page picture is empty or too large.")
    return raw, ext


# ---- the AI model ---------------------------------------------------------------------------------------------------

def ocr_with_ai(data):
    from langchain_core.messages import HumanMessage
    from graph import create_llm

    raw, ext = _decode(data.get("image"))
    profile = data.get("profile") or {}
    state = {
        "api_format": str(profile.get("format") or data.get("apiFormat") or "gemini").strip().lower(),
        "api_url": str(profile.get("url") or data.get("apiUrl") or "").strip(),
        "api_key": str(profile.get("key") or data.get("apiKey") or "").strip(),
        "model": str(profile.get("model") or data.get("model") or "gemini-3.5-flash-lite").strip(),
    }
    llm = create_llm(state)
    mime = "image/jpeg" if ext == "jpg" else "image/png"
    message = HumanMessage(content=[
        {"type": "text", "text": PROMPT},
        {"type": "image_url", "image_url": {"url": f"data:{mime};base64,{base64.b64encode(raw).decode()}"}},
    ])
    last = None
    for attempt in range(2):          # one retry: a single hiccup should not lose a page
        try:
            from utils.llm_text import reply_text
            return reply_text(llm.invoke([message])).strip()
        except Exception as e:  # noqa: BLE001
            last = e
            time.sleep(1.5)
    raise RuntimeError(f"The AI could not read this page: {last}")


# ---- the local model --------------------------------------------------------------------------------------------------

_parser = None
_parser_lock = threading.Lock()


def local_status():
    """{"package": bool, "model": bool}: is LiteParse installed, and have its OCR models been downloaded?"""
    try:
        from liteparse import models
    except Exception:
        return {"package": False, "model": False}
    try:
        names = [str(getattr(m, "name", m)) for m in models.list()]
    except Exception:
        names = []
    return {"package": True, "model": any("ocria" in n.lower() for n in names)}


def local_install():
    """Download the OCRia-nano models once (about 60 MB)."""
    from liteparse import models
    models.pull("ocria-nano", quiet=True)
    return local_status()


def ocr_locally(data):
    global _parser
    from liteparse import LiteParse

    raw, ext = _decode(data.get("image"))
    with _parser_lock:
        if _parser is None:
            _parser = LiteParse(ocr_backend="ocria-nano", ocr_enabled=True, output_format="text", quiet=True)
        parser = _parser
    handle, path = tempfile.mkstemp(suffix=f".{ext}")
    try:
        with os.fdopen(handle, "wb") as f:
            f.write(raw)
        return str(parser.parse(path).text or "").strip()
    finally:
        try:
            os.remove(path)
        except OSError:
            pass


# ---- what has been read already ----------------------------------------------------------------------------------------
#
# Each page is read once. The text is kept next to the document's index, so opening the document again costs nothing, and
# the file also remembers which pages the index was built with.

_cache_lock = threading.Lock()


def _cache_path(data):
    return os.path.join(str(data["storagePath"]), f"{data['pdfId']}.ocr.json")


def cache_load(data):
    try:
        with open(_cache_path(data), "r", encoding="utf-8") as f:
            found = json.load(f)
        found.setdefault("pages", {})
        found.setdefault("indexed", [])
        return found
    except Exception:
        return {"pages": {}, "indexed": []}


def _cache_save(data, content):
    os.makedirs(str(data["storagePath"]), exist_ok=True)
    path = _cache_path(data)
    with open(path + ".tmp", "w", encoding="utf-8") as f:
        json.dump(content, f, ensure_ascii=False)
    os.replace(path + ".tmp", path)


def pages_to_index(data):
    """Pages whose scanned text must be in the index. True when the index was not built with all of them."""
    wanted = {int(p) for p in (data.get("ocrPages") or [])}
    with _cache_lock:
        return not wanted <= {int(p) for p in cache_load(data)["indexed"]}


def mark_indexed(data):
    wanted = sorted({int(p) for p in (data.get("ocrPages") or [])})
    if not wanted:
        return
    with _cache_lock:
        content = cache_load(data)
        content["indexed"] = sorted(set(content["indexed"]) | set(wanted))
        _cache_save(data, content)


# ---- one page ---------------------------------------------------------------------------------------------------------

def ocr_page(data):
    engine = str(data.get("engine") or "").lower()
    if engine not in ("ai", "local"):
        return {"error": "Reading scanned pages is turned off."}
    page = str(int(data.get("page") or 0))
    have = data.get("pdfId") and data.get("storagePath") and page != "0"
    if have:
        with _cache_lock:
            kept = cache_load(data)["pages"].get(page)
        if kept is not None and str(kept.get("text") or "").strip():
            return {"text": kept["text"], "cached": True}
    if engine == "local" and not local_status()["model"]:
        return {"error": "Offline reading is not set up yet. Download it in Preferences first."}
    text = ocr_with_ai(data) if engine == "ai" else ocr_locally(data)
    if have and text.strip():       # an empty result is not kept, so another reader can still try the page
        with _cache_lock:
            content = cache_load(data)
            content["pages"][page] = {"engine": engine, "text": text}
            _cache_save(data, content)
    return {"text": text}
