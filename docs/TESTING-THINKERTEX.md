# Testing ThinkerTex: tabs, Ask AI layout, settings, Overleaf import

Run it from source: `npm run start:tex`. (Close the installed ThinkerTex first; two copies share one data folder.)

## Tabs
1. The first tab is **Projects**. Click **Open** on a project: it opens in its **own tab**.
2. Open a second project: you now have two tabs. Switch between them; each keeps its own code, preview and chat.
3. **Ctrl+W** closes the current project tab (middle-click or the X also work). **Ctrl+Tab** cycles tabs.
4. The **+** button opens the Projects tab with the New project form.
5. Quit and start again: the projects that were open come back, each loading when you first click its tab.
   (Settings, General, "Reopen my projects…" turns this off.)

## Ask AI next to code and preview
- A project shows **Ask AI | code | preview** side by side. The **Files / Ask AI / Preview** switch in the top bar shows or
  hides each one; the code is always there. Drag the thin lines between panes to resize. Your choice is remembered.
- With no model yet, the chat shows **Connect an AI model**, which opens Settings on the AI model page.
- Ask for a section. The proposed change appears as a diff in the chat; **Apply** puts it in the code and the preview recompiles.

## Settings (the gear, top right)
- **General:** light or dark, reopen projects, reset preferences.
- **Editor:** code size (changes the open editors at once), wrap long lines, compile as I type.
- **LaTeX engine:** says whether the one-time package download (about 40 MB) is done; **Set up now** runs it.
- **AI model:** Gemini key, or any OpenAI-compatible address (a local model works). Saving updates the chat panel.
- **Overleaf:** how the import works, and **Sign out of Overleaf**.

## Overleaf import
Two ways, both on the Projects tab.
- **Open a .zip:** in Overleaf use Menu, Download, Source, then pick that zip. No sign-in needed. Works offline.
- **Import from Overleaf:** paste `https://www.overleaf.com/project/<id>`. A window opens on Overleaf; sign in there
  yourself. When the source zip has downloaded, the window closes and the project opens in a new tab as a **separate
  local copy**. Your Overleaf project is not changed.
  - Check: the project's files match what Overleaf shows; compile it.
  - A link that is not on overleaf.com is refused before any window opens.
  - Read-only share links (`overleaf.com/read/...`) open the page; use Menu, Download, Source inside that window.
  - Not covered: self-hosted Overleaf servers, and zips over 600 MB.

## Automated tests
`node --test` runs the zip reader (path-escape, password, damaged-file and zip-bomb cases), the import handler,
the Overleaf link parser and the preferences.
