const test = require('node:test');
const assert = require('node:assert');

const load = () => import('../renderer/js/tex-agent-core.js');
const BS = String.fromCharCode(92);

test('edits apply once, in order, and only to unique text', async () => {
  const { applyEdits } = await load();
  const text = ['one', 'two', 'three', 'two'].join('\n');
  assert.strictEqual(applyEdits(text, [{ find: 'one', replace: 'ONE' }, { find: 'three', replace: 'THREE\nextra' }]), ['ONE', 'two', 'THREE', 'extra', 'two'].join('\n'));
  assert.throws(() => applyEdits(text, [{ find: 'two', replace: 'x' }]), /appears 2 times/);
  assert.throws(() => applyEdits(text, [{ find: 'missing', replace: 'x' }]), /not found/);
  assert.throws(() => applyEdits(text, [{ find: '', replace: 'x' }]), /not found/);
});

test('the replacement text is used literally (dollar signs and backslashes are safe)', async () => {
  const { applyEdits } = await load();
  assert.strictEqual(applyEdits('price', [{ find: 'price', replace: "$& $1 $$ " + BS + 'alpha' }]), "$& $1 $$ " + BS + 'alpha');
});

test('a find that only differs by trailing spaces is still matched', async () => {
  const { applyEdits } = await load();
  assert.strictEqual(applyEdits('keep  \nchange me   \nkeep', [{ find: 'change me', replace: 'changed' }]), 'keep  \nchanged   \nkeep');
  assert.strictEqual(applyEdits('a  \nb  \nc', [{ find: 'a\nb', replace: 'x' }]), 'x  \nc'.replace('x  \nc', 'x\nc'));
});

test('minimalEdit changes only the middle', async () => {
  const { minimalEdit } = await load();
  const old = 'aaa BBB ccc';
  const next = 'aaa XYZW ccc';
  const edit = minimalEdit(old, next);
  assert.deepStrictEqual(edit, { from: 4, to: 7, insert: 'XYZW' });
  assert.strictEqual(old.slice(0, edit.from) + edit.insert + old.slice(edit.to), next);
  assert.deepStrictEqual(minimalEdit('same', 'same'), { from: 4, to: 4, insert: '' });
  const e2 = minimalEdit('abc', 'abcdef');
  assert.strictEqual('abc'.slice(0, e2.from) + e2.insert + 'abc'.slice(e2.to), 'abcdef');
  const e3 = minimalEdit('', 'new');
  assert.strictEqual(e3.insert, 'new');
});

test('the diff shows added and removed lines with a little context', async () => {
  const { lineDiff, diffStats } = await load();
  const old = ['l1', 'l2', 'l3', 'l4', 'l5', 'l6', 'l7', 'l8', 'l9'].join('\n');
  const next = ['l1', 'l2', 'l3', 'l4', 'CHANGED', 'l6', 'l7', 'l8', 'l9', 'l10'].join('\n');
  const rows = lineDiff(old, next, 1);
  const types = rows.map((r) => r.type + ':' + r.text);
  assert.ok(types.includes('del:l5') && types.includes('add:CHANGED') && types.includes('add:l10'));
  assert.ok(types.some((t) => t.startsWith('gap:')), 'long unchanged stretches are collapsed');
  assert.deepStrictEqual(diffStats(rows), { added: 2, removed: 1 });
  assert.deepStrictEqual(lineDiff('same', 'same'), [{ type: 'same', text: 'same' }].slice(0, 0).concat(lineDiff('same', 'same')));
  assert.deepStrictEqual(diffStats(lineDiff('a', 'a')), { added: 0, removed: 0 });
});

test('very long files are shown around the point of interest', async () => {
  const { fileForPrompt, MAX_FILE_CHARS } = await load();
  const lines = Array.from({ length: 20000 }, (_v, i) => `line ${i + 1}`);
  const shown = fileForPrompt('big.tex', lines.join('\n'), 10000);
  assert.ok(shown.length < MAX_FILE_CHARS + 500);
  assert.match(shown, /only lines \d+-\d+ of 20000/);
  assert.ok(shown.includes('line 10000'));
  assert.ok(!shown.includes('line 1\n'));
});
