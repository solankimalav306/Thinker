# Phase 4: ThinkerTex as its own app (plan, nothing built yet)

The handoff says to plan this with Malav before touching code. This is the plan, with what I found and the
decisions that are yours. No code for phase 4 exists on any branch.

## What ThinkerTex is today

| Part | Files | Size |
|---|---|---|
| Main process | `tex-compile.js`, `tex-log.js`, `tex-projects.js`, `tex-service.js`, `tex-templates.js` | ~780 lines |
| Screen | `renderer/js/tex-studio.js` (the studio) | 1,044 lines |
| AI helper for LaTeX | `tex-agent.js`, `tex-agent-core.js`, `tex-blocks.js` | ~1,040 lines |
| Styles | `renderer/css/tex.css` | 1,400 lines |
| Editor | `scripts/editor-entry.js` bundled to `vendor/code-editor` (CodeMirror, 370 KB) | |
| LaTeX engine | `vendor/tectonic` | 74 MB |

## What it shares with Thinker (the part that makes a split real work)

- **The PDF viewer.** The live preview uses `PdfController`, the same class as the Reader. It is the biggest shared piece.
- **AI keys and models.** `tex-agent` uses `state.js` (saved AI profiles), `ai-usage.js`, `chat-groups.js`; the keys live in
  `secrets.js`, encrypted with Electron `safeStorage` in the app's own folder.
- **The database.** `projects` and `workspace_projects` tables sit in Thinker's SQLite file, next to Thinkspaces.
- **Thinkspaces.** Since phase 3 the strip's menu has "Write about these in ThinkerTex" and "Open <project>".

What it does **not** need: the Python backend. That 801 MB bundle (torch, FAISS, OCR) is only for reading and asking.
A separate ThinkerTex would be roughly Electron + the 74 MB engine + the editor, so it would be small and quick to start.

## Recommended shape

**One repository, two Electron apps, one shared folder.**

```
core/            secrets, llm-handler, database/store, settings, the PDF viewer, AI profile helpers
apps/thinker/    what exists today, minus ThinkerTex
apps/thinkertex/ the studio, the LaTeX AI helper, the editor, tectonic
```

Why not two repositories: the PDF viewer, the key store and the database code would be copied and drift apart.
Why not "one app with a switch": it does not make Thinker lighter, which was the point.

## How the two apps talk

- **Thinker to ThinkerTex:** a link `thinkertex://open?project=<id>` (or `new?space=<id>`). The strip's menu item calls it.
  If ThinkerTex is not installed the menu item says so and offers the download.
- **ThinkerTex to Thinker:** the same idea the other way (`thinker://open?pdf=...`), only if you want "open the source PDF".
- **Shared data:** one SQLite file in a shared folder (for example `%APPDATA%\Thinker Suite\`), opened by both apps.
  SQLite handles two programs reading and writing, but this needs `WAL` mode and care with migrations: the app
  that is updated first must not break the other one.

## Order of work (each step ends with the Windows build still working)

1. **Create `core/`** and move the shared files into it with no behaviour change. Thinker still builds as one app.
2. **Move ThinkerTex's files** into `apps/thinkertex/`, give it its own `main.js`, window, installer config.
3. **Cut the links from Thinker:** remove the TeX nav button and `tex-studio` from Thinker, keep only the
   `thinkertex://` links.
4. **Shared storage and keys:** point both apps at the shared folder; first run of ThinkerTex asks nothing if Thinker already has keys.
5. **Installers:** two `electron-builder` configs, or one installer that offers both (decision below).
6. **Update tests, help, tours, README.**

Rough size: steps 1 and 2 are the bulk (mostly moving files and fixing `require` paths and the build config); 3 to 6 are small.
Risk is concentrated in step 4 (keys and database shared between two apps).

## Decisions I need from you

1. **Shape:** monorepo with two apps (my recommendation), two repositories, or leave ThinkerTex inside Thinker?
2. **Keys:** should ThinkerTex reuse Thinker's saved AI keys? `safeStorage` encryption is tied to the Windows user, so sharing
   works if both apps read the same file, but it means both apps must agree on the file format forever. The alternative is to
   ask for a key again in ThinkerTex (simpler, a little annoying).
3. **Data:** one shared database (needed if Thinkspaces keep linking to projects) or two separate ones (then a Thinkspace can
   only open a project by its folder path, and the project list in the strip menu goes away)?
4. **Installer:** two separate installers, or one that installs either/both?
5. **Names and icons:** is "ThinkerTex" the final name, and does it need its own icon and window title?
6. **Thinkspace link:** keep "Write about these in ThinkerTex" in the strip menu (needs the `thinkertex://` link), or drop it?

I would start step 1 only after answers to 1 to 3.

---

## What was built (decisions taken)

You said "split it" without answering the six questions, so these defaults were used.

- **One repository, two apps.** ThinkerTex's entry files are `thinkertex-main.js`, `thinkertex-preload.js`,
  `renderer/thinkertex.html` and `renderer/js/thinkertex-app.js`. The shared code (database, key store, AI call,
  PDF viewer, `tex-*.js`) stays where it is. `electron-builder.thinkertex.json` builds its installer.
  Run it with `npm run start:tex`; build it with `npm run build:tex`.
- **Its own data and its own keys.** ThinkerTex uses `%APPDATA%\ThinkerTex`. Reasons: encrypted keys are tied to the
  app that wrote them, and two Electron apps cannot share one data folder. It asks for an AI model once (wand button).
- **One-time project import.** On first start it copies the *list* of LaTeX projects out of Thinker's database
  (read-only). Project folders are not moved or copied.
- **Link from Thinker.** The Thinkspace strip's "Write about these in ThinkerTex" opens `thinkertex://open`. If the
  link is not registered, Thinker says ThinkerTex is not installed.
- **Gone from Thinker:** the TeX button and screen, `tex.css`, the `tex` IPC block, the tectonic engine and the
  `tex-*.js` files from Thinker's installer.
- **Lost in the split:** the writing helper can no longer read a Thinkspace's PDFs (that needs Thinker's backend),
  and a project is no longer attached to a Thinkspace.
