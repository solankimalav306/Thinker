# Building Thinker and ThinkerTex for macOS

Both apps have a macOS installer (a `.dmg`). The code and the build are prepared, but they were written on a Windows PC and
**have not been built or run on a Mac yet**. The first Mac build is where anything left shows up; the checklist at the end is
what to try.

## What you get

| App | File | Where it is built |
|---|---|---|
| Thinker | `dist/Thinker-<version>-mac-<chip>.dmg` | `dist/` |
| ThinkerTex | `dist-thinkertex/ThinkerTex-<version>-mac-<chip>.dmg` | `dist-thinkertex/` |

`<chip>` is `arm64` (Apple Silicon: M1 and later) or `x64` (Intel). They are separate files on purpose: the Python backend is
compiled for the chip it is built on, so one installer cannot hold both. Build on a Mac of each kind, or use the workflow below.

## Two ways to build

**On a Mac you have** (needs Node.js 22, and Python 3.11 or newer):

```bash
./build-mac.sh                  # both apps, for this Mac's chip
./build-mac.sh --only thinker   # or: --only tex
```

It compiles the backend (several minutes, and the first run installs a lot of Python packages), installs the JavaScript
packages, downloads the LaTeX engine for ThinkerTex, and builds the `.dmg` files.

**On GitHub, with no Mac:** push the repository, then Actions, *Build macOS installers*, *Run workflow*. It builds both chips on
GitHub's Mac machines and attaches the `.dmg` files to the run. If GitHub has renamed the Intel runner label, change
`macos-15-intel` in `.github/workflows/build-mac.yml` to the current Intel Mac label.

## The LaTeX engine

ThinkerTex compiles with the tectonic engine. For macOS, `scripts/fetch-tectonic.js` downloads one pinned release (0.17.0, the
same version as the Windows engine) from the official GitHub page and **refuses the file unless its SHA-256 matches** the
digest GitHub published for it. Nothing is downloaded when `vendor/tectonic/tectonic` already exists. The first compile still
downloads the LaTeX packages it needs (about 40 MB), exactly as on Windows.

## Signing, and the warning macOS shows

With no Apple certificate the apps are signed **ad hoc**. That is required for them to run at all on Apple Silicon, but it is
not a trusted signature, so macOS blocks the first open with "can't be opened because Apple cannot check it" (or says the
app is damaged). To open it anyway:

1. Drag the app to Applications.
2. Right-click it, then Open, then Open again; **or** in Terminal run:
   `xattr -dr com.apple.quarantine /Applications/Thinker.app` (and the same for `ThinkerTex.app`).

To remove the warning for everyone you need a paid Apple Developer ID. Then set these (as environment variables for
`build-mac.sh`, or as repository secrets for the workflow): `CSC_LINK` (the certificate, a `.p12`, base64 for GitHub) and
`CSC_KEY_PASSWORD` to sign; add `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` and `APPLE_TEAM_ID` to notarize as well. The build
picks the signed path automatically when `CSC_LINK` is set.

## What changed in the code for the Mac

- **The backend** is `backend` (no `.exe`) and is found in the app's Resources folder; its executable flag is restored if lost.
  The development fallback uses `venv/bin/python`.
- **The window**: the native window buttons are at the left, so the header leaves 84 px there
  (`data-platform="darwin"`). Windows and Linux are unchanged.
- **The menu**: a Mac app with no menu cannot copy, paste or quit from the keyboard, so there is a small standard menu (the app
  menu, Edit, View, Window). The Window menu has no Close, so Cmd+W keeps closing a tab in ThinkerTex.
- **Closing the last window** keeps the app running, as Mac apps do; the Dock icon brings a window back and the AI backend
  keeps running until you quit (Cmd+Q).
- **Double-clicking a PDF** in Finder opens it in Thinker (`open-file`).
- **The ThinkerTex link** from Thinker (`thinkertex://`) is checked with the system instead of the Windows registry.
- **Keyboard shortcuts** already accepted Cmd as well as Ctrl; nothing needed changing there.

## First-run checklist on a Mac

1. Open Thinker; the window appears at once and the logo clears the red/yellow/green buttons.
2. Copy and paste in the chat box and in a note work (Cmd+C / Cmd+V).
3. Open a PDF; double-click a PDF in Finder with Thinker as its viewer.
4. Ask a question: this proves the backend started from inside the app.
5. Close the window, click the Dock icon: a window returns and the AI still answers.
6. ThinkerTex: new project, compile (after the one-time setup), Cmd+W closes a tab, **Cmd+Z undoes in the code editor**
   (the Edit menu's Undo and the editor's own undo both exist; if one does nothing, tell me which).
7. Settings, Appearance: every theme applies. The red/yellow/green buttons stay as macOS draws them.
8. In Thinker, the screen-snip tool will ask for Screen Recording permission the first time (System Settings, Privacy).

## Not covered

- The Python backend is large (it contains torch and sentence-transformers), so the Thinker `.dmg` will be several hundred MB.
- Intel and Apple Silicon need separate builds, as above; there is no universal installer.
- Automatic updates are not set up for either platform.
