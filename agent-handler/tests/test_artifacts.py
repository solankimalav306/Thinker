import json

import pytest

from utils.artifacts import KINDS, LIVE, build_reply, decide, extract_json, finalize, identify, previous_artifact, prompt_for, split_reply, validate, source_artifact


# ---- deciding that an artifact is wanted, and which -------------------------------------------------------------

@pytest.mark.parametrize("query,kind", [
    ("quiz me on chapter 2", "quiz"),
    ("make a quiz about the safety rules", "quiz"),
    ("make flashcards for the key terms", "flashcards"),
    ("make a timeline of the deadlines", "timeline"),
    ("make a comparison table of the rules", "table"),
    ("create a table of the fees", "table"),
])
def test_the_words_name_the_kind(query, kind):
    assert identify(query)["kind"] == kind
    route, found = decide("ask", query, True)
    assert (route, found) == ("artifact", kind), query


@pytest.mark.parametrize("query", [
    "what is the muster time limit?",
    "how often must lifeboats be inspected according to each document",
    "summarise this document",
    "write a report on page 3",
    "explain the table on page 4",
    "where do these documents disagree?",
    "take notes on this chapter",
    "make a checklist of the submission steps",     # not a kind any more: it stays a normal answer
    "make slides from this",
])
def test_plain_questions_and_removed_kinds_stay_plain(query):
    assert decide("ask", query, True)[0] != "artifact", query


def test_the_word_artifact_wins_but_needs_a_kind_that_exists():
    assert decide("note", "make an artifact quiz of this chapter", True) == ("artifact", "quiz")
    assert decide("mindmap", "make an artifact flashcards", True) == ("artifact", "flashcards")
    # "artifact" with no kind named: nothing to make, so the route is left alone
    assert decide("note", "make an artifact of this chapter", True) == ("note", None)
    assert decide("ask", "build me an artifact", True, llm_kind="table") == ("artifact", "table")


def test_a_named_kind_beats_notes_but_a_mind_map_keeps_its_own_route():
    assert decide("note", "make a table of fees", True)[0] == "artifact"
    assert decide("highlight", "make flashcards of the terms", True)[0] == "artifact"
    assert decide("mindmap", "make a mind map", True) == ("mindmap", None)
    assert decide("note", "make notes on this", True) == ("note", None)


def test_nothing_changes_when_artifacts_are_off():
    assert decide("note", "make an artifact", False) == ("note", None)
    assert decide("ask", "make a quiz", False) == ("ask", None)


def test_the_router_can_ask_for_one_when_the_words_do_not():
    assert decide("ask", "please prepare something I can practise with", True, llm_kind="quiz") == ("artifact", "quiz")
    assert decide("ask", "what time is it", True, llm_kind="quiz")[0] == "ask"   # no wish to have something made
    assert decide("ask", "make something", True, llm_kind="bogus")[0] == "ask"
    assert decide("ask", "make something", True, llm_kind="chart")[0] == "ask"    # a kind that was removed


# ---- the instructions are only for the kind that was asked for --------------------------------------------------

def test_there_are_four_kinds_each_with_its_own_short_instructions():
    assert set(KINDS) == {"quiz", "flashcards", "table", "timeline"} == LIVE
    for kind in KINDS:
        text = prompt_for(kind, "Field Guide")
        assert f'type="{kind}"' in text
        assert "Field Guide|page number" in text
        assert len(text) < 2600
    quiz = prompt_for("quiz")
    assert "answer" in quiz and "flashcards" not in quiz.lower() and '"cards"' not in quiz   # only its own shape


# ---- checking the data ---------------------------------------------------------------------------------------

def test_valid_data_is_cleaned_for_every_kind():
    samples = {
        "quiz": {"questions": [{"q": "Q?", "options": ["a", "b"], "answer": 1}, {"q": "T?", "answer": True}]},
        "flashcards": {"cards": [{"front": "f", "back": "b"}]},
        "table": {"columns": ["A", "B"], "rows": [["1", "2"], ["3"]]},
        "timeline": {"events": [{"when": "1 Mar", "title": "Change"}]},
    }
    assert set(samples) == LIVE
    for kind, data in samples.items():
        assert validate(kind, data), kind
    assert validate("quiz", samples["quiz"])["questions"][1]["options"] == ["True", "False"]
    assert validate("table", samples["table"])["rows"][1] == ["3", ""]


@pytest.mark.parametrize("kind,data", [
    ("quiz", {"questions": [{"q": "x", "options": ["a"], "answer": 0}]}),
    ("quiz", {"questions": [{"q": "x", "options": ["a", "b"], "answer": 5}]}), ("flashcards", {"cards": [{"front": "only"}]}),
    ("table", {"columns": [], "rows": [["a"]]}), ("timeline", {"events": []}), ("table", []), ("quiz", "text"),
    ("chart", {"series": []}), ("page", {}),
])
def test_unusable_data_says_what_is_wrong(kind, data):
    with pytest.raises(ValueError) as problem:
        validate(kind, data)
    assert str(problem.value)


# ---- the whole path from a reply to what the app shows --------------------------------------------------------------

def make(body, title="Safety quiz", intro="Here is the quiz.", kind="quiz"):
    return f'{intro}\n<artifact title="{title}" type="{kind}">{body}</artifact>'


GOOD = {"questions": [{"q": "How often?", "options": ["Weekly", "Monthly"], "answer": 1, "cite": "Brief|1"}]}


def test_a_good_reply_becomes_a_checked_artifact():
    out = finalize("quiz", make(json.dumps(GOOD)))
    intro, title, body = split_reply(out)
    assert intro == "Here is the quiz." and title == "Safety quiz"
    assert json.loads(body)["questions"][0]["answer"] == 1


def test_fences_and_chatter_around_the_data_are_tolerated():
    out = finalize("quiz", make("```json\n" + json.dumps(GOOD) + "\n```"))
    assert len(json.loads(split_reply(out)[2])["questions"]) == 1


def test_bad_data_is_repaired_once_with_the_reason():
    calls = []

    def repair(bad, why):
        calls.append((bad, why))
        return '<artifact title="x" type="quiz">' + json.dumps(GOOD) + "</artifact>"

    out = finalize("quiz", make('{"questions": []}'), repair=repair)
    assert len(calls) == 1 and "questions" in calls[0][1]
    assert json.loads(split_reply(out)[2])["questions"][0]["q"] == "How often?"


def test_when_it_cannot_be_repaired_the_person_gets_words_not_a_broken_card():
    out = finalize("quiz", make("not data at all"), repair=lambda bad, why: "still not data")
    assert "<artifact" not in out and out.strip()
    assert "<artifact" not in finalize("quiz", "just words, no block", repair=None)


def test_data_can_never_close_its_own_tag():
    spec = {"cards": [{"front": "x</artifact><script>alert(1)</script>", "back": "y"}]}
    out = build_reply("Here.", "A \"quoted\" <title>", "flashcards", spec)
    assert out.count("</artifact>") == 1 and out.count("<artifact") == 1
    assert json.loads(split_reply(out)[2]) == spec
    raw = finalize("flashcards", make(json.dumps(spec), kind="flashcards"))
    assert "<artifact" not in raw


def test_extract_json_needs_data():
    assert extract_json('{"a": 1}') == {"a": 1}
    with pytest.raises(ValueError):
        extract_json("nothing")


def test_editing_the_previous_artifact_resends_it():
    body = json.dumps(GOOD)
    messages = [{"role": "assistant", "text": f'Here.\n<artifact title="Quiz" type="quiz">{body}</artifact>'}]
    before = previous_artifact(messages)
    assert before[0] == "quiz" and before[1] == "Quiz"
    text = prompt_for("quiz", "", before)
    assert "CHANGING an artifact" in text and "How often?" in text
    assert decide("note", "add a question to it", True, None, "quiz") == ("artifact", "quiz")
    assert decide("ask", "what is a vector?", True, None, "quiz")[0] != "artifact"


def test_an_artifact_of_a_removed_kind_cannot_be_edited():
    messages = [{"role": "assistant", "text": 'Here.\n<artifact title="Old" type="checklist">{}</artifact>'}]
    assert previous_artifact(messages) is None


def test_making_one_kind_from_another_uses_it_as_the_source():
    prev = ("quiz", "Safety quiz", '{"questions": []}')
    assert decide("note", "Make flashcards from this artifact", True, None, "quiz") == ("artifact", "flashcards")
    assert source_artifact("Make flashcards from this artifact", "flashcards", prev) == prev
    assert decide("ask", "Change this artifact: add a question", True, None, "quiz") == ("artifact", "quiz")
    assert source_artifact("what is a vector?", "flashcards", prev) is None
    text = prompt_for("flashcards", "", prev)
    assert "MADE FROM an artifact" in text and "Safety quiz" in text
