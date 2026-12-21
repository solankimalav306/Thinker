const test = require('node:test');
const assert = require('node:assert');
require('../renderer/js/artifact-spec.js');
const S = globalThis.TKSpec; // the file is a plain script: it puts itself on the global object

test('there are four kinds and every one says what it is for', () => {
  assert.deepStrictEqual(Object.keys(S.TYPES).sort(), ['flashcards', 'quiz', 'table', 'timeline']);
  for (const k of Object.keys(S.TYPES)) assert.ok(S.TYPES[k].label && S.TYPES[k].hint && S.TYPES[k].icon, k);
  assert.ok(S.isLive('quiz') && S.isLive('table'));
  for (const gone of ['checklist', 'steps', 'chart', 'diagram', 'document', 'slides', 'page', 'nonsense']) assert.ok(!S.isLive(gone) && !S.isKnown(gone), gone);
});

test('a citation that is not "Document|page" is dropped, not trusted', () => {
  const r = S.validate('quiz', { questions: [
    { q: 'a?', options: ['x', 'y'], answer: 0, cite: 'Guide|2' },
    { q: 'b?', options: ['x', 'y'], answer: 1, cite: 'page two' },
    { q: 'c?', options: ['x', 'y'], answer: 1, cite: '<script>|1' }
  ] });
  assert.deepStrictEqual(r.spec.questions.map((s) => s.cite), ['Guide|2', '', '<script>|1']);
  // the shape is kept; what a citation may open is decided later by the app, against the sources the answer was given
  assert.deepStrictEqual(S.citations('quiz', r.spec), ['Guide|2', '<script>|1']);
});

test('quiz questions need two options and an answer that points at one', () => {
  const r = S.validate('quiz', { questions: [
    { q: 'Capital of France?', options: ['Paris', 'Rome'], answer: 0, why: 'Paris.' },
    { q: 'True or false?', answer: true },
    { q: 'Bad answer index', options: ['a', 'b'], answer: 5 },
    { q: 'One option', options: ['a'], answer: 0 },
    { q: '', options: ['a', 'b'], answer: 0 }
  ] });
  assert.ok(r.ok);
  assert.strictEqual(r.spec.questions.length, 2);
  assert.deepStrictEqual(r.spec.questions[1].options, ['True', 'False']);
  assert.strictEqual(r.spec.questions[1].answer, 0);
});

test('flashcards and timeline keep what is usable', () => {
  assert.strictEqual(S.validate('flashcards', { cards: [{ front: 'Term', back: 'Meaning' }, { front: 'No back' }] }).spec.cards.length, 1);
  assert.strictEqual(S.validate('timeline', { events: [{ when: '1 Mar', title: 'Drills change' }, { when: 'x' }] }).spec.events.length, 1);
});

test('a table is squared off: every row has a cell for every column', () => {
  const r = S.validate('table', { columns: ['Rule', 'Value'], rows: [['Muster', '8 min'], ['Short'], { Rule: 'Drills', Value: '14 days' }, []] });
  assert.ok(r.ok);
  assert.deepStrictEqual(r.spec.rows, [['Muster', '8 min'], ['Short', ''], ['Drills', '14 days']]);
  assert.strictEqual(S.validate('table', { columns: [], rows: [['a']] }).ok, false);
});

test('text around or fenced from the JSON is tolerated; rubbish is refused with a reason', () => {
  const body = '{"cards":[{"front":"a","back":"b"}]}';
  assert.ok(S.parse('flashcards', '```json\n' + body + '\n```').ok);
  assert.ok(S.parse('flashcards', 'Here you go: ' + body + ' hope that helps').ok);
  for (const bad of ['', 'no json here', '{broken', '[1,2]', '{"cards":[]}']) {
    const r = S.parse('flashcards', bad);
    assert.strictEqual(r.ok, false, bad);
    assert.ok(r.error);
  }
  assert.strictEqual(S.parse('page', '{}').ok, false);
  assert.strictEqual(S.parse('chart', '{"series":[{"values":[1]}]}').ok, false);
});

test('sizes are capped so one artifact cannot freeze a window', () => {
  const huge = S.validate('flashcards', { cards: Array.from({ length: 5000 }, (_v, i) => ({ front: 'x'.repeat(5000) + i, back: 'b' })) });
  assert.ok(huge.spec.cards.length <= 100);
  assert.ok(huge.spec.cards[0].front.length <= S.LIMITS.longText);
  const many = S.validate('table', { columns: Array.from({ length: 100 }, (_v, i) => 'c' + i), rows: Array.from({ length: 5000 }, () => ['a']) });
  assert.ok(many.spec.columns.length <= S.LIMITS.columns && many.spec.rows.length <= S.LIMITS.rows);
});
