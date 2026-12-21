import json

import pytest
from langchain_core.messages import AIMessageChunk

import graph


class FakeStreamLLM:
    def stream(self, _input):
        yield AIMessageChunk(content="Hel")
        yield AIMessageChunk(content=[{"type": "text", "text": "lo"}])
        yield AIMessageChunk(content="", usage_metadata={"input_tokens": 12, "output_tokens": 3, "total_tokens": 15})

    def get_num_tokens(self, text):
        raise AssertionError("must not count tokens over the network")


def test_stream_sends_pieces_and_returns_the_whole_reply_with_real_usage():
    graph.reset_token_session()
    got = []
    reply = graph.stream_llm_tracked(FakeStreamLLM(), {"user_query": "q"}, "prompt text", got.append, node="ask")
    assert got == ["Hel", "lo"]
    assert graph.reply_text(reply) == "Hello"
    totals = graph.get_token_session()["totals"]
    assert totals["input"] == 12 and totals["output"] == 3


def test_stop_ends_the_stream():
    def stop(_text):
        raise graph.jobs.Cancelled()
    with pytest.raises(graph.jobs.Cancelled):
        graph.stream_llm_tracked(FakeStreamLLM(), {}, "p", stop)


def test_route_sends_chunks_then_a_final_line(monkeypatch):
    from fastapi.testclient import TestClient
    import main

    def fake_invoke(data, on_chunk=None):
        on_chunk("A")
        on_chunk("B")
        return {"intent": "ask", "response_text": "AB"}

    monkeypatch.setattr(main, "invoke_agent", fake_invoke)
    with TestClient(main.app) as client:
        res = client.post("/agent/invoke-stream", json={"requestId": "r1"})
    lines = [json.loads(l) for l in res.text.splitlines() if l.strip()]
    assert lines == [{"chunk": "A"}, {"chunk": "B"}, {"final": {"intent": "ask", "response_text": "AB"}}]


def test_route_reports_an_error_as_a_final_line(monkeypatch):
    from fastapi.testclient import TestClient
    import main

    def boom(data, on_chunk=None):
        raise RuntimeError("no key")

    monkeypatch.setattr(main, "invoke_agent", boom)
    with TestClient(main.app) as client:
        res = client.post("/agent/invoke-stream", json={})
    assert json.loads(res.text.strip().splitlines()[-1]) == {"final": {"error": "no key"}}
