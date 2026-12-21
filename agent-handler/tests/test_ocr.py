import base64

import numpy as np
import pytest

from services import indexing, ocr, retrieval

PNG = "data:image/png;base64," + base64.b64encode(b"\x89PNG fake bytes").decode()
PDF_ID = "b" * 64


def fake_embed(texts):
    rng = np.random.default_rng(1)
    return np.array([rng.random(8) for _ in texts])


@pytest.fixture(autouse=True)
def stubs(monkeypatch):
    monkeypatch.setattr(indexing, "embed", fake_embed)
    monkeypatch.setattr(retrieval, "embed", fake_embed)


def test_off_reads_nothing():
    assert "error" in ocr.ocr_page({"engine": "off", "image": PNG})


def test_ai_engine_sends_the_picture_and_keeps_each_page_once(tmp_path, monkeypatch):
    calls = []
    monkeypatch.setattr(ocr, "ocr_with_ai", lambda data: calls.append(data["page"]) or "Water report text")
    data = {"engine": "ai", "image": PNG, "page": 2, "pdfId": PDF_ID, "storagePath": str(tmp_path)}
    assert ocr.ocr_page(data) == {"text": "Water report text"}
    again = ocr.ocr_page(data)
    assert again["text"] == "Water report text" and again["cached"] is True
    assert calls == [2]            # the second time came from the kept copy, not the model


def test_ai_engine_retries_once_then_reports_the_failure(monkeypatch):
    import types, sys
    attempts = []

    class Boom:
        def invoke(self, _m):
            attempts.append(1)
            raise RuntimeError("quota")

    fake_graph = types.SimpleNamespace(create_llm=lambda state: Boom())
    monkeypatch.setitem(sys.modules, "graph", fake_graph)
    monkeypatch.setattr(ocr.time, "sleep", lambda _s: None)
    with pytest.raises(RuntimeError, match="could not read"):
        ocr.ocr_with_ai({"image": PNG, "profile": {"format": "gemini", "key": "k"}})
    assert len(attempts) == 2


def test_oversized_or_empty_pictures_are_refused():
    with pytest.raises(ValueError):
        ocr.ocr_with_ai({"image": ""})


def test_local_needs_its_models_first(monkeypatch):
    monkeypatch.setattr(ocr, "local_status", lambda: {"package": True, "model": False})
    assert "not set up" in ocr.ocr_page({"engine": "local", "image": PNG})["error"]


def test_local_status_is_safe_when_liteparse_is_missing(monkeypatch):
    import builtins
    real = builtins.__import__

    def refuse(name, *a, **k):
        if name.startswith("liteparse"):
            raise ImportError(name)
        return real(name, *a, **k)

    monkeypatch.setattr(builtins, "__import__", refuse)
    assert ocr.local_status() == {"package": False, "model": False}


def test_an_index_made_before_the_scanned_pages_were_read_is_rebuilt_once(tmp_path):
    base = {"storagePath": str(tmp_path), "pdfId": PDF_ID}
    first = indexing.indexing_service({**base, "pages": [{"page": 1, "text": ""}, {"page": 2, "text": ""}]})
    assert first["status"] == "indexed" and first["chunks"] == 0
    assert indexing.indexing_service({**base, "pages": [{"page": 1, "text": ""}]})["status"] == "already indexed"

    read = [{"page": 1, "text": "The reservoir reached 41.7 metres on 14 April."}, {"page": 2, "text": ""}]
    second = indexing.indexing_service({**base, "pages": read, "ocrPages": [1]})
    assert second["status"] == "indexed" and second["chunks"] == 1
    # the same pages again: nothing to do
    assert indexing.indexing_service({**base, "pages": read, "ocrPages": [1]})["status"] == "already indexed"
    found = retrieval.retrieval_service({"query": "reservoir", "pdfId": PDF_ID, "storagePath": str(tmp_path), "k": 3})
    assert any("41.7" in c["text"] for c in found["chunks"])


def test_an_empty_result_is_not_kept_so_another_reader_can_try(tmp_path, monkeypatch):
    texts = iter(["", "Read by the second reader"])
    monkeypatch.setattr(ocr, "ocr_with_ai", lambda data: next(texts))
    data = {"engine": "ai", "image": PNG, "page": 5, "pdfId": PDF_ID, "storagePath": str(tmp_path)}
    assert ocr.ocr_page(data)["text"] == ""
    assert ocr.ocr_page(data)["text"] == "Read by the second reader"
