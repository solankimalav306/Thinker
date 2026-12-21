const test = require('node:test');
const assert = require('node:assert');

const load = () => import('../renderer/js/artifact-html.js');

test('a plain reply has no artifact', async () => {
  const { splitArtifacts } = await load();
  assert.deepStrictEqual(splitArtifacts('Just an answer [Page 3].'), [{ type: 'text', text: 'Just an answer [Page 3].' }]);
  assert.deepStrictEqual(splitArtifacts(''), []);
  assert.deepStrictEqual(splitArtifacts(null), []);
});

const quiz = (q = 'a?') => JSON.stringify({ questions: [{ q, options: ['x', 'y'], answer: 0 }] });

test('text, one artifact, text', async () => {
  require('../renderer/js/artifact-spec.js');
  const { splitArtifacts } = await load();
  const parts = splitArtifacts(`Here is a quiz.\n<artifact title="Drill rules" type="quiz">${quiz()}</artifact>\nHope it helps.`);
  assert.deepStrictEqual(parts.map((p) => p.type), ['text', 'artifact', 'text']);
  assert.strictEqual(parts[1].title, 'Drill rules');
  assert.strictEqual(parts[1].kind, 'quiz');
  assert.strictEqual(parts[1].spec.questions[0].q, 'a?');
  assert.strictEqual(parts[1].complete, true);
});

test('several artifacts, single-quoted and missing titles, and markup in titles', async () => {
  require('../renderer/js/artifact-spec.js');
  const { splitArtifacts } = await load();
  const parts = splitArtifacts(`<artifact title='One' type="quiz">${quiz('1?')}</artifact><artifact type="quiz">${quiz('2?')}</artifact><artifact title="<b>Bold</b> &amp; plain" type="quiz">${quiz('3?')}</artifact>`);
  assert.deepStrictEqual(parts.map((p) => p.title), ['One', 'Artifact', 'Bold & plain']);
  assert.deepStrictEqual(parts.map((p) => p.spec.questions[0].q), ['1?', '2?', '3?']);
});

test('a reply that was cut off is marked incomplete, with a note instead of a broken card', async () => {
  require('../renderer/js/artifact-spec.js');
  const { splitArtifacts } = await load();
  const parts = splitArtifacts('Intro <artifact title="Cut" type="quiz">{"questions": [{"q":"a"');
  assert.strictEqual(parts[1].complete, false);
  assert.ok(parts[1].error && !parts[1].spec);
});

test('code fences around an artifact are dropped, and tags are matched in any case', async () => {
  require('../renderer/js/artifact-spec.js');
  const { splitArtifacts } = await load();
  const parts = splitArtifacts('```html\n<ARTIFACT title="X" type="flashcards">{"cards":[{"front":"a","back":"b"}]}</Artifact>\n```');
  assert.deepStrictEqual(parts.map((p) => p.type), ['artifact']);
  assert.strictEqual(parts[0].spec.cards.length, 1);
});

test('a title is trimmed and capped', async () => {
  const { cleanTitle } = await load();
  assert.strictEqual(cleanTitle('  a   b  '), 'a b');
  assert.strictEqual(cleanTitle('x'.repeat(300)).length, 80);
  assert.strictEqual(cleanTitle(''), 'Artifact');
  assert.strictEqual(cleanTitle('<img src=x onerror=alert(1)>Hi'), 'Hi');
});

test('the colour tokens map onto variables the app really defines', async () => {
  const { TOKEN_MAP } = await load();
  const fs = require('fs');
  const tokens = fs.readFileSync(require('path').join(__dirname, '..', 'renderer', 'css', 'tokens.css'), 'utf8');
  for (const variable of Object.values(TOKEN_MAP)) assert.ok(tokens.includes(variable + ':'), `${variable} is defined in tokens.css`);
});

test('only the four kinds are known; an older reply of a removed kind shows a note, not a page', async () => {
  require('../renderer/js/artifact-spec.js');
  const { splitArtifacts, artifactKind, ARTIFACT_KINDS } = await load();
  assert.deepStrictEqual(ARTIFACT_KINDS, ['quiz', 'flashcards', 'table', 'timeline']);
  assert.strictEqual(artifactKind('Quiz'), 'quiz');
  for (const gone of ['chart', 'slides', 'page', 'bogus', '']) assert.strictEqual(artifactKind(gone), '');
  const old = splitArtifacts('Here.\n<artifact title="Deck" type="slides"><section class="tk-slide"><h2>Hi</h2></section></artifact>').find((p) => p.type === 'artifact');
  assert.ok(old.error && !old.spec && old.html === '');
  const none = splitArtifacts('Here.\n<artifact title="Rules"><table><tr><td>a</td></tr></table></artifact>').find((p) => p.type === 'artifact');
  assert.ok(none.error && !none.spec);
  const broken = splitArtifacts('x\n<artifact title="Q" type="quiz">{"questions": [</artifact>').find((p) => p.type === 'artifact');
  assert.ok(broken.error && !broken.spec);
});
