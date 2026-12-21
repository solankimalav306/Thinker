// Two small drop-down menus keep the reader toolbar short: Mark up (pens, highlighters, eraser, sticky notes,
// screenshot) and Page layout. The buttons inside keep their own ids and behaviour; this only shows and hides
// them, and lets the menu button show which tool or layout is on.

function setup({ trigger, menu, current }) {
  if (!trigger || !menu) return;
  const icon = trigger.querySelector("i:not(.caret)");

  const close = () => { menu.hidden = true; trigger.setAttribute("aria-expanded", "false"); };
  const open = () => {
    menu.hidden = false;
    trigger.setAttribute("aria-expanded", "true");
    // fixed, so the scrolling toolbar never clips it
    const r = trigger.getBoundingClientRect();
    menu.style.top = `${Math.round(r.bottom + 4)}px`;
    menu.style.left = `${Math.max(4, Math.min(Math.round(r.left), window.innerWidth - menu.offsetWidth - 4))}px`;
  };
  trigger.addEventListener("click", () => (menu.hidden ? open() : close()));
  menu.addEventListener("click", (event) => { if (event.target.closest("button")) close(); });
  document.addEventListener("mousedown", (event) => { if (!menu.hidden && !menu.contains(event.target) && !trigger.contains(event.target)) close(); }, true);
  document.addEventListener("keydown", (event) => { if (event.key === "Escape" && !menu.hidden) { close(); trigger.focus(); } });
  window.addEventListener("resize", close);

  // the menu button shows the tool or layout that is on
  const refresh = () => {
    const on = current(menu);
    trigger.classList.toggle("active", Boolean(on && on.classList.contains("tool-btn")));
    const source = on?.querySelector("i");
    if (source && icon) icon.className = source.className;
  };
  new MutationObserver(refresh).observe(menu, { attributes: true, subtree: true, attributeFilter: ["class", "style"] });
  refresh();
}

export function initToolbarMenus() {
  setup({
    trigger: document.getElementById("marks-menu-btn"),
    menu: document.getElementById("marks-menu"),
    current: (menu) => menu.querySelector(".tool-btn.active")
  });
  setup({
    trigger: document.getElementById("layout-menu-btn"),
    menu: document.getElementById("layout-menu"),
    current: (menu) => menu.querySelector(".mode-btn.active")
  });
}
