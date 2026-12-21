// What an interactive artifact is made of. The model does not write a page for these: it describes the content as small data
// (a list of tasks, the questions of a quiz, the nodes of a diagram) and Thinker's own code draws and runs it. That is cheaper
// to produce, always looks the same, can be checked before it is shown, and needs no code from the model.
//
// This file is a plain script so that the sandboxed frame, the app and the tests can all use it.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TKSpec = factory();
})(globalThis, function () {
  "use strict";

    var TYPES = {
    quiz: { label: "Quiz", icon: "fa-circle-question", live: true, hint: "questions with answers and a score" },
    flashcards: { label: "Flashcards", icon: "fa-clone", live: true, hint: "cards to flip and review" },
    table: { label: "Table", icon: "fa-table", live: true, hint: "rows and columns, sortable" },
    timeline: { label: "Timeline", icon: "fa-timeline", live: true, hint: "events in order" }
  };

  var LIMITS = { title: 160, text: 1200, longText: 6000, cite: 200, items: 80, options: 6, columns: 12, rows: 200, series: 6, labels: 60, nodes: 60, edges: 120 };

  function str(v, max) {
    if (v === null || v === undefined) return "";
    if (typeof v === "object") return "";
    return String(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, max || LIMITS.text);
  }
  function cite(v) {
    var c = str(v, LIMITS.cite);
    return /\|\s*\d+\s*$/.test(c) ? c : "";
  }
  function arr(v, max) { return Array.isArray(v) ? v.slice(0, max) : []; }
  function num(v) { var n = Number(v); return isFinite(n) ? n : null; }
  function id(v, fallback) { var s = str(v, 40).replace(/[^\w.-]/g, ""); return s || fallback; }

  // Each cleaner takes whatever the model wrote and returns the clean version, or null when nothing usable is left.
  var CLEAN = {
    quiz: function (raw) {
      var questions = arr(raw.questions || raw.items, 40).map(function (q) {
        var text = str(q && (q.q || q.question || q.text), LIMITS.text);
        var options = arr(q && q.options, LIMITS.options).map(function (o) { return str(o, 400); }).filter(Boolean);
        if (!text) return null;
        if (options.length < 2 && q && typeof q.answer === "boolean") options = ["True", "False"];
        if (options.length < 2) return null;
        var answer = q.answer;
        if (typeof answer === "boolean") answer = answer ? 0 : 1;
        answer = Math.round(Number(answer));
        if (!(answer >= 0 && answer < options.length)) return null;
        return { q: text, options: options, answer: answer, why: str(q.why || q.explanation, LIMITS.text), cite: cite(q.cite) };
      }).filter(Boolean);
      return questions.length ? { questions: questions } : null;
    },
    flashcards: function (raw) {
      var cards = arr(raw.cards || raw.items, 100).map(function (c) {
        var front = str(c && (c.front || c.q || c.term), LIMITS.text);
        var back = str(c && (c.back || c.a || c.definition || c.answer), LIMITS.longText);
        return front && back ? { front: front, back: back, cite: cite(c.cite) } : null;
      }).filter(Boolean);
      return cards.length ? { cards: cards } : null;
    },
    table: function (raw) {
      var columns = arr(raw.columns || raw.headers, LIMITS.columns).map(function (c) { return str(c, 120); });
      if (!columns.length || columns.every(function (c) { return !c; })) return null;
      var rows = arr(raw.rows, LIMITS.rows).map(function (r) {
        var cells = Array.isArray(r) ? r : (r && typeof r === "object" ? columns.map(function (c) { return r[c]; }) : []);
        return columns.map(function (_c, i) { return str(cells[i], 600); });
      }).filter(function (r) { return r.some(Boolean); });
      return rows.length ? { caption: str(raw.caption, LIMITS.text), columns: columns, rows: rows } : null;
    },
    timeline: function (raw) {
      var events = arr(raw.events || raw.items, LIMITS.items).map(function (e) {
        var title = str(e && (e.title || e.what || e.text), LIMITS.title);
        return title ? { when: str(e.when || e.date, 80), title: title, detail: str(e.detail || e.description, LIMITS.text), cite: cite(e.cite) } : null;
      }).filter(Boolean);
      return events.length ? { events: events } : null;
    },
  };

  // Whether a kind is drawn from data (and so arrives as JSON) or written as a page.
  function isLive(type) { return Boolean(TYPES[type] && TYPES[type].live); }
  function isKnown(type) { return Boolean(TYPES[type]); }

  // text from the model -> { ok, spec } or { ok: false, error }. Accepts a fenced block or text around the JSON.
  function parse(type, text) {
    if (!isLive(type)) return { ok: false, error: "That kind of artifact is not available." };
    var body = String(text == null ? "" : text).trim();
    body = body.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
    var start = body.indexOf("{");
    var end = body.lastIndexOf("}");
    if (start < 0 || end <= start) return { ok: false, error: "No data found." };
    var raw;
    try { raw = JSON.parse(body.slice(start, end + 1)); } catch (e) { return { ok: false, error: "The data could not be read." }; }
    return validate(type, raw);
  }

  function validate(type, raw) {
    if (!isLive(type)) return { ok: false, error: "That kind of artifact is not available." };
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: "The data is not an object." };
    var spec = CLEAN[type](raw);
    return spec ? { ok: true, spec: spec } : { ok: false, error: "There was nothing usable in the data." };
  }

  // Every citation a spec carries, so the app can check them against the sources the answer was given.
  function citations(type, spec) {
    var found = [];
    function add(c) { if (c && found.indexOf(c) < 0) found.push(c); }
    if (!spec) return found;
    if (type === "quiz") spec.questions.forEach(function (q) { add(q.cite); });
    else if (type === "flashcards") spec.cards.forEach(function (c) { add(c.cite); });
    else if (type === "timeline") spec.events.forEach(function (e) { add(e.cite); });
    return found;
  }

  return { TYPES: TYPES, LIMITS: LIMITS, isLive: isLive, isKnown: isKnown, parse: parse, validate: validate, citations: citations };
});
