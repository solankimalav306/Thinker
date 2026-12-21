# Thinker: an AI-assisted PDF reader

Thinker is a desktop app (Electron, with a local Python backend) for reading PDFs and asking questions about them. You read in a normal PDF viewer, and chat with an AI model about the document, the page or a passage you selected. Every answer points at the pages it came from, and a click jumps there.

It ships as two apps:

- **Thinker**: the reader and the AI chat.
- **ThinkerTex**: a separate LaTeX writing studio with a live PDF preview and an AI that writes and compiles for you. It has its own installer, data and AI key, and Thinker can open it with a link.

![Home screen](screenshots/home.png)

---

## What you can do

### Read

- Tabs for several PDFs at once, with single page, two-page and continuous views.
- Contents, page thumbnails, search, and zoom presets (auto, width, actual size).
- Pen, highlighter and eraser. Marks are saved next to each PDF and come back when you reopen it.
- **Read scanned pages**: PDFs that are only pictures of text have no text layer, so nothing could search or chat about them. Preferences, AI, *Read scanned pages* fixes that:
  - **Off** (the default): nothing is sent anywhere.
  - **AI model**: each scanned page is read once by your chat model (Gemini by default).
  - **Offline**: OCRia-nano reads it on your own computer, on any CPU, free and private (a one-time download of about 60 MB).
  - **Auto**: uses the offline reader when it is installed and your AI model for pages it cannot read.
  - Each page is read once and kept. Details: [docs/TESTING-OCR.md](docs/TESTING-OCR.md).

![Reader](screenshots/s1.png)

### Ask

- **Chat with the document, the page or a selection.** Select text in the PDF and it is quoted in your next message. You can attach an image too.
- **Citations that work.** Answers carry `[Title, page N]` chips; clicking one opens that page (and, in a Thinkspace, the right PDF).
- **Two modes.** *Auto* can mix the document with the model's own knowledge and marks the difference. *Document only* keeps the model to the PDF.
- **Streaming.** Plain answers appear word by word, and Stop works at any time.
- **Better search inside the document.** Retrieval combines keyword search with meaning search over overlapping, sentence-aware passages. On a 124-question test over 7 real papers, the answer was in the top 3 passages 88.7% of the time (it was 59.7% before the rebuild). See [docs/RETRIEVAL-EVAL.md](docs/RETRIEVAL-EVAL.md).
- **Whole-document questions** ("summarise each chapter") read the entire document in steps. They use many more tokens than a normal question, by design.
- **Highlight with AI.** Ask it to mark passages; the marks land on the real text on the right page.
- **Notes, glossary, mind maps and quick definitions** from the sidebar, plus quizzes, flashcards, tables and timelines that appear in the chat.

![Chat with citations](screenshots/s2.png)

### Thinkspaces

![A Thinkspace: its PDFs in a strip above the page, and the chat switched to All PDFs](screenshots/thinkspace.png)

A Thinkspace is the reader with several PDFs. Open one and you get a strip of its PDFs above the page. Click one to read it, drop more PDFs on the strip to add them, and switch the chat between **This PDF** and **All PDFs**. Citations open the right PDF at the right page. Each Thinkspace has its own instructions for the AI.

### ThinkerTex

![ThinkerTex: chat, code and the compiled PDF side by side](screenshots/thinkertex.png)

- Project tabs, so several papers are open at once, each with chat, code and a live PDF preview side by side.
- Code view and a normal writing view.
- **Ask AI works in steps**, like a person at the keyboard: it reads and searches your project, edits a scratch copy, compiles it, reads what the compiler said and keeps going until it works or it is stuck (at most 12 steps and 8 compiles). You see each step as it happens, Stop works at any moment, and nothing touches your files until you press Apply.
- **Markdown to LaTeX** and **Draw an equation** (your AI reads your handwriting and returns LaTeX) in the Insert menu.
- Import a project from a `.zip`, or from Overleaf (you sign in in an Overleaf window; the app never sees your password).
- Nine colour themes (Thinker, VS Code, One Dark, Dracula, Monokai, Solarized) and an accent colour.
- The LaTeX engine (tectonic) is bundled and needs a one-time download of about 40 MB of packages, then works offline.

---

## Your AI model

![Settings: connect an AI model](screenshots/settings.png)

Thinker has no model of its own. In **Settings, AI Profiles**, add a profile: Gemini, or any OpenAI-compatible endpoint, with its key. Keys are stored encrypted on your computer. ThinkerTex keeps its own profile, so you set it once there as well.

Only the passages relevant to your question are sent with it. Obvious questions and commands are routed without an extra model call, which saves a round trip and some tokens. The token cost of each answer is shown under it, and the Home screen adds them up.

![Token usage](screenshots/token.png)

---

## Install

Installers are built from this repository (see below). Windows installers are `Thinker Setup <version>.exe` and `ThinkerTex Setup <version>.exe`. macOS installers are `.dmg` files per chip (Apple Silicon and Intel); see [docs/BUILD-MAC.md](docs/BUILD-MAC.md), including the first-open warning for unsigned builds. The macOS build has not been run on a Mac yet.

---

## Run it from source

You need Node.js (22 is what the Mac build uses) and Python 3.11 or newer.

```bash
git clone https://github.com/solankimalav306/Thinker.git
cd Thinker
npm install
python -m venv venv
```

Install the backend's packages into that environment:

```bash
venv/Scripts/python -m pip install -r agent-handler/requirements.txt   # Windows
venv/bin/python -m pip install -r agent-handler/requirements.txt       # macOS, Linux
```

Then start the apps. Thinker starts its own backend; there is no second terminal:

```bash
npm start            # Thinker
npm run start:tex    # ThinkerTex
```

Then add an AI profile in Settings.

### Tests

```bash
npm test                 # JavaScript tests
npm run test:backend     # Python tests (uses venv/Scripts/python on Windows)
```

`evals/` and the guides in `docs/` hold the retrieval, chat, Thinkspace and whole-document evaluations. They need a real model key.

### Build installers

```powershell
.\build.ps1                    # Windows: backend, then the Thinker installer into dist\
npm run build:tex              # Windows: the ThinkerTex installer into dist-thinkertex\
```

```bash
./build-mac.sh                 # macOS: both apps, for this Mac's chip
```

On Windows, `build.ps1 -SkipBackend` reuses the compiled backend from an earlier run.

---

## How it is put together

| Part | Technology |
|---|---|
| Desktop shell | Electron (main process, preload, plain ES-module renderer) |
| PDF rendering | PDF.js |
| Backend | FastAPI + LangGraph in `agent-handler/`, packaged with PyInstaller as a folder next to the app |
| Search | Local: BM25 keyword search + multilingual-e5-base embeddings, fused |
| Scanned pages | liteparse with OCRia-nano (offline), or your chat model |
| Models | Gemini or any OpenAI-compatible endpoint, with your own key |
| LaTeX | tectonic, with CodeMirror for the editor and KaTeX for previews |
| Styling | Plain CSS with variables; themes recolour everything |

The window opens at once and the backend starts in the background; the chat box says "AI starting" until it answers. Reading PDFs never needs it.

## Your data

Everything stays on your computer except what you send to your chosen model: settings and profiles, chats (per PDF), annotations, search indexes and recent files live in the app's data folder. Thinker and ThinkerTex use separate folders. With *Read scanned pages* on *AI model*, scanned page images go to your model provider; *Offline* sends nothing.

## Licenses

The app's code is in this repository. The OCRia-nano model weights have their own license: free for personal use and for organisations under 2 million dollars of revenue and funding, with a commercial license needed above that and for anything that competes with LlamaParse.

---

Built for a calmer reading experience.
