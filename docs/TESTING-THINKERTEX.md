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

## Insert tools: Markdown to LaTeX, and Draw an equation

Open a project and use the **Insert** button above the editor, at the right of the file tabs.

**Markdown to LaTeX** (local, no AI, nothing leaves the computer)
1. Insert, then Markdown to LaTeX. Paste Markdown, or press Open a .md file. If you had text selected in the editor, it is
   already in the box.
2. The LaTeX it will insert shows below the box as you type. Try headings, **bold**, `code`, lists (nested and numbered),
   a pipe table, a `$$ maths $$` block, a link and a block quote.
3. Choose *Just the content, put at my cursor* or *A full document that replaces this file*. The first one adds any packages
   it needs (booktabs for a table, graphicx for an image, and so on) to the top of the file. The second replaces the file;
   Ctrl+Z brings the old one back.
4. A cursor in the preamble (a new file's cursor is at the very top) is moved into the body, below the title and the
   abstract, so the file still compiles.

**Draw an equation**
1. Insert, then Draw an equation. Draw with the mouse, a pen or a finger. Pen, Eraser, Undo and Clear are under the drawing.
2. Read it sends only the cropped drawing to your AI model and puts the LaTeX in the box, with a live preview. It needs a
   model that can see images (Gemini does). With no model connected the dialog says so and the box still works as a
   LaTeX previewer, so you can type or fix the maths by hand.
3. Choose how it goes in: inside a sentence, on its own line, or as a numbered equation, then Insert.

What I could not check: a real model reading a real drawing. The automated checks use a stand-in model that returns a fixed
answer, so they prove the picture is captured, sent and inserted correctly, not that a model reads handwriting well.
