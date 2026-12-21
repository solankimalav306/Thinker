// Thinkspaces: the list, the Home row, and the start page of an empty Thinkspace.
// A Thinkspace is the Reader with several PDFs: once it holds a PDF, opening it goes to the Reader with a strip of
// its PDFs on top (see space-strip.js). Removing things from it never deletes files.
import { timeAgo } from "./chat-groups.js";

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(label, className, icon, onClick, title) {
  const b = el("button", className);
  b.type = "button";
  if (icon) {
    const i = el("i", `fa-solid ${icon}`);
    b.append(i, document.createTextNode(` ${label}`));
  } else {
    b.textContent = label;
  }
  if (title) { b.title = title; b.setAttribute("aria-label", title); }
  b.addEventListener("click", onClick);
  return b;
}

function countLabel(space) {
  const docs = space.documentCount ?? space.documents?.length ?? 0;
  return `${docs} PDF${docs === 1 ? "" : "s"}`;
}

export function createSpaces({ container, homeRow, api = window.electronAPI, enter, setStatus, go, onItem = () => {} }) {
  let currentId = null;
  let armedDelete = false;

  async function refreshHome() {
    if (!homeRow) return;
    const spaces = await api.listWorkspaces();
    homeRow.textContent = "";
    const head = el("div", "card-head");
    head.append(el("h3", "", "Your Thinkspaces"));
    const actions = el("div", "home-row-actions");
    actions.append(button("New", "btn", "fa-plus", () => createAndOpen(), "Create a new Thinkspace"));
    if (spaces.length) actions.append(button("See all", "btn", "", () => showList(), "See all Thinkspaces"));
    head.append(actions);
    homeRow.append(head);

    if (!spaces.length) {
      const empty = el("p", "space-empty-line", "A Thinkspace keeps related PDFs together so you can ask across all of them. Make one for a paper, a course or a case.");
      homeRow.append(empty);
      return;
    }
    const grid = el("div", "space-grid compact");
    spaces.slice(0, 3).forEach((space) => grid.append(card(space)));
    homeRow.append(grid);
  }

  function card(space) {
    const c = el("button", "space-card");
    c.type = "button";
    const text = el("span", "space-card-text");
    text.append(el("strong", "", space.name), el("span", "", countLabel(space)));
    if (space.lastOpenedAt || space.updatedAt) text.append(el("small", "", timeAgo(space.lastOpenedAt || space.updatedAt)));
    c.append(text);
    c.addEventListener("click", () => showDetail(space.id));
    return c;
  }

  async function createAndOpen() {
    const space = await api.createWorkspace({ name: "Untitled Thinkspace" });
    setStatus("Thinkspace created. Add some PDFs.");
    await showDetail(space.id, { rename: true });
  }

  // ---- the list --------------------------------------------------------------------------------
  async function showList() {
    currentId = null;
    go();
    onItem({ kind: "space", id: null });
    const spaces = await api.listWorkspaces();
    container.textContent = "";
    const page = el("div", "space-page");
    const head = el("header", "space-head");
    const title = el("div");
    title.append(el("p", "home-eyebrow", "Projects"), el("h1", "space-title", "Thinkspaces"),
      el("p", "space-sub", "A Thinkspace is the Reader with several PDFs: read one, and ask the chat about this PDF or all of them."));
    head.append(title, button("New Thinkspace", "btn primary lg", "fa-plus", () => createAndOpen()));
    page.append(head);

    if (!spaces.length) {
      const empty = el("div", "space-empty");
      empty.append(el("i", "fa-solid fa-layer-group"), el("h3", "", "No Thinkspaces yet"),
        el("p", "", "Make one for a paper, a course or a case, then drop the PDFs you read for it."));
      empty.append(button("Create your first Thinkspace", "btn primary", "fa-plus", () => createAndOpen()));
      page.append(empty);
    } else {
      const grid = el("div", "space-grid");
      spaces.forEach((space) => grid.append(card(space)));
      page.append(grid);
    }
    container.append(page);
  }

  // ---- one Thinkspace --------------------------------------------------------------------------
  // With PDFs in it, a Thinkspace is the Reader (the app does that); only an empty one shows this start page.
  async function showDetail(id, options = {}) {
    currentId = id;
    armedDelete = false;
    const space = await api.getWorkspace(id);
    if (!space) {
      setStatus("That Thinkspace is gone.");
      return showList();
    }
    api.markWorkspaceOpened(id);
    if (space.documents.some((d) => d.path)) {
      onItem({ kind: "space", id: null });
      return enter(space);
    }
    go();
    onItem({ kind: "space", id: null });
    container.textContent = "";
    const page = el("div", "space-page");
    page.append(button("All Thinkspaces", "btn space-back", "fa-chevron-left", () => showList()));

    const head = el("header", "space-head");
    const name = el("input", "space-name-input");
    name.type = "text";
    name.value = space.name;
    name.maxLength = 80;
    name.setAttribute("aria-label", "Thinkspace name");
    const saveName = async () => {
      const value = name.value.trim() || "Untitled Thinkspace";
      if (value !== space.name) {
        await api.updateWorkspace(id, { name: value });
        space.name = value;
        setStatus("Thinkspace renamed.");
      }
      name.value = value;
    };
    name.addEventListener("blur", saveName);
    name.addEventListener("keydown", (e) => { if (e.key === "Enter") name.blur(); if (e.key === "Escape") { name.value = space.name; name.blur(); } });
    head.append(name);
    page.append(head);

    const drop = el("div", "space-drop");
    drop.append(el("i", "fa-solid fa-file-circle-plus"), el("h3", "", "Drop PDFs here"), el("p", "", "Or choose them. They stay where they are; a Thinkspace only remembers which ones belong together."));
    const actions = el("div", "space-actions");
    actions.append(
      button("Add PDFs", "btn primary", "fa-file-circle-plus", async () => addFiles(await api.pickPdfs())),
      button("Open a folder", "btn", "fa-folder-open", async () => addFiles(await api.pickPdfFolder()), "Add every PDF in a folder")
    );
    drop.append(actions);
    page.append(drop);

    const danger = el("div", "space-danger");
    const del = el("button", "btn danger-link");
    del.type = "button";
    del.textContent = "Delete this Thinkspace";
    del.addEventListener("click", async () => {
      if (!armedDelete) {
        armedDelete = true;
        del.textContent = "Click again to delete (your PDFs and files are not deleted)";
        del.classList.add("armed");
        setTimeout(() => { armedDelete = false; del.textContent = "Delete this Thinkspace"; del.classList.remove("armed"); }, 5000);
        return;
      }
      await api.deleteWorkspace(id);
      setStatus("Thinkspace deleted. Your PDFs and files were not touched.");
      showList();
    });
    danger.append(del);
    page.append(danger);

    // drop PDFs onto the page
    page.addEventListener("dragover", (e) => {
      if (Array.from(e.dataTransfer?.types || []).includes("Files")) { e.preventDefault(); page.classList.add("dropping"); }
    });
    page.addEventListener("dragleave", (e) => { if (!page.contains(e.relatedTarget)) page.classList.remove("dropping"); });
    page.addEventListener("drop", async (e) => {
      page.classList.remove("dropping");
      const files = Array.from(e.dataTransfer?.files || []);
      if (!files.length) return;
      e.preventDefault();
      e.stopPropagation(); // the window-level drop would open them instead
      await addFiles(files.map((f) => api.getPathForFile(f)).filter(Boolean));
    });

    container.append(page);
    if (options.rename) { name.focus(); name.select(); }
  }

  async function addFiles(paths) {
    if (!paths?.length) return;
    const result = await api.addWorkspaceDocuments(currentId, paths);
    const bits = [];
    if (result.added.length) bits.push(`Added ${result.added.length} PDF${result.added.length === 1 ? "" : "s"}.`);
    const bad = result.skipped.filter((s) => s.reason === "not-pdf").length;
    const gone = result.skipped.filter((s) => s.reason === "missing").length;
    if (bad) bits.push(`${bad} ${bad === 1 ? "is" : "are"} not a PDF.`);
    if (gone) bits.push(`${gone} could not be found.`);
    setStatus(bits.join(" ") || "Nothing to add.");
    await showDetail(currentId);
  }

  return { refreshHome, showList, showDetail, getCurrent: () => currentId };
}
