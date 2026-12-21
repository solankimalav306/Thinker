const test = require('node:test');
const assert = require('node:assert/strict');

test('a phrase is found even when the PDF has a line wrap or extra space inside it', async () => {
  const { pageHasPhrase } = await import('../renderer/js/highlight-match.js');
  const page = 'Harbor Lights Shipping was founded in 1987 in Rotterdam and today operates a fleet of 14  vessels: 9 container ships';
  assert.ok(pageHasPhrase(page, 'operates a fleet of 14 vessels'));
  assert.ok(pageHasPhrase('Fuel reserves must cover the\n planned voyage plus 15 percent.', 'Fuel reserves must cover the planned voyage plus 15 percent'));
  assert.ok(!pageHasPhrase(page, 'a fleet of 15 vessels'));
});

test('the marked ranges follow the original pieces, across several of them', async () => {
  const { markRanges } = await import('../renderer/js/highlight-match.js');
  const pieces = ['Harbor Lights was founded in 1987 in', 'Rotterdam and today operates a fleet of 14', ' vessels: 9 ships'];
  const marks = markRanges(pieces, ['founded in 1987 in Rotterdam', 'a fleet of 14 vessels']);
  assert.deepEqual(marks.get(0), [[18, 36]]);
  assert.deepEqual(marks.get(1), [[0, 9], [29, 42]]);
  assert.deepEqual(marks.get(2), [[0, 8]]);
  assert.equal(pieces[0].slice(18, 36), 'founded in 1987 in');
  assert.equal(pieces[2].slice(0, 8), ' vessels');
});

test('a word phrase never marks the inside of a longer word, and a missing phrase marks nothing', async () => {
  const { markRanges, findPhrase } = await import('../renderer/js/highlight-match.js');
  assert.equal(findPhrase(['the category of cats'], 'cat'), null);
  assert.ok(findPhrase(['the cat sat'], 'cat'));
  assert.equal(markRanges(['nothing here'], ['absent phrase']).size, 0);
  assert.equal(findPhrase(['a'], 'a'), null);
});
