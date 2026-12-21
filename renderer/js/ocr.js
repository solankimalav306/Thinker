// Reading the pages of a PDF for search, including scanned pages that have no text layer.
//
// A page with (almost) no text is "scanned". If the person has turned on "Read scanned pages" in Preferences, its picture is
// sent to be read: to their AI model, or to the small offline model on this computer. Each page is read once and the
// text is kept with the document, so opening it again costs nothing.
import { pageText } from "./page-text.js";
import { getSetting } from "./settings-registry.js";

const SCANNED_BELOW = 20;          // characters: fewer than this and the page is treated as a picture
const PICTURE_WIDTH = 1400;        // pixels: about 150 dpi on a letter page, enough to read and cheap to send
const MOST_PAGES = 400;            // one document, one run: a cap so a huge scan cannot run up a bill by accident

let getChatConfig = () => null;

// app.js tells this module where the chat model (the profile that pays for AI reading) is.
export function configureOcr(options) {
  if (options?.getChatConfig) getChatConfig = options.getChatConfig;
}

export function looksScanned(text) {
  return String(text || "").trim().length < SCANNED_BELOW;
}

// the page as a JPEG data URL, or null when it is blank (nothing to read, so nothing to pay for)
async function pagePicture(page) {
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: PICTURE_WIDTH / base.width });
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: context, viewport }).promise;
  // blank check on a small copy: almost every pixel white
  const small = document.createElement("canvas");
  small.width = 120;
  small.height = Math.max(1, Math.round((120 * canvas.height) / canvas.width));
  const sctx = small.getContext("2d", { willReadFrequently: true });
  sctx.drawImage(canvas, 0, 0, small.width, small.height);
  const { data } = sctx.getImageData(0, 0, small.width, small.height);
  let dark = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i] + data[i + 1] + data[i + 2] < 600) dark += 1;
  const picture = dark / (data.length / 4) > 0.002 ? canvas.toDataURL("image/jpeg", 0.85) : null;
  canvas.width = canvas.height = 0;   // give the memory back
  return picture;
}

// Every page's text: [{page, text}], plus `ocr`, the numbers of the pages whose text came from reading a picture.
// onStatus(text) says what is happening; onProgress(done, total) is for the page-by-page extraction.
export async function readPages(pdfDoc, { api = window.electronAPI, pdfId = "", onProgress = () => {}, onStatus = () => {}, shouldStop = () => false } = {}) {
  const pages = [];
  const scanned = [];
  for (let i = 1; i <= pdfDoc.numPages; i += 1) {
    const page = await pdfDoc.getPage(i);
    const text = pageText(await page.getTextContent());
    pages.push({ page: i, text });
    if (looksScanned(text)) scanned.push(i);
    onProgress(i, pdfDoc.numPages);
  }
  const result = { pages, ocr: [], failed: 0, skipped: 0 };
  if (!scanned.length) return result;

  const engine = getSetting("ai.ocr");
  if (engine === "off") {
    // a mostly empty document: tell the person why chat cannot see it, and how to fix that
    if (scanned.length >= Math.min(3, pdfDoc.numPages)) {
      onStatus(`${scanned.length} page${scanned.length === 1 ? "" : "s"} look scanned, so search and chat cannot read them. Turn on "Read scanned pages" in Preferences.`);
    }
    return result;
  }

  // What is available: the offline reader (if downloaded) and the AI model (if one is connected).
  const config = getChatConfig();
  const aiReady = Boolean(config?.profile || config?.apiKey);
  const localReady = engine === "ai" ? false : Boolean((await api.ocrLocalStatus())?.model);
  const readers = engine === "local" ? (localReady ? ["local"] : [])
    : engine === "ai" ? (aiReady ? ["ai"] : [])
    : [...(localReady ? ["local"] : []), ...(aiReady ? ["ai"] : [])];     // auto: offline first, the AI model as the back-up
  if (!readers.length) {
    onStatus(engine === "local" ? "Offline reading is not downloaded yet. Open Preferences, then Read scanned pages."
      : engine === "ai" ? "Connect an AI model (Settings) to read scanned pages."
      : "Scanned pages need the offline reader (Preferences) or a connected AI model (Settings) to be read.");
    return result;
  }

  const storagePath = await api.getUserDataPath();
  const todo = scanned.slice(0, MOST_PAGES);
  result.skipped = scanned.length - todo.length;
  for (let n = 0; n < todo.length; n += 1) {
    if (shouldStop()) break;
    const number = todo[n];
    onStatus(`Reading scanned page ${n + 1} of ${todo.length}\u2026`);
    try {
      const picture = await pagePicture(await pdfDoc.getPage(number));
      if (!picture) { result.skipped += 1; continue; }
      let text = "";
      for (const reader of readers) {       // the first reader that gives text wins
        const reply = await api.ocrPage({
          engine: reader, image: picture, page: number, pdfId, storagePath,
          ...(reader === "ai" ? { profile: config.profile || null, apiKey: config.apiKey, model: config.model } : {})
        });
        const got = reply?.ok && !reply.result?.error ? reply.result?.text : null;
        if (typeof got === "string" && got.trim()) { text = got; break; }
      }
      if (text) { pages[number - 1].text = text; result.ocr.push(number); } else result.failed += 1;
    } catch (error) {
      console.warn("Reading a scanned page failed", error);
      result.failed += 1;
    }
  }
  onStatus(result.failed
    ? `Read ${result.ocr.length} scanned pages; ${result.failed} could not be read.`
    : `Read ${result.ocr.length} scanned page${result.ocr.length === 1 ? "" : "s"}.`);
  return result;
}
