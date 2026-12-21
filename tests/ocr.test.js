const test = require('node:test');
const assert = require('node:assert/strict');

// The registry reads and writes through window.electronAPI; a tiny in-memory stand-in is enough here.
async function setUp(choice) {
  const rows = [];
  global.window = {
    electronAPI: {
      getSettings: async () => rows,
      setSetting: async (key, scope, scopeId, value) => { rows.push({ key, scope, scopeId, value }); return true; },
      resetSetting: async () => true
    }
  };
  const registry = await import('../renderer/js/settings-registry.js');
  const { registerAllSettings } = await import('../renderer/js/settings-definitions.js');
  if (!registry.listSettings().length) registerAllSettings();
  await registry.loadSettings();
  await registry.setSetting('ai.ocr', choice);
  return import('../renderer/js/ocr.js');
}

const textPage = { getViewport: () => ({ width: 100, height: 100 }), render: () => ({ promise: Promise.resolve() }), getTextContent: async () => ({ items: [] }) };

test('scanned-page detection: a page with almost no text is treated as a picture', async () => {
  const { looksScanned } = await setUp('off');
  assert.equal(looksScanned(''), true);
  assert.equal(looksScanned('  3  '), true);
  assert.equal(looksScanned('Chapter 1\n\nThe reservoir reached its highest level.'), false);
});

test('with scanned reading off, text is returned untouched and nothing is sent', async () => {
  const { readPages } = await setUp('off');
  const doc = {
    numPages: 2,
    getPage: async (i) => ({ getTextContent: async () => ({ items: i === 1 ? [{ str: 'A page with real text on it.', transform: [1, 0, 0, 1, 0, 0], width: 100, height: 10 }] : [] }) })
  };
  let sent = 0;
  const out = await readPages(doc, { api: { ocrPage: async () => { sent += 1; } } });
  assert.equal(sent, 0);
  assert.deepEqual(out.ocr, []);
  assert.match(out.pages[0].text, /real text/);
  assert.equal(out.pages[1].text, '');
});

test('auto: the offline reader goes first and the AI model reads any page it cannot', async () => {
  const { readPages, configureOcr } = await setUp('auto');
  const ctx = { fillRect() {}, drawImage() {}, getImageData: () => ({ data: new Uint8ClampedArray(120 * 4) }), fillStyle: '' };
  global.document = { createElement: () => ({ getContext: () => ctx, toDataURL: () => 'data:image/jpeg;base64,AAAA', width: 0, height: 0 }) };
  configureOcr({ getChatConfig: () => ({ profile: { id: 'p', format: 'gemini', key: 'k' }, apiKey: 'k', model: 'm' }) });
  const asked = [];
  const api = {
    getUserDataPath: async () => '/data',
    ocrLocalStatus: async () => ({ package: true, model: true }),
    ocrPage: async (d) => {
      asked.push(`${d.engine}:${d.page}`);
      return d.engine === 'local' && d.page === 2 ? { ok: true, result: { text: '' } } : { ok: true, result: { text: `text of ${d.engine}` } };
    }
  };
  const out = await readPages({ numPages: 2, getPage: async () => textPage }, { api, pdfId: 'x'.repeat(64) });
  assert.deepEqual(asked, ['local:1', 'local:2', 'ai:2']);
  assert.deepEqual(out.ocr, [1, 2]);
  assert.equal(out.pages[0].text, 'text of local');
  assert.equal(out.pages[1].text, 'text of ai');
});

test('auto with no offline reader and no AI model reads nothing and says why', async () => {
  const { readPages, configureOcr } = await setUp('auto');
  configureOcr({ getChatConfig: () => null });
  const notes = [];
  const out = await readPages({ numPages: 1, getPage: async () => textPage }, { api: { ocrLocalStatus: async () => ({ package: true, model: false }), ocrPage: async () => { throw new Error('should not be called'); } }, onStatus: (t) => notes.push(t) });
  assert.deepEqual(out.ocr, []);
  assert.match(notes.join(' '), /offline reader|AI model/);
});
