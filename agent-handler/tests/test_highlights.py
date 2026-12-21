from utils.highlights import describe, resolve_spans

PAGE2 = "1. Company overview  Harbor Lights Shipping was founded in 1987 in Rotterdam and today operates a fleet of 14  vessels: 9 container ships, 3 bulk carriers and 2 tankers.  The head office is in Rotterdam."
PAGE5 = "4. Fuel planning At a cruising speed of 14 knots a container ship burns 42 tonnes of fuel per day. Slow steaming is approved by the Operations Desk only. Fuel reserves must cover the  planned voyage plus 15 percent."
HITS = [{"page": 2, "text": PAGE2}, {"page": 5, "text": PAGE5}]


def test_a_span_that_is_really_in_the_text_is_kept_even_with_a_line_wrap():
    out = resolve_spans([{"text": "operates a fleet of 14 vessels", "page": 2}, {"text": "Fuel reserves must cover the planned voyage plus 15 percent", "page": 5}], HITS)
    assert [(h["text"], h["page"]) for h in out] == [("operates a fleet of 14 vessels", 2), ("Fuel reserves must cover the planned voyage plus 15 percent", 5)]


def test_a_paraphrase_is_replaced_by_the_closest_real_sentence():
    out = resolve_spans([{"text": "the fuel reserve should be the voyage plan plus 15 percent", "page": 5}], HITS)
    assert len(out) == 1 and out[0]["page"] == 5 and "Fuel reserves must cover" in out[0]["text"]


def test_something_that_is_nowhere_in_the_text_is_dropped_and_duplicates_are_merged():
    spans = [{"text": "the moon is made of cheese and nothing else", "page": 2}, {"text": "founded in 1987", "page": 2}, {"text": "Founded in  1987", "page": 2}]
    out = resolve_spans(spans, HITS)
    assert [h["text"] for h in out] == ["founded in 1987"]


def test_the_message_says_what_was_found():
    assert describe([]).startswith("I could not find")
    assert describe([{"text": "a", "page": 2}]) == "I highlighted 1 passage on page 2."
    assert describe([{"text": "a", "page": 5}, {"text": "b", "page": 2}]) == "I highlighted 2 passages on pages 2, 5."
