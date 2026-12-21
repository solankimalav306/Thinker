const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const css = (name) => fs.readFileSync(path.join(__dirname, '..', 'renderer', 'css', name), 'utf8');

// The Ask AI side panel once slid off the left edge: an old one-line "ask bar" rule in tex.css centred its content,
// so one wide line in a proposed change made the whole panel as wide as that line.
test('no rule centres the Ask AI side panel\'s content', () => {
  const blocks = [...css('tex.css').matchAll(/(^|\n)\.tex-ask\s*\{([^}]*)\}/g)].map((m) => m[2]);
  for (const body of blocks) assert.doesNotMatch(body, /align-items\s*:\s*center/);
});

test('the Ask AI panel and its messages may shrink below the width of their content', () => {
  const tex = css('tex.css');
  assert.match(tex, /\.tex-preview,\s*\.tex-agent\s*\{[^}]*min-width:\s*0/);
  assert.match(tex, /\.ta-messages\s*\{[^}]*min-width:\s*0/);
  assert.match(tex, /\.ta-file\s*\{[^}]*min-width:\s*0/);
});
