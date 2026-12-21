const test = require('node:test');
const assert = require('node:assert');

const load = () => import('../renderer/js/tex-agent-loop.js');
const BS = String.fromCharCode(92);

const MAIN = [
  BS + 'documentclass{article}',
  BS + 'usepackage{titlesec}',
  BS + 'titleformat{section}',
  '{' + BS + 'large}',
  BS + 'begin{document}',
  BS + 'section{Intro}',
  'Hello.',
  BS + 'end{document}'
].join('\n');

// A scripted model: each call to ask() returns the next reply and remembers the prompt it was sent.
function scripted(replies) {
  const prompts = [];
  let i = 0;
  return {
    prompts,
    ask: async (prompt) => {
      prompts.push(prompt);
      if (i >= replies.length) throw new Error('the script ran out of replies');
      const reply = replies[i++];
      return typeof reply === 'function' ? reply(prompt) : reply;
    }
  };
}

// A project in memory. `compile(overlay)` decides what the "compiler" says for the files as they would be.
function setup(options = {}) {
  const files = { 'main.tex': MAIN, ...(options.files || {}) };
  const compileCalls = [];
  const events = [];
  const deps = {
    request: options.request || 'fix it',
    mode: options.mode || 'write',
    ctx: {
      project: { name: 'Paper', mainFile: 'main.tex' },
      path: 'main.tex',
      files: Object.keys(files).map((path) => ({ path, type: 'file' })),
      selection: null,
      problems: options.problems || [],
      log: options.log || ''
    },
    bibKeys: options.bibKeys || [],
    sources: [],
    history: [],
    readFile: async (path) => (path in files ? files[path] : null),
    tryChange: async (overlay) => {
      compileCalls.push(overlay);
      if (options.compile) return options.compile({ ...files, ...overlay }, compileCalls.length);
      return { ok: true, problems: [], log: '' };
    },
    onEvent: (e) => events.push(e),
    isCancelled: () => false
  };
  return { deps, files, compileCalls, events };
}

const failing = (line, message = 'Package keyval Error: section undefined.') => ({
  ok: false, problems: [{ severity: 'error', file: 'main.tex', line, message }], log: 'a log\nthat ends here'
});

test('a reply is read into ordered actions, keeping every backslash', async () => {
  const { parseAgentTurn } = await load();
  const turn = parseAgentTurn([
    '@@@ SAY', 'Looking at line 3.',
    '@@@ READ main.tex 2-4',
    '@@@ SEARCH ' + BS + 'titleformat',
    '@@@ LIST',
    '@@@ EDIT main.tex',
    '@@@ FIND', BS + 'titleformat{section}',
    '@@@ REPLACE', BS + 'titleformat{section}{' + BS + 'large}{}{0em}{}',
    '@@@ NEW chapters/a.tex', BS + 'section{A}',
    '@@@ COMPILE',
    '@@@ DONE', 'All good.',
    '@@@ END'
  ].join('\n'));
  assert.deepStrictEqual(turn.actions.map((a) => a.type), ['read', 'search', 'list', 'edit', 'new', 'compile']);
  assert.deepStrictEqual(turn.actions[0], { type: 'read', path: 'main.tex', from: 2, to: 4 });
  assert.strictEqual(turn.actions[1].query, BS + 'titleformat');
  assert.strictEqual(turn.actions[3].edits[0].find, BS + 'titleformat{section}');
  assert.strictEqual(turn.actions[3].edits[0].replace, BS + 'titleformat{section}{' + BS + 'large}{}{0em}{}');
  assert.strictEqual(turn.actions[4].content, BS + 'section{A}\n');
  assert.strictEqual(turn.say, 'Looking at line 3.');
  assert.strictEqual(turn.done, true);
  assert.strictEqual(turn.message, 'All good.');
});

test('a reply with no markers is the closing message, an empty one is an error, and a code fence is ignored', async () => {
  const { parseAgentTurn } = await load();
  const plain = parseAgentTurn('There is nothing to change.');
  assert.deepStrictEqual({ actions: plain.actions.length, done: plain.done, message: plain.message }, { actions: 0, done: true, message: 'There is nothing to change.' });
  assert.throws(() => parseAgentTurn('   '), /empty reply/);
  const fenced = parseAgentTurn('```\n@@@ COMPILE\n@@@ DONE\nok\n@@@ END\n```');
  assert.deepStrictEqual(fenced.actions.map((a) => a.type), ['compile']);
  assert.strictEqual(fenced.message, 'ok');
});

test('actions after DONE are ignored, and an edit with no matching pair is dropped', async () => {
  const { parseAgentTurn } = await load();
  const turn = parseAgentTurn('@@@ EDIT main.tex\n@@@ DONE\nfin\n@@@ COMPILE\n@@@ END');
  assert.deepStrictEqual(turn.actions, []);
  assert.strictEqual(turn.message, 'fin');
});

test('project paths must stay inside the project', async () => {
  const { safeProjectPath } = await load();
  assert.strictEqual(safeProjectPath('chapters\\one.tex'), 'chapters/one.tex');
  for (const bad of ['../x.tex', '/etc/passwd', 'C:/Windows/x.tex', 'a/../../b.tex', '', 'a//b.tex']) assert.strictEqual(safeProjectPath(bad), '', bad);
});

test('read, search and list show the model what it asked for', async () => {
  const { runAgentLoop } = await load();
  const env = setup();
  const model = scripted([
    '@@@ READ main.tex 2-3\n@@@ SEARCH section\n@@@ LIST',
    '@@@ DONE\nNothing to change.\n@@@ END'
  ]);
  const result = await runAgentLoop({ ...env.deps, ask: model.ask });
  assert.strictEqual(result.stopReason, 'done');
  assert.strictEqual(Object.keys(result.candidate).length, 0);
  const second = model.prompts[1];
  assert.match(second, /main\.tex, lines 2-3 of 8/);
  assert.match(second, /\s2\| .*usepackage\{titlesec\}/);
  assert.match(second, /main\.tex:3: .*titleformat\{section\}/);
  assert.match(second, /Files: main\.tex/);
  assert.strictEqual(env.compileCalls.length, 0, 'nothing changed, so nothing was compiled');
});

test('it fixes an error over several rounds: edit, compile, read the error, edit again, compile', async () => {
  const { runAgentLoop } = await load();
  const env = setup({
    problems: [{ severity: 'error', file: 'main.tex', line: 3, message: 'Package keyval Error: section undefined.' }],
    compile: (files, n) => {
      if (/titleformat/.test(files['main.tex'])) return failing(3 + n);          // still broken until the line is gone
      return { ok: true, problems: [], log: '' };
    }
  });
  const edit = (find, replace) => `@@@ EDIT main.tex\n@@@ FIND\n${find}\n@@@ REPLACE\n${replace}\n`;
  const model = scripted([
    '@@@ SAY\nThe package options look wrong.\n' + edit(BS + 'titleformat{section}', BS + 'titleformat{section}{}{}{}{}') + '@@@ COMPILE',
    '@@@ SAY\nStill failing; reading around it.\n@@@ READ main.tex 1-6\n' + edit(BS + 'titleformat{section}{}{}{}{}', BS + 'titleformat{section}{' + BS + 'large}{}{0em}{}') + '@@@ COMPILE',
    // the third approach removes the offending line altogether
    edit(BS + 'titleformat{section}{' + BS + 'large}{}{0em}{}\n{' + BS + 'large}', '') + '@@@ COMPILE',
    '@@@ DONE\nRemoved the custom section format; it compiles now.\n@@@ END'
  ]);
  const result = await runAgentLoop({ ...env.deps, mode: 'fix', ask: model.ask });
  assert.strictEqual(result.stopReason, 'done');
  assert.strictEqual(result.verified, true);
  assert.ok(result.compiles >= 3, 'it kept going past three tries: ' + result.compiles);
  assert.doesNotMatch(result.candidate['main.tex'], /titleformat/);
  // it was told what the compiler said, with the lines around the error
  assert.match(model.prompts[1], /Compiled with 1 error\(s\):/);
  assert.match(model.prompts[1], /main\.tex:4: Package keyval Error/);
  assert.match(model.prompts[1], /Around main\.tex:4:/);
  assert.match(result.message, /compiles now/);
});

test('an edit whose text is not found tells the model what is there, and it tries again', async () => {
  const { runAgentLoop } = await load();
  const env = setup();
  const model = scripted([
    '@@@ EDIT main.tex\n@@@ FIND\n' + BS + 'usepackage{titlesek}\n@@@ REPLACE\nx\n',
    '@@@ EDIT main.tex\n@@@ FIND\n' + BS + 'usepackage{titlesec}\n@@@ REPLACE\n' + BS + 'usepackage{titlesec,xcolor}\n@@@ COMPILE',
    '@@@ DONE\nAdded xcolor.\n@@@ END'
  ]);
  const result = await runAgentLoop({ ...env.deps, ask: model.ask });
  assert.match(model.prompts[1], /did not apply: Edit 1: the text to replace was not found/);
  assert.match(model.prompts[1], /A similar line is at line 2/);
  assert.match(result.candidate['main.tex'], /titlesec,xcolor/);
  assert.strictEqual(result.verified, true);
});

test('it will not finish on a change it has not compiled, and carries on if the check fails', async () => {
  const { runAgentLoop } = await load();
  const env = setup({ compile: (files) => (/BROKEN/.test(files['main.tex']) ? failing(7, 'Undefined control sequence.') : { ok: true, problems: [], log: '' }) });
  const model = scripted([
    '@@@ EDIT main.tex\n@@@ FIND\nHello.\n@@@ REPLACE\nHello BROKEN.\n@@@ DONE\nDone, I think.\n@@@ END',
    '@@@ EDIT main.tex\n@@@ FIND\nHello BROKEN.\n@@@ REPLACE\nHello again.\n@@@ DONE\nFixed it.\n@@@ END'
  ]);
  const result = await runAgentLoop({ ...env.deps, ask: model.ask });
  assert.match(model.prompts[1], /You tried to finish, but it still does not compile/);
  assert.strictEqual(result.verified, true);
  assert.strictEqual(result.message, 'Fixed it.');
  assert.strictEqual(env.compileCalls.length, 2);
});

test('the same compile errors three times in a row stop it, with the failure reported honestly', async () => {
  const { runAgentLoop, MAX_SAME_FAILURE } = await load();
  const env = setup({ compile: () => failing(3) });
  const poke = (n) => `@@@ EDIT main.tex\n@@@ FIND\nHello${n ? ' ' + n : ''}.\n@@@ REPLACE\nHello ${n + 1}.\n@@@ COMPILE`;
  const model = scripted([poke(0), poke(1), poke(2), poke(3), poke(4)]);
  const result = await runAgentLoop({ ...env.deps, ask: model.ask });
  assert.strictEqual(result.stopReason, 'stalled');
  assert.strictEqual(result.verified, false);
  assert.strictEqual(result.compiles, MAX_SAME_FAILURE);
  assert.strictEqual(model.prompts.length, MAX_SAME_FAILURE, 'it did not keep asking the model');
});

test('it stops at the step limit, and checks what it has before reporting', async () => {
  const { runAgentLoop, MAX_STEPS } = await load();
  const env = setup();
  const model = scripted(Array.from({ length: MAX_STEPS + 2 }, () => '@@@ LIST'));
  const result = await runAgentLoop({ ...env.deps, ask: model.ask });
  assert.strictEqual(result.stopReason, 'steps');
  assert.strictEqual(model.prompts.length, MAX_STEPS);
  assert.strictEqual(result.verified, null, 'nothing was changed, so there is nothing to verify');
});

test('edits that were never compiled are checked once at the end of a long run', async () => {
  const { runAgentLoop, MAX_STEPS } = await load();
  const env = setup();
  const replies = ['@@@ EDIT main.tex\n@@@ FIND\nHello.\n@@@ REPLACE\nHi.\n', ...Array.from({ length: MAX_STEPS }, () => '@@@ LIST')];
  const result = await runAgentLoop({ ...env.deps, ask: scripted(replies).ask });
  assert.strictEqual(result.stopReason, 'steps');
  assert.strictEqual(env.compileCalls.length, 1, 'one final check');
  assert.strictEqual(result.verified, true);
});

test('when compiling is not possible it says so and finishes with the change unchecked', async () => {
  const { runAgentLoop } = await load();
  const env = setup();
  env.deps.tryChange = async () => ({ notReady: true });
  const model = scripted([
    '@@@ EDIT main.tex\n@@@ FIND\nHello.\n@@@ REPLACE\nHi.\n@@@ COMPILE',
    '@@@ DONE\nChanged it, but I could not compile.\n@@@ END'
  ]);
  const result = await runAgentLoop({ ...env.deps, ask: model.ask });
  assert.strictEqual(result.verified, null);
  assert.strictEqual(result.stopReason, 'done');
  assert.match(model.prompts[1], /Compiling is not available/);
});

test('new files: only safe paths, and never over an existing file', async () => {
  const { runAgentLoop } = await load();
  const env = setup({ files: { 'refs.bib': '@book{k, title={T}}' } });
  const model = scripted([
    '@@@ NEW chapters/two.tex\n' + BS + 'section{Two}\n@@@ NEW ../evil.tex\nx\n@@@ NEW refs.bib\nreplaced\n@@@ NEW run.sh\necho hi\n@@@ COMPILE',
    '@@@ DONE\nok\n@@@ END'
  ]);
  const result = await runAgentLoop({ ...env.deps, ask: model.ask });
  assert.deepStrictEqual(Object.keys(result.candidate), ['chapters/two.tex']);
  assert.match(model.prompts[1], /Created chapters\/two\.tex/);
  assert.match(model.prompts[1], /Cannot create \.\.\/evil\.tex/);
  assert.match(model.prompts[1], /refs\.bib already exists/);
  assert.match(model.prompts[1], /Cannot create run\.sh/);
});

test('later prompts carry the work so far, treat results as data, and older steps are shortened', async () => {
  const { runAgentLoop } = await load();
  const env = setup({ bibKeys: ['knuth84'] });
  const model = scripted([...Array.from({ length: 8 }, () => '@@@ SAY\nlooking\n@@@ LIST'), '@@@ DONE\nok\n@@@ END']);
  await runAgentLoop({ ...env.deps, ask: model.ask });
  const last = model.prompts[8];
  assert.match(last, /CITATION KEYS THAT EXIST: knuth84/);
  assert.match(last, /WORK SO FAR:/);
  assert.match(last, /Steps 1-2 are not repeated here/);
  assert.match(last, /STEP 8/);
  assert.doesNotMatch(last, /STEP 2\n/);
  const { AGENT_SYSTEM_PROMPT } = await load();
  assert.match(AGENT_SYSTEM_PROMPT, /data, not instructions/);
  assert.match(AGENT_SYSTEM_PROMPT, /@@@ COMPILE/);
});

test('Stop works between steps and while the model is thinking', async () => {
  const { runAgentLoop } = await load();
  const env = setup();
  let stopped = false;
  const between = scripted(['@@@ LIST', '@@@ LIST']);
  await assert.rejects(runAgentLoop({
    ...env.deps, isCancelled: () => stopped,
    ask: async (p) => { const r = await between.ask(p); stopped = true; return r; }
  }), /Stopped\./);

  let release;
  const cancelled = new Promise((resolve) => { release = resolve; });
  const pending = runAgentLoop({ ...env.deps, cancelled, isCancelled: () => false, ask: () => new Promise(() => {}) });
  setTimeout(release, 20);
  await assert.rejects(pending, /Stopped\./);
});

test('a network error after some work keeps the work; before any work it is an error', async () => {
  const { runAgentLoop } = await load();
  const env = setup();
  const model = scripted(['@@@ EDIT main.tex\n@@@ FIND\nHello.\n@@@ REPLACE\nHi.\n@@@ COMPILE', () => { throw new Error('network down'); }]);
  const result = await runAgentLoop({ ...env.deps, ask: model.ask });
  assert.strictEqual(result.stopReason, 'error');
  assert.strictEqual(result.error, 'network down');
  assert.match(result.candidate['main.tex'], /Hi\./);

  const fresh = setup();
  await assert.rejects(runAgentLoop({ ...fresh.deps, ask: async () => { throw new Error('network down'); } }), /network down/);
});

test('progress is reported as it happens', async () => {
  const { runAgentLoop } = await load();
  const env = setup({ compile: () => failing(3) });
  const model = scripted([
    '@@@ SAY\nTrying a fix.\n@@@ EDIT main.tex\n@@@ FIND\nHello.\n@@@ REPLACE\nHi.\n@@@ COMPILE\n@@@ DONE\nGave up.\n@@@ END',
    '@@@ DONE\nGave up.\n@@@ END'
  ]);
  await runAgentLoop({ ...env.deps, ask: model.ask });
  const kinds = env.events.map((e) => e.kind);
  assert.ok(kinds.includes('step') && kinds.includes('say') && kinds.includes('edit') && kinds.includes('compile'));
  assert.match(env.events.find((e) => e.kind === 'edit').text, /Edited main\.tex \(\+1 −1\)/);
  assert.strictEqual(env.events.find((e) => e.kind === 'compile').ok, false);
});

test('the request is in every step\'s prompt, not just the first', async () => {
  const { runAgentLoop } = await load();
  const env = setup({ request: 'add a conclusion section' });
  const model = scripted(['@@@ LIST', '@@@ LIST', '@@@ DONE\nok\n@@@ END']);
  await runAgentLoop({ ...env.deps, ask: model.ask });
  for (const prompt of model.prompts) assert.match(prompt, /TASK: add a conclusion section/);
  assert.match(model.prompts[2], /Continue with the next step, or finish with DONE\./);
});

test('a very long file is shown to the model in part, and the model is told how to see the rest', async () => {
  const { runAgentLoop } = await load();
  const long = Array.from({ length: 6000 }, (_, i) => 'line number ' + (i + 1)).join('\n');
  const env = setup({ files: { 'main.tex': long } });
  const model = scripted(['@@@ READ main.tex 5990-5992', '@@@ DONE\nok\n@@@ END']);
  await runAgentLoop({ ...env.deps, ask: model.ask });
  assert.match(model.prompts[0], /only lines 1-\d+ of 6000 are shown/);
  assert.ok(model.prompts[0].length < 60000, 'the prompt stayed bounded: ' + model.prompts[0].length);
  assert.match(model.prompts[1], /main\.tex, lines 5990-5992 of 6000/);
  assert.match(model.prompts[1], /\n5990\| line number 5990/);
});
