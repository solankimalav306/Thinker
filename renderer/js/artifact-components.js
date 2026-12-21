// Draws and runs the interactive artifacts (checklist, steps, quiz, flashcards, table, chart, diagram, timeline, document).
// It runs INSIDE the sandboxed artifact frame and is Thinker's own code: the model supplies data (see artifact-spec.js), never
// code. Everything is built from elements and text nodes; nothing here ever assigns model text to innerHTML.
(function () {
  "use strict";

  var SVGNS = "http://www.w3.org/2000/svg";

  function h(tag, cls, text) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined && text !== null) el.textContent = text;
    return el;
  }
  function svg(tag, attrs, text) {
    var el = document.createElementNS(SVGNS, tag);
    Object.keys(attrs || {}).forEach(function (k) { el.setAttribute(k, attrs[k]); });
    if (text !== undefined) el.textContent = text;
    return el;
  }
  function btn(label, cls, onClick) {
    var b = h("button", cls, label);
    b.type = "button";
    if (onClick) b.addEventListener("click", onClick);
    return b;
  }

  // ---- rich text: **bold**, *italic*, `code`, lists, and maths between dollar signs ----------------------------------
  var INLINE = /(\$\$[^$]+\$\$|\$[^$\n]+\$|\*\*[^*\n]+\*\*|\*[^*\n]+\*|`[^`\n]+`)/;

  function math(tex, display) {
    var el = h(display ? "div" : "span", display ? "tk-math tk-math-block" : "tk-math");
    if (window.katex && typeof window.katex.render === "function") {
      try {
        window.katex.render(tex, el, { throwOnError: false, displayMode: display, trust: false, strict: "ignore", maxExpand: 200, maxSize: 30 });
        return el;
      } catch (e) { /* fall through to the plain text */ }
    }
    el.textContent = tex;
    return el;
  }

  function inline(parent, text) {
    String(text).split(INLINE).forEach(function (part) {
      if (!part) return;
      if (part.slice(0, 2) === "$$" && part.length > 4) parent.appendChild(math(part.slice(2, -2), true));
      else if (part.charAt(0) === "$" && part.length > 2) parent.appendChild(math(part.slice(1, -1), false));
      else if (part.slice(0, 2) === "**" && part.length > 4) parent.appendChild(h("strong", "", part.slice(2, -2)));
      else if (part.charAt(0) === "*" && part.length > 2) parent.appendChild(h("em", "", part.slice(1, -1)));
      else if (part.charAt(0) === "`" && part.length > 2) parent.appendChild(h("code", "", part.slice(1, -1)));
      else parent.appendChild(document.createTextNode(part));
    });
  }

  // a block of text: paragraphs, bullet and numbered lists
  function rich(parent, text) {
    var blocks = String(text).split(/\n{2,}/);
    blocks.forEach(function (block) {
      var lines = block.split("\n").filter(function (l) { return l.trim(); });
      if (!lines.length) return;
      var bullets = lines.every(function (l) { return /^\s*[-*•]\s+/.test(l); });
      var numbers = lines.every(function (l) { return /^\s*\d+[.)]\s+/.test(l); });
      if (bullets || numbers) {
        var list = h(numbers ? "ol" : "ul", "tk-list");
        lines.forEach(function (l) { var li = h("li"); inline(li, l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "")); list.appendChild(li); });
        parent.appendChild(list);
      } else {
        var p = h("p", "tk-p");
        lines.forEach(function (l, i) { if (i) p.appendChild(document.createElement("br")); inline(p, l); });
        parent.appendChild(p);
      }
    });
  }

  // a reference to a page of the source; one the answer was not given is shown dashed and does nothing
  function citeChip(ctx, c) {
    if (!c) return null;
    var at = c.lastIndexOf("|");
    var page = parseInt(c.slice(at + 1), 10);
    var a = h("a", "tk-cite", "Page " + (isNaN(page) ? "?" : page));
    a.setAttribute("role", "link");
    a.title = c.slice(0, at) + ", page " + page;
    if (ctx.cites && ctx.cites[c] === false) {
      a.setAttribute("data-cite-unverified", "1");
      a.title = "This reference could not be checked against the sources";
    } else {
      a.setAttribute("data-cite", c);
    }
    return a;
  }

  function progress(done, total, label) {
    var wrap = h("div", "tk-progress");
    var bar = h("div", "tk-progress-bar");
    var fill = h("span");
    fill.style.width = (total ? Math.round(done / total * 100) : 0) + "%";
    bar.appendChild(fill);
    wrap.appendChild(bar);
    wrap.appendChild(h("span", "tk-progress-text", label || (done + " of " + total + " done")));
    return wrap;
  }

  // ---- checklist -----------------------------------------------------------------------------------------------
  function quiz(root, spec, ctx) {
    var qs = spec.questions;
    var st = ctx.state;
    st.answers = Array.isArray(st.answers) ? st.answers.slice(0, qs.length) : [];
    st.index = Math.min(Number(st.index) || 0, qs.length);
    var box = h("div", "tk-quiz");
    root.appendChild(box);

    function score() { return qs.reduce(function (n, q, i) { return n + (st.answers[i] === q.answer ? 1 : 0); }, 0); }

    function draw() {
      box.textContent = "";
      if (st.index >= qs.length) return finish();
      var q = qs[st.index];
      var answered = typeof st.answers[st.index] === "number";
      box.appendChild(progress(st.index, qs.length, "Question " + (st.index + 1) + " of " + qs.length));
      var qt = h("div", "tk-question");
      inline(qt, q.q);
      box.appendChild(qt);
      var opts = h("div", "tk-options");
      q.options.forEach(function (o, i) {
        var b = btn("", "tk-option", function () {
          if (answered) return;
          st.answers[st.index] = i;
          ctx.save();
          draw();
        });
        b.appendChild(h("span", "tk-option-letter", String.fromCharCode(65 + i)));
        var t = h("span", "tk-option-text");
        inline(t, o);
        b.appendChild(t);
        if (answered) {
          b.disabled = true;
          if (i === q.answer) b.classList.add("tk-right");
          else if (i === st.answers[st.index]) b.classList.add("tk-wrong");
        }
        opts.appendChild(b);
      });
      box.appendChild(opts);
      if (answered) {
        var ok = st.answers[st.index] === q.answer;
        var fb = h("div", "tk-feedback " + (ok ? "tk-good" : "tk-bad"));
        fb.appendChild(h("strong", "", ok ? "Correct. " : "Not quite. "));
        if (q.why) { var w = h("span"); inline(w, q.why); fb.appendChild(w); }
        else if (!ok) { var r = h("span"); inline(r, "The answer is " + q.options[q.answer] + "."); fb.appendChild(r); }
        var chip = citeChip(ctx, q.cite);
        if (chip) fb.appendChild(chip);
        box.appendChild(fb);
        box.appendChild(btn(st.index + 1 < qs.length ? "Next question" : "See my score", "tk-primary", function () { st.index += 1; ctx.save(); draw(); }));
      }
    }

    function finish() {
      var s = score();
      var pct = Math.round(s / qs.length * 100);
      box.appendChild(h("div", "tk-score", s + " / " + qs.length));
      box.appendChild(h("div", "tk-score-text", pct >= 80 ? "Excellent." : pct >= 50 ? "Good effort. Review the ones you missed." : "Keep going: try again after a look at the sections cited."));
      var missed = qs.map(function (q, i) { return { q: q, i: i }; }).filter(function (x) { return st.answers[x.i] !== x.q.answer; });
      if (missed.length) {
        box.appendChild(h("h3", "tk-group-title", "To review"));
        missed.forEach(function (x) {
          var item = h("div", "tk-review");
          var qq = h("div", "tk-review-q"); inline(qq, x.q.q); item.appendChild(qq);
          var aa = h("div", "tk-review-a"); inline(aa, "Answer: " + x.q.options[x.q.answer]); item.appendChild(aa);
          var chip = citeChip(ctx, x.q.cite); if (chip) item.appendChild(chip);
          box.appendChild(item);
        });
      }
      box.appendChild(btn("Try again", "tk-primary", function () { st.answers = []; st.index = 0; ctx.save(); draw(); }));
    }
    draw();
  }

  // ---- flashcards --------------------------------------------------------------------------------------------
  function flashcards(root, spec, ctx) {
    var st = ctx.state;
    st.known = st.known || {};
    st.index = Math.min(Number(st.index) || 0, spec.cards.length - 1);
    var box = h("div", "tk-cards");
    root.appendChild(box);
    var flipped = false;

    function known() { return Object.keys(st.known).filter(function (k) { return st.known[k]; }).length; }
    function go(delta) { st.index = (st.index + delta + spec.cards.length) % spec.cards.length; flipped = false; ctx.save(); draw(); }

    function draw() {
      box.textContent = "";
      box.appendChild(progress(known(), spec.cards.length, "Known " + known() + " of " + spec.cards.length));
      var card = spec.cards[st.index];
      var face = btn("", "tk-card-face" + (flipped ? " tk-flipped" : ""), function () { flipped = !flipped; draw(); });
      face.setAttribute("aria-label", flipped ? "Answer. Press to see the question" : "Question. Press to see the answer");
      face.appendChild(h("span", "tk-card-side", flipped ? "Answer" : "Question " + (st.index + 1) + " of " + spec.cards.length));
      var t = h("span", "tk-card-text");
      rich(t, flipped ? card.back : card.front);
      face.appendChild(t);
      box.appendChild(face);
      if (flipped) { var chip = citeChip(ctx, card.cite); if (chip) box.appendChild(chip); }
      var row = h("div", "tk-card-controls");
      row.appendChild(btn("Previous", "tk-ghost", function () { go(-1); }));
      if (flipped) {
        row.appendChild(btn("Again", "tk-ghost", function () { delete st.known[st.index]; go(1); }));
        row.appendChild(btn("Got it", "tk-primary", function () { st.known[st.index] = true; go(1); }));
      } else {
        row.appendChild(btn("Show answer", "tk-primary", function () { flipped = true; draw(); }));
      }
      row.appendChild(btn("Next", "tk-ghost", function () { go(1); }));
      box.appendChild(row);
    }
    draw();
  }

  // ---- table ---------------------------------------------------------------------------------------------------
  function table(root, spec, ctx) {
    var st = ctx.state;
    var rows = spec.rows.slice();
    if (spec.caption) { var cap = h("div", "tk-intro"); inline(cap, spec.caption); root.appendChild(cap); }
    var tools = h("div", "tk-table-tools");
    var filter = h("input", "tk-filter");
    filter.type = "search";
    filter.placeholder = "Filter rows";
    filter.setAttribute("aria-label", "Filter rows");
    filter.value = st.filter || "";
    tools.appendChild(filter);
    var count = h("span", "tk-muted");
    tools.appendChild(count);
    root.appendChild(tools);
    var wrap = h("div", "tk-table-wrap");
    root.appendChild(wrap);

    var numeric = spec.columns.map(function (_c, i) { return rows.every(function (r) { return r[i] === "" || /^-?[\d.,]+%?$/.test(r[i].trim()); }); });
    function value(r, i) { return numeric[i] ? parseFloat(String(r[i]).replace(/,/g, "")) || 0 : String(r[i]).toLowerCase(); }

    function draw() {
      var q = (st.filter || "").toLowerCase();
      var shown = rows.filter(function (r) { return !q || r.some(function (c) { return c.toLowerCase().indexOf(q) >= 0; }); });
      if (typeof st.sort === "number") {
        shown.sort(function (a, b) { var x = value(a, st.sort), y = value(b, st.sort); return (x < y ? -1 : x > y ? 1 : 0) * (st.desc ? -1 : 1); });
      }
      count.textContent = shown.length + " of " + rows.length + " rows";
      wrap.textContent = "";
      var t = h("table", "tk-live-table");
      var thead = h("thead");
      var hr = h("tr");
      spec.columns.forEach(function (c, i) {
        var th = h("th");
        var b = btn(c + (st.sort === i ? (st.desc ? " ▾" : " ▴") : ""), "tk-th", function () {
          if (st.sort === i) st.desc = !st.desc; else { st.sort = i; st.desc = false; }
          ctx.save();
          draw();
        });
        b.title = "Sort by " + c;
        th.appendChild(b);
        hr.appendChild(th);
      });
      thead.appendChild(hr);
      t.appendChild(thead);
      var tb = h("tbody");
      shown.forEach(function (r) {
        var tr = h("tr");
        r.forEach(function (cell, i) { var td = h("td", numeric[i] ? "tk-num" : ""); inline(td, cell); tr.appendChild(td); });
        tb.appendChild(tr);
      });
      t.appendChild(tb);
      wrap.appendChild(t);
      if (!shown.length) wrap.appendChild(h("p", "tk-muted", "No rows match."));
    }
    filter.addEventListener("input", function () { st.filter = filter.value; draw(); });
    draw();
  }

  // ---- chart ---------------------------------------------------------------------------------------------------
  function timeline(root, spec, ctx) {
    var list = h("ol", "tk-timeline-live");
    spec.events.forEach(function (e) {
      var li = h("li", "tk-moment");
      if (e.when) li.appendChild(h("div", "tk-when", e.when));
      var t = h("div", "tk-moment-title"); inline(t, e.title);
      var chip = citeChip(ctx, e.cite);
      if (chip) t.appendChild(chip);
      li.appendChild(t);
      if (e.detail) { var d = h("div", "tk-moment-detail"); rich(d, e.detail); li.appendChild(d); }
      list.appendChild(li);
    });
    root.appendChild(list);
  }

  // ---- document ------------------------------------------------------------------------------------------------
  var RENDERERS = { quiz: quiz, flashcards: flashcards, table: table, timeline: timeline };

  // Draws `spec` of kind `kind` into `root`. ctx: { state, save(), cites }
  function render(root, kind, spec, ctx) {
    root.textContent = "";
    if (!RENDERERS[kind]) { root.appendChild(h("p", "tk-muted", "This kind of artifact is not supported.")); return false; }
    ctx.state = ctx.state && typeof ctx.state === "object" ? ctx.state : {};
    var box = h("div", "tk-live tk-live-" + kind);
    root.appendChild(box);
    RENDERERS[kind](box, spec, ctx);
    return true;
  }

  // Maths in a page the model wrote as HTML: $...$ and $$...$$ in ordinary text, never inside code.
  function mathify(root) {
    if (!window.katex) return;
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        if (!/\$/.test(n.nodeValue)) return NodeFilter.FILTER_REJECT;
        for (var p = n.parentNode; p && p !== root; p = p.parentNode) if (/^(CODE|PRE|SCRIPT|STYLE)$/.test(p.nodeName)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    var nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(function (n) {
      var frag = document.createDocumentFragment();
      inline(frag, n.nodeValue);
      // inline() also turns *x* into emphasis, which a page's text should not lose its asterisks to: keep only the maths
      if (frag.querySelector && !frag.querySelector(".tk-math")) return;
      n.parentNode.replaceChild(frag, n);
    });
  }

  window.TKComponents = { render: render, mathify: mathify, rich: rich, kinds: Object.keys(RENDERERS) };
})();
