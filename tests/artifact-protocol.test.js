const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { lookup, FILES, FRAME_CSP } = require('../artifact-protocol');

test('every file the frame loads exists, and only listed files are served', () => {
  for (const [route, entry] of Object.entries(FILES)) {
    assert.ok(fs.existsSync(path.join(__dirname, '..', entry.file)), route);
  }
  assert.equal(lookup('thinker-artifact://frame/main.js'), null);
  assert.equal(lookup('thinker-artifact://frame/../main.js'), null);
  assert.equal(lookup('https://frame/artifact-frame.html'), null);
});

test('the frame gets no inline scripts, no connections and no pages of its own', () => {
  assert.doesNotMatch(FRAME_CSP, /unsafe-inline.*script|script-src[^;]*unsafe-inline/);
  for (const rule of ["connect-src 'none'", "frame-src 'none'", "form-action 'none'", "base-uri 'none'", 'img-src data:', "default-src 'none'"]) {
    assert.ok(FRAME_CSP.includes(rule), rule);
  }
  assert.ok(lookup('thinker-artifact://frame/artifact-frame.html'));
  assert.equal(lookup('thinker-artifact://frame/artifact-live.html'), null);    // script pages are gone
  assert.equal(lookup('thinker-artifact://frame/lib/d3.min.js'), null);
});
