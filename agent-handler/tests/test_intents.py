from utils.intents import constrain_intent


def test_document_only_never_leaves_the_document():
    assert constrain_intent("define", "document") == "ask"
    assert constrain_intent("search", "document") == "ask"
    assert constrain_intent("ask", "document") == "ask"
    assert constrain_intent("note", "document") == "note"
    assert constrain_intent("mindmap", "document") == "mindmap"


def test_auto_mode_keeps_every_route():
    for intent in ("ask", "define", "search", "highlight", "note", "mindmap", "comment"):
        assert constrain_intent(intent, "auto") == intent


from utils.intents import classify_intent


def test_plain_questions_are_ask():
    for q in ("What is the main argument of chapter 2?", "how does the model handle long inputs", "Why was the loss so high?",
              "Explain the second theorem", "summarise page 10", "Compare the two methods", "Is this result significant?"):
        assert classify_intent(q) == "ask", q


def test_explicit_verbs_pick_their_route():
    assert classify_intent("highlight the key findings") == "highlight"
    assert classify_intent("Can you please highlight every definition?") == "highlight"
    assert classify_intent("make a mind map of this chapter") == "mindmap"
    assert classify_intent("draw me a concept map") == "mindmap"
    assert classify_intent("make notes on section 3") == "note"
    assert classify_intent("write a study guide") == "note"
    assert classify_intent("add a sticky note on this page") == "comment"
    assert classify_intent("search the web for the author's other papers") == "search"


def test_define_only_for_a_single_term():
    assert classify_intent("define entropy") == "define"
    assert classify_intent("what does RAG mean?") == "define"
    assert classify_intent("what is the meaning of ergodic") == "define"
    assert classify_intent("define the term entropy in this paper") is None
    assert classify_intent("what does the author mean by this section?") != "define"


def test_a_word_inside_a_question_does_not_trigger_a_route():
    assert classify_intent("how do I highlight text in this paper's method?") == "ask"
    assert classify_intent("what notes did the author make about the mind map?") == "ask"


def test_outside_world_questions_are_left_to_the_model():
    assert classify_intent("what is the latest price of bitcoin") is None
    assert classify_intent("who won the match today?") is None


def test_unclear_messages_fall_back_to_the_model():
    assert classify_intent("") is None
    assert classify_intent(None) is None
    assert classify_intent("thanks") is None
    assert classify_intent("the second one") is None


def test_artifact_requests_are_left_to_the_artifact_step():
    assert classify_intent("make flashcards from chapter 1", artifacts=True) == "ask"
    assert classify_intent("create a quiz on this", artifacts=True) == "ask"
    assert classify_intent("make me a gizmo of the results", artifacts=True) is None
    # a question about quizzes is still a question
    assert classify_intent("what is a quiz?", artifacts=True) == "ask"
