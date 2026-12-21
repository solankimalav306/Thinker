const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../renderer/js/tex-markdown.js');
const body = async (md, options) => (await load()).markdownToLatex(md, options).body;

test('headings become sections, numbered or not, and Setext headings work too', async () => {
  assert.equal(await body('# One\n\n## Two\n\n### Three\n\n#### Four'), '\\section{One}\n\n\\subsection{Two}\n\n\\subsubsection{Three}\n\n\\paragraph{Four}');
  assert.equal(await body('# One', { numbered: false }), '\\section*{One}');
  assert.equal(await body('Title\n=====\n\nSub\n---\n'), '\\section{Title}\n\n\\subsection{Sub}');
  assert.equal(await body('## Closed ##'), '\\subsection{Closed}');
});

test('bold, italic, bold-italic, strike and code', async () => {
  const { markdownToLatex } = await load();
  assert.equal(await body('**b** and *i* and ***both*** and _u_ and __v__'), '\\textbf{b} and \\emph{i} and \\emph{\\textbf{both}}'.replace('\\emph{\\textbf{both}}', '\\textbf{\\emph{both}}') + ' and \\emph{u} and \\textbf{v}');
  assert.equal(await body('use `a_b #1` here'), 'use \\texttt{a\\_b \\#1} here');
  const struck = markdownToLatex('~~gone~~');
  assert.equal(struck.body, '\\sout{gone}');
  assert.deepEqual(struck.needs, ['ulem']);
});

test('special characters in text are escaped, but maths and code are left alone', async () => {
  assert.equal(await body('50% of R&D costs #1 snake_case ~tilde~ ^up {x}'), '50\\% of R\\&D costs \\#1 snake\\_case \\textasciitilde{}tilde\\textasciitilde{} \\^{}up \\{x\\}');
  assert.equal(await body('Energy $E = mc^2$ and $a_{i} \\\\ b$ done'), 'Energy $E = mc^2$ and $a_{i} \\\\ b$ done');
  assert.equal(await body('It costs $5 and $6 today'), 'It costs \\$5 and \\$6 today');
  assert.equal(await body('A \\$ sign, a \\* star and a \\_ bar'), 'A \\$ sign, a \\* star and a \\_ bar'.replace('\\*', '*'));
  assert.equal(await body('Also \\(x^2\\) works'), 'Also \\(x^2\\) works');
});

test('display maths, inline and as a block', async () => {
  assert.equal(await body('$$\\int_0^1 x\\,dx = \\tfrac12$$'), '\\[\n\\int_0^1 x\\,dx = \\tfrac12\n\\]');
  assert.equal(await body('Before\n\n$$\na = b\n$$\n\nAfter'), 'Before\n\n\\[\na = b\n\\]\n\nAfter');
});

test('links, bare addresses and images', async () => {
  const { markdownToLatex } = await load();
  const link = markdownToLatex('See [the **docs**](https://a.example/x?q=1#top) and <https://b.example> or https://c.example/page.');
  assert.equal(link.body, 'See \\href{https://a.example/x?q=1\\#top}{the \\textbf{docs}} and \\url{https://b.example} or \\url{https://c.example/page}.');
  assert.deepEqual(link.needs, ['hyperref']);
  const figure = markdownToLatex('![A cat](img/cat.png)');
  assert.equal(figure.body, '\\begin{figure}[htbp]\n\\centering\n\\includegraphics[width=0.85\\linewidth]{img/cat.png}\n\\caption{A cat}\n\\end{figure}');
  assert.deepEqual(figure.needs, ['graphicx']);
  assert.match(markdownToLatex('inline ![x](a.png) image').body, /inline \\includegraphics\[width=0\.9\\linewidth\]\{a\.png\} image/);
  assert.match(markdownToLatex('![web](https://x.example/p.png)').body, /\\href\{https:\/\/x\.example\/p\.png\}\{\[image: web\]\}/);
});

test('lists: bullets, numbers, nesting, task lists and starting numbers', async () => {
  assert.equal(await body('- one\n- two\n  - inner\n- three'), '\\begin{itemize}\n\\item one\n\\item two\n\\begin{itemize}\n\\item inner\n\\end{itemize}\n\\item three\n\\end{itemize}');
  assert.equal(await body('1. a\n2. b'), '\\begin{enumerate}\n\\item a\n\\item b\n\\end{enumerate}');
  assert.match(await body('3. c\n4. d'), /\\setcounter\{enumi\}\{2\}/);
  assert.match(await body('- [ ] todo\n- [x] done'), /\\item\[\$\\square\$\] todo\n\\item\[\$\\boxtimes\$\] done/);
  assert.equal(await body('Intro text\n- a\n- b'), 'Intro text\n\n\\begin{itemize}\n\\item a\n\\item b\n\\end{itemize}');
  assert.equal(await body('- a\n\n- b'), '\\begin{itemize}\n\\item a\n\\item b\n\\end{itemize}');
  assert.match(await body('1. step\n   ```\n   code_here\n   ```\n2. next'), /\\item step\n\n?\\begin\{verbatim\}\ncode_here\n\\end\{verbatim\}\n\\item next/);
});

test('code blocks are verbatim, fenced or indented', async () => {
  assert.equal(await body('```python\nx = 1  # c\nprint("a_b")\n```'), '\\begin{verbatim}\nx = 1  # c\nprint("a_b")\n\\end{verbatim}');
  assert.equal(await body('~~~\nraw\n~~~'), '\\begin{verbatim}\nraw\n\\end{verbatim}');
  assert.equal(await body('    indented_code\n    more'), '\\begin{verbatim}\nindented_code\nmore\n\\end{verbatim}');
  assert.ok(!(await body('```\n\\end{verbatim} trap\n```')).slice(0, -'\\end{verbatim}'.length).includes('\\end{verbatim}'));
});

test('block quotes and rules', async () => {
  assert.equal(await body('> quoted *text*\n> second line\n\nafter'), '\\begin{quote}\nquoted \\emph{text}\nsecond line\n\\end{quote}\n\nafter');
  assert.equal(await body('above\n\n---\n\nbelow'), 'above\n\n\\medskip\\hrule\\medskip\n\nbelow');
  assert.equal(await body('***'), '\\medskip\\hrule\\medskip');
});

test('tables keep their alignment and escape their cells', async () => {
  const { markdownToLatex } = await load();
  const result = markdownToLatex('| Name | Qty | Note |\n|:-----|----:|:----:|\n| a_b | 5 | 50% |\n| c | 6 |');
  assert.equal(result.body, [
    '\\begin{center}', '\\begin{tabular}{lrc}', '\\toprule',
    '\\textbf{Name} & \\textbf{Qty} & \\textbf{Note} \\\\', '\\midrule',
    'a\\_b & 5 & 50\\% \\\\', 'c & 6 &  \\\\', '\\bottomrule', '\\end{tabular}', '\\end{center}'
  ].join('\n'));
  assert.deepEqual(result.needs, ['booktabs']);
});

test('paragraphs and line breaks', async () => {
  assert.equal(await body('first line  \nsecond line\n\nnew paragraph'), 'first line\\\\\nsecond line\n\nnew paragraph');
  assert.equal(await body('a <br> b'), 'a \\\\ b');
  assert.equal(await body('keep <!-- hidden --> this'), 'keep  this');
});

test('front matter makes a title block, and a standalone document is complete', async () => {
  const { markdownToLatex } = await load();
  const result = markdownToLatex('---\ntitle: My Paper\nauthor: A. Writer\ndate: 2026\n---\n\n# Intro\n\nHello $x$ and a [link](https://x.example).\n', { standalone: true });
  assert.equal(result.title, 'My Paper');
  const doc = result.latex;
  for (const piece of ['\\documentclass[11pt]{article}', '\\usepackage{amsmath}', '\\usepackage{amssymb}', '\\usepackage[hidelinks]{hyperref}', '\\title{My Paper}', '\\author{A. Writer}', '\\date{2026}', '\\begin{document}', '\\maketitle', '\\section{Intro}', '\\end{document}']) {
    assert.ok(doc.includes(piece), piece);
  }
  assert.ok(!doc.includes('---'));
  // a document that merely starts with a rule and a heading is not front matter
  assert.match(markdownToLatex('---\n# Heading\n---\n').body, /\\section\{Heading\}/);
});

test('addPackages adds only what is missing, after \\documentclass', async () => {
  const { addPackages } = await load();
  const source = '\\documentclass{article}\n\\usepackage{amsmath,booktabs}\n\\begin{document}\nx\n\\end{document}\n';
  const result = addPackages(source, ['booktabs', 'graphicx', 'hyperref']);
  assert.deepEqual(result.added, ['graphicx', 'hyperref']);
  assert.ok(result.source.startsWith('\\documentclass{article}\n\\usepackage{graphicx}\n\\usepackage[hidelinks]{hyperref}\n\\usepackage{amsmath,booktabs}'));
  assert.deepEqual(addPackages(source, ['booktabs']).added, []);
  assert.deepEqual(addPackages('no class here', ['graphicx']).added, []);
});

test('a realistic README converts without leaving Markdown behind', async () => {
  const md = [
    '# Lab report: damped oscillator', '', 'We measured **three** runs (see [data](https://lab.example/data)).', '',
    '## Method', '', '1. Mount the spring.', '2. Record `x(t)` at 100 Hz.', '   - use the *laser* sensor', '', '| Run | Damping |', '|---|---|', '| 1 | 0.12 |', '', '$$x(t) = A e^{-\\gamma t}\\cos(\\omega t)$$', '',
    '> Note: results are preliminary.', '', '```', 'fit(x, t)', '```'
  ].join('\n');
  const out = await body(md);
  assert.ok(!/(\*\*|\n#|```|\|---)/.test(out), out);
  assert.match(out, /\\section\{Lab report: damped oscillator\}/);
  assert.match(out, /\\textbf\{three\}/);
  assert.match(out, /\\begin\{enumerate\}[\s\S]*\\begin\{itemize\}[\s\S]*\\end\{itemize\}[\s\S]*\\end\{enumerate\}/);
  assert.match(out, /\\begin\{tabular\}\{ll\}/);
  assert.match(out, /\\\[\nx\(t\) = A e\^\{-\\gamma t\}\\cos\(\\omega t\)\n\\\]/);
});

test('planInsertion puts the text at the cursor and the packages at the top, as edits that do not overlap', async () => {
  const { planInsertion } = await load();
  const source = '\\documentclass{article}\n\\begin{document}\nHello\n\\end{document}\n';
  const at = source.indexOf('Hello');
  const plan = planInsertion(source, { from: at, to: at }, 'TABLE\n', ['booktabs']);
  assert.deepEqual(plan.added, ['booktabs']);
  assert.equal(plan.edits.length, 2);
  assert.deepEqual(plan.edits[0], { from: 24, to: 24, insert: '\\usepackage{booktabs}\n' });
  assert.deepEqual(plan.edits[1], { from: at, to: at, insert: 'TABLE\n' });
  // a selection is replaced; no packages needed means one edit; packages can be turned off
  assert.equal(planInsertion(source, { from: at, to: at + 5 }, 'X', []).edits.length, 1);
  assert.equal(planInsertion(source, { from: at, to: at }, 'X', ['booktabs'], { addNeeded: false }).edits.length, 1);
  // a selection that straddles the packages' spot cannot take both edits
  const straddle = planInsertion(source, { from: 5, to: 40 }, 'X', ['booktabs']);
  assert.equal(straddle.edits.length, 1);
  assert.deepEqual(straddle.added, []);
});

test('placeInBody keeps inserted text out of the preamble and out of the space after \\end{document}', async () => {
  const { placeInBody, planInsertion } = await load();
  const source = '\\documentclass{article}\n\\begin{document}\nHello\n\\end{document}\n';
  const bodyStart = source.indexOf('Hello');
  const end = source.indexOf('\\end{document}');
  assert.deepEqual(placeInBody(source, { from: 0, to: 0 }), { from: bodyStart, to: bodyStart, moved: true }); // a fresh file's cursor
  assert.deepEqual(placeInBody(source, { from: 10, to: 10 }), { from: bodyStart, to: bodyStart, moved: true });
  assert.deepEqual(placeInBody(source, { from: bodyStart + 2, to: bodyStart + 2 }), { from: bodyStart + 2, to: bodyStart + 2 });
  assert.deepEqual(placeInBody(source, { from: source.length, to: source.length }), { from: end, to: end, moved: true });
  assert.deepEqual(placeInBody(source, { from: 3, to: 9 }), { from: 3, to: 9 }); // a real selection is the person's choice
  assert.deepEqual(placeInBody('just a chapter file', { from: 0, to: 0 }), { from: 0, to: 0 }); // no \\begin{document}: nothing to avoid
  // and the plan uses it, so Markdown from a fresh cursor lands in the body with its packages above
  const plan = planInsertion(source, { from: 0, to: 0 }, 'X\n', ['booktabs']);
  assert.equal(plan.edits[1].from, bodyStart);
  assert.ok(plan.edits[0].from < plan.edits[1].from);
});

test('a cursor in the preamble goes below the title and abstract, not above them', async () => {
  const { placeInBody } = await load();
  const source = '\\documentclass{article}\n\\begin{document}\n\\maketitle\n\n\\begin{abstract}\nShort.\n\\end{abstract}\n\n\\section{Intro}\nText\n\\end{document}\n';
  const intro = source.indexOf('\\section{Intro}');
  assert.deepEqual(placeInBody(source, { from: 0, to: 0 }), { from: intro, to: intro, moved: true });
  // a cursor the person put inside the body is not moved
  const text = source.indexOf('Text');
  assert.deepEqual(placeInBody(source, { from: text, to: text }), { from: text, to: text });
});
