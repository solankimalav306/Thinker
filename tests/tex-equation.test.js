const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../renderer/js/tex-equation.js');

test('cleanLatexReply takes off fences and maths delimiters, whatever the model adds', async () => {
  const { cleanLatexReply } = await load();
  const same = '\\frac{a}{b} + \\sqrt{x}';
  for (const reply of [
    same, `  ${same}\n`, `$${same}$`, `$$${same}$$`, `\\[${same}\\]`, `\\(${same}\\)`,
    '```latex\n' + same + '\n```', '```\n$$' + same + '$$\n```',
    'Here is the LaTeX:\n```latex\n' + same + '\n```\nHope that helps!',
    `\\begin{equation}\n${same}\n\\end{equation}`, `\\begin{equation*}${same}\\end{equation*}`
  ]) {
    assert.equal(cleanLatexReply(reply).latex, same, JSON.stringify(reply));
  }
});

test('cleanLatexReply keeps real maths intact and notices an unreadable drawing', async () => {
  const { cleanLatexReply } = await load();
  const aligned = '\\begin{aligned}\na &= b \\\\\nc &= d\n\\end{aligned}';
  assert.equal(cleanLatexReply(aligned).latex, aligned);
  assert.equal(cleanLatexReply('$a$ and $b$').latex, '$a$ and $b$'); // two separate formulas are not one wrapped formula
  assert.deepEqual(cleanLatexReply('UNREADABLE'), { latex: '', unreadable: true });
  assert.deepEqual(cleanLatexReply('unreadable.'), { latex: '', unreadable: true });
  assert.equal(cleanLatexReply('').unreadable, true);
  assert.equal(cleanLatexReply(null).unreadable, true);
});

test('wrapMath puts the maths where the person asked', async () => {
  const { wrapMath } = await load();
  assert.equal(wrapMath('x^2', 'inline'), '$x^2$');
  assert.equal(wrapMath('x^2', 'display'), '\\[\nx^2\n\\]\n');
  assert.equal(wrapMath('x^2', 'equation'), '\\begin{equation}\n  x^2\n\\end{equation}\n');
  assert.equal(wrapMath('  ', 'inline'), '');
});

test('inkBounds finds the ink, ignores the eraser, and stays inside the canvas', async () => {
  const { inkBounds, outputSize } = await load();
  const pen = (points, size = 4) => ({ tool: 'pen', size, points });
  assert.equal(inkBounds([], 500, 200), null);
  assert.equal(inkBounds([{ tool: 'eraser', size: 20, points: [{ x: 5, y: 5 }] }], 500, 200), null);
  assert.deepEqual(inkBounds([pen([{ x: 100, y: 50 }, { x: 200, y: 90 }])], 500, 200, 10), { x: 88, y: 38, w: 124, h: 64 });
  // near the edge, the box is clipped to the canvas
  assert.deepEqual(inkBounds([pen([{ x: 2, y: 2 }, { x: 498, y: 198 }])], 500, 200, 16), { x: 0, y: 0, w: 500, h: 200 });
  // an eraser stroke does not widen the box
  const withEraser = inkBounds([pen([{ x: 100, y: 50 }]), { tool: 'eraser', size: 20, points: [{ x: 400, y: 150 }] }], 500, 200, 10);
  assert.ok(withEraser.w < 40 && withEraser.h < 40);
  assert.deepEqual(outputSize({ w: 100, h: 50 }, 2), { w: 480, h: 240 }); // small drawings are scaled up
  assert.deepEqual(outputSize({ w: 600, h: 300 }, 1), { w: 600, h: 300 }); // a good size is left alone
  assert.deepEqual(outputSize({ w: 20, h: 10 }, 1), { w: 80, h: 40 }); // but never by more than 4 times
  assert.deepEqual(outputSize({ w: 3000, h: 1000 }, 1, 1400), { w: 1400, h: 467 });
});
