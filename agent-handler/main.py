import hmac
import json
import os
import queue
import threading

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, StreamingResponse
from services.indexing import indexing_service
from services.retrieval import retrieval_service
from services.dictionary import dictionary_service
from services import jobs
from services.jobs import Cancelled


# The AI pipeline (LangChain, LangGraph, Gemini) takes over a second to load. The server answers /health without it and
# loads it on a second thread, so the app can open at once; a request that arrives first simply waits for it.
def invoke_agent(data, on_chunk=None):
    from graph import invoke_agent as run
    return run(data, on_chunk=on_chunk)


def summarize_knowledge_cache(data):
    from graph import summarize_knowledge_cache as run
    return run(data)


def _warm_up():
    try:
        import graph  # noqa: F401
    except Exception as e:
        print(f"Could not pre-load the AI pipeline: {e}", flush=True)


app = FastAPI()


@app.on_event("startup")
def _start_warm_up():
    threading.Thread(target=_warm_up, daemon=True).start()

# The Electron main process generates a per-launch token and passes it in the environment.
# Without it (e.g. a stray local process hitting the port) every request is refused.
API_TOKEN = os.environ.get("THINKER_TOKEN", "")


@app.middleware("http")
async def require_token(request: Request, call_next):
    if API_TOKEN:
        supplied = request.headers.get("x-thinker-token", "")
        if not hmac.compare_digest(supplied, API_TOKEN):
            return JSONResponse({"error": "unauthorized"}, status_code=401)
    return await call_next(request)

@app.get("/")
async def root():
    return {"message": "Hello World"}

@app.get("/health")
async def health():
    return {"status": "ok"}

@app.post("/index")
def index_pdf(data: dict):
    return indexing_service(data)

@app.post("/query")
def query_pdf(data: dict):
    return retrieval_service(data)

@app.post("/define")
def define_word(data: dict):
    word = data.get("word")
    context = data.get("context", "")
    api_key = data.get("apiKey")
    model = data.get("model", "gemini-3.5-flash-lite")
    api_format = data.get("apiFormat", "gemini")
    api_url = data.get("apiUrl", "")
    return dictionary_service(word, context, api_key, model, api_format, api_url)

@app.post("/agent/invoke")
def agent_invoke(data: dict):
    try:
        return invoke_agent(data)
    except Exception as e:
        print(f"Agent invocation failed: {e}")
        return {"error": str(e)}

# Answers being streamed, by the app's request id, so Stop can end one.
_streams = {}


@app.post("/agent/invoke-stream")
def agent_invoke_stream(data: dict):
    """Same as /agent/invoke, but sent as lines of JSON: {"chunk": "text"} while an answer is being written, then one
    {"final": <what /agent/invoke returns>} (or {"cancelled": true}). Routes that cannot stream send only the last line."""
    request_id = str(data.get("requestId") or "")
    events = queue.Queue()
    stopped = threading.Event()
    if request_id:
        _streams[request_id] = stopped

    def on_chunk(text):
        if stopped.is_set():
            raise Cancelled()
        events.put({"chunk": text})

    def work():
        try:
            events.put({"final": invoke_agent(data, on_chunk=on_chunk)})
        except Cancelled:
            events.put({"cancelled": True})
        except Exception as e:
            print(f"Agent invocation failed: {e}")
            events.put({"final": {"error": str(e)}})

    def lines():
        threading.Thread(target=work, daemon=True).start()
        try:
            while True:
                event = events.get()
                yield json.dumps(event) + "\n"
                if "final" in event or "cancelled" in event:
                    return
        finally:
            stopped.set()       # the reader went away: stop writing
            _streams.pop(request_id, None)

    return StreamingResponse(lines(), media_type="application/x-ndjson")


@app.get("/agent/job/{job_id}")
def agent_job(job_id: str):
    job = jobs.get(job_id)
    if job is None:
        return {"state": "error", "error": "That request is no longer running."}
    return job.snapshot(with_result=True)

@app.post("/ocr/page")
def ocr_page_route(data: dict):
    from services.ocr import ocr_page
    try:
        return ocr_page(data)
    except Exception as e:
        print(f"OCR failed: {e}")
        return {"error": str(e)}


@app.get("/ocr/local/status")
def ocr_local_status():
    from services.ocr import local_status
    return local_status()


@app.post("/ocr/local/install")
def ocr_local_install():
    from services.ocr import local_install
    try:
        return local_install()
    except Exception as e:
        return {"error": f"Could not download the offline reader: {e}"}


@app.post("/agent/cancel")
def agent_cancel(data: dict):
    stream = _streams.get(str(data.get("requestId") or ""))
    if stream:
        stream.set()
    return {"stopped": jobs.cancel(data.get("job"), data.get("requestId")) or bool(stream)}

@app.post("/agent/summarize-cache")
def agent_summarize_cache(data: dict):
    try:
        return summarize_knowledge_cache(data)
    except Exception as e:
        print(f"Cache summarization failed: {e}")
        return {"error": str(e)}

if __name__ == "__main__":
    import uvicorn
    import sys
    import os
    port = 8000
    if len(sys.argv) > 1:
        try:
            port = int(sys.argv[1])
        except ValueError:
            pass
    else:
        port = int(os.environ.get("PORT", 8000))
    print(f"Starting uvicorn server on port {port}...", flush=True)
    uvicorn.run(app, host="127.0.0.1", port=port)
