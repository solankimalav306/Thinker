import time

import graph


class FakeLLM:
    def invoke(self, prompt):
        class R:
            content = "### Abstract\n- short"
            usage_metadata = None
        return R()


def test_summary_runs_after_the_answer_and_keeps_newer_messages(tmp_path, monkeypatch):
    monkeypatch.setattr(graph, "create_llm", lambda state: FakeLLM())
    monkeypatch.setattr("embeddings.embed", lambda texts: [__import__("numpy").zeros(2) for _ in texts], raising=False)
    storage, pid = str(tmp_path), "doc1"
    cache = graph.normalize_knowledge_cache({})
    for i in range(5):
        graph.append_cache_message(cache, "user" if i % 2 == 0 else "assistant", f"m{i}")
    graph.save_knowledge_cache(storage, pid, cache)

    graph.summarize_in_background({"storage_path": storage, "pdf_id": pid}, storage, pid)
    for _ in range(100):
        if graph.normalize_knowledge_cache(graph.load_knowledge_cache(storage, pid))["summary"].get("text"):
            break
        time.sleep(0.05)

    done = graph.normalize_knowledge_cache(graph.load_knowledge_cache(storage, pid))
    assert "Abstract" in done["summary"]["text"]
    assert done["messages"] == []


def test_short_chats_are_left_alone(tmp_path, monkeypatch):
    monkeypatch.setattr(graph, "create_llm", lambda state: (_ for _ in ()).throw(AssertionError("should not summarise")))
    storage, pid = str(tmp_path), "doc2"
    cache = graph.normalize_knowledge_cache({})
    graph.append_cache_message(cache, "user", "hi")
    graph.save_knowledge_cache(storage, pid, cache)
    graph.summarize_in_background({"storage_path": storage, "pdf_id": pid}, storage, pid)
    time.sleep(0.3)
    assert len(graph.normalize_knowledge_cache(graph.load_knowledge_cache(storage, pid))["messages"]) == 1
