# Testing "Read scanned pages"

Preferences > AI > **Read scanned pages** has four choices:

| Choice | What it does |
|---|---|
| Off (default) | Scanned pages stay unreadable. A message says why when a document looks scanned. |
| Auto | Offline reader when it is downloaded, your AI model for any page it cannot read (or when it is not downloaded). |
| AI model | Every scanned page goes to your chat model (Gemini by default). Costs tokens; the page leaves the computer. |
| Offline | OCRia-nano on this computer (CPU, free, private). Needs a one-time download of about 60 MB. |

## 1. Automatic tests (no key, no download)

```powershell
npm run test:backend
node --test tests/ocr.test.js
node --test
```

These cover: scanned-page detection, Off sends nothing, Auto order (offline first, AI as back-up), nothing available, each
page read once and kept, retry on failure, empty results not kept, and an index rebuilt once when scanned text arrives.

## 2. By hand, with the sample scan

`tests/fixtures/scanned-sample.pdf` is 3 pages that are only pictures (no text layer). Page 1 is clean text, page 2 a small
table, page 3 a rotated, blurred, noisy scan. Facts to ask about:

- rainfall at the Hollis station: **912 millimetres**; reservoir peak **41.7 metres on 14 April**
- Q2 inspections: **15**; Q3 rainfall: **118**
- pump station at Lindgren Road failed on **3 March** and **9 August**; repairs cost **18,400 dollars**

Steps (start the app with `npm start`):

1. **Off.** Open the sample. Status bar should say 3 pages look scanned and point to Preferences. Ask "What was the
   rainfall at Hollis?" The answer should say it cannot find it. (This is the "before".)
2. **AI model.** Add a Gemini profile (Settings), set Read scanned pages to *AI model*, close and reopen the sample.
   Status shows "Reading scanned page 1 of 3...", then "Read 3 scanned pages." Ask the questions above; answers should
   cite the right pages. Page 3 is the hard one: a wrong digit there is an OCR miss, not a bug.
3. **Cached.** Close and reopen the sample: no "Reading scanned page" messages, and no new tokens in the usage panel.
4. **Offline.** Set the choice to *Offline*. Confirm the 60 MB download. Use a different copy of the sample (copy and
   rename the file, or the cached text from step 2 is used) and repeat. Compare page 2 (table) and page 3 (noisy)
   against step 2: this is the quality trade-off.
5. **Auto.** Choose *Auto* with the offline reader downloaded: pages are read offline, and a page it cannot read
   falls back to the AI model. Remove the download (or choose Auto before downloading and decline): it should use the AI model.
6. **Nothing available.** Auto with no download and no AI profile: the status says what is missing; chat on the document
   does not crash.
7. **Stop and big files.** A scan of 400+ pages reads only the first 400 per run (a cost guard).

## 3. What to look at in the backend log

`[tokens]` lines are not printed for OCR. A failed page shows "OCR failed: ..." once, after one retry.

## 4. Already checked on 2026-12-21 (offline reader, real model)

OCRia-nano 1.5.2 was downloaded (about 60 MB, to `%LOCALAPPDATA%\liteparse\models\ocria-nano`) and run through
`services/ocr.py` on the three sample pages, as 1400 px JPEGs, the way the app sends them. All the facts above were read
correctly, including the noisy page 3 and the table on page 2. Time per page: about 1 to 2 s on this PC (the first call
loads the models). A second call for the same page came from the kept copy. The AI model (Gemini) path has not been run
against a real key yet.
