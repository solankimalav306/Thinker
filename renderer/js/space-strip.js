// The Thinkspace strip: a Thinkspace is the Reader with several PDFs, so this thin bar sits above the page and
// lists them. Click one to read it; the chat on the right can answer from this PDF or from all of them.
// Removing a PDF here only takes it out of the Thinkspace; the file is never deleted.

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function iconButton(icon, title, onClick, label = "") {
  const b = el("button", label ? "btn" : "btn icon-btn");
  b.type = "button";
  b.title = title;
  b.setAttribute("aria-label", title);
  b.append(el("i", `fa-solid ${icon}`));
  if (label) b.append(document.createTextNode(` ${label}`));
  b.addEventListener("click", onClick);
  return b;
}

export function createSpaceStrip({ root, api = window.electronAPI, openPdf, openProject, newProject, setStatus, onLeave, onChanged, getActivePath }) {
  let space = null;
  let menu = null;

  const closeMenu = () => { menu?.remove(); menu = null; };
  document.addEventListener("mousedown", (e) => { if (menu && !menu.contains(e.target) && !e.target.closest?.(".space-strip-more")) closeMenu(); }, true);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeMenu(); });

  async function reload() {
    if (!space) return;
    const fresh = await api.getWorkspace(space.id);
    if (!fresh) { hide(); onLeave?.(); return; }
    space = fresh;
    render();
    onChanged?.(space);
  }

  async function addFiles(paths) {
    if (!space || !paths?.length) return;
    const result = await api.addWorkspaceDocuments(space.id, paths);
    const bits = [];
    if (result.added.length) bits.push(`Added ${result.added.length} PDF${result.added.length === 1 ? "" : "s"}.`);
    const dup = result.skipped.filter((s) => s.reason === "already-there").length;
    const bad = result.skipped.filter((s) => s.reason === "not-pdf").length;
    if (dup) bits.push(`${dup} already there.`);
    if (bad) bits.push(`${bad} ${bad === 1 ? "is" : "are"} not a PDF.`);
    setStatus(bits.join(" ") || "Nothing to add.");
    await reload();
    const first = space.documents.find((d) => d.id === result.added[0]);
    if (first?.path) openPdf(first.path);
  }

  function rename(nameBox) {
    const input = el("input", "space-strip-name-input");
    input.type = "text";
    input.value = space.name;
    input.maxLength = 80;
    input.setAttribute("aria-label", "Thinkspace name");
    nameBox.replaceWith(input);
    input.focus();
    input.select();
    let done = false;
    const finish = async (save) => {
      if (done) return;
      done = true;
      const value = input.value.trim() || space.name;
      if (save && value !== space.name) {
        await api.updateWorkspace(space.id, { name: value });
        space.name = value;
        setStatus("Thinkspace renamed.");
        onChanged?.(space);
      }
      render();
    };
    input.addEventListener("blur", () => finish(true));
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") finish(true); if (e.key === "Escape") finish(false); });
  }

  function openMenu(anchor, nameBox) {
    closeMenu();
    menu = el("div", "space-strip-menu");
    menu.setAttribute("role", "menu");
    const item = (icon, label, run, danger = false) => {
      const b = el("button", `space-strip-menu-item${danger ? " danger" : ""}`);
      b.type = "button";
      b.append(el("i", `fa-solid ${icon}`), document.createTextNode(` ${label}`));
      b.addEventListener("click", () => { closeMenu(); run(); });
      menu.append(b);
    };
    item("fa-pen", "Rename this Thinkspace", () => rename(nameBox));
    item("fa-folder-open", "Add every PDF in a folder…", async () => addFiles(await api.pickPdfFolder()));
    const projects = space.projects || [];
    if (projects.length) projects.forEach((p) => item("fa-pen-nib", `Open “${p.name}” in ThinkerTex`, () => openProject?.(p.id)));
    else item("fa-pen-nib", "Write about these in ThinkerTex", () => newProject?.(space.id));
    item("fa-right-from-bracket", "Leave this Thinkspace", () => { hide(); onLeave?.(); });
    let armed = false;
    const del = el("button", "space-strip-menu-item danger");
    del.type = "button";
    del.append(el("i", "fa-solid fa-trash"), document.createTextNode(" Delete this Thinkspace"));
    del.addEventListener("click", async () => {
      if (!armed) { armed = true; del.lastChild.textContent = " Click again: your PDFs are not deleted"; return; }
      closeMenu();
      await api.deleteWorkspace(space.id);
      setStatus("Thinkspace deleted. Your PDFs and files were not touched.");
      hide();
      onLeave?.({ deleted: true });
    });
    menu.append(del);
    document.body.append(menu);
    const r = anchor.getBoundingClientRect();
    menu.style.top = `${Math.round(r.bottom + 4)}px`;
    menu.style.right = `${Math.max(4, Math.round(window.innerWidth - r.right))}px`;
  }

  function render() {
    root.textContent = "";
    if (!space) { root.hidden = true; return; }
    root.hidden = false;
    const icon = el("i", "fa-solid fa-layer-group space-strip-icon");
    const nameBox = el("button", "space-strip-name", space.name);
    nameBox.type = "button";
    nameBox.title = "Rename this Thinkspace";
    nameBox.addEventListener("click", () => rename(nameBox));

    const chips = el("div", "space-strip-docs");
    chips.setAttribute("role", "list");
    const active = getActivePath?.();
    for (const doc of space.documents) {
      const chip = el("div", `space-chip${doc.path && doc.path === active ? " active" : ""}${doc.path ? "" : " missing"}`);
      chip.setAttribute("role", "listitem");
      const open = el("button", "space-chip-open", doc.title.replace(/\.pdf$/i, ""));
      open.type = "button";
      open.title = doc.path ? `Read ${doc.title}` : "File not found";
      open.disabled = !doc.path;
      open.addEventListener("click", () => openPdf(doc.path));
      const remove = el("button", "space-chip-remove");
      remove.type = "button";
      remove.title = `Remove ${doc.title} from this Thinkspace (the file is not deleted)`;
      remove.setAttribute("aria-label", remove.title);
      remove.append(el("i", "fa-solid fa-xmark"));
      remove.addEventListener("click", async () => {
        await api.removeWorkspaceDocument(space.id, doc.id);
        setStatus(`${doc.title} removed from this Thinkspace. The file was not deleted.`);
        await reload();
      });
      chip.append(open, remove);
      chips.append(chip);
    }
    const add = iconButton("fa-plus", "Add PDFs to this Thinkspace (or drop them here)", async () => addFiles(await api.pickPdfs()), "Add PDFs");
    const more = iconButton("fa-ellipsis", "More for this Thinkspace", () => openMenu(more, nameBox));
    more.classList.add("space-strip-more");
    more.setAttribute("aria-haspopup", "menu");
    root.append(icon, nameBox, chips, add, more);
  }

  // drop PDFs onto the strip
  root.addEventListener("dragover", (e) => { if (space && Array.from(e.dataTransfer?.types || []).includes("Files")) { e.preventDefault(); root.classList.add("dropping"); } });
  root.addEventListener("dragleave", (e) => { if (!root.contains(e.relatedTarget)) root.classList.remove("dropping"); });
  root.addEventListener("drop", async (e) => {
    root.classList.remove("dropping");
    const files = Array.from(e.dataTransfer?.files || []);
    if (!space || !files.length) return;
    e.preventDefault();
    e.stopPropagation(); // the window-level drop would open them instead
    await addFiles(files.map((f) => api.getPathForFile(f)).filter(Boolean));
  });

  function show(next) { space = next; render(); }
  function hide() { space = null; closeMenu(); render(); }

  return { show, hide, reload, addFiles, refresh: render, current: () => space };
}
