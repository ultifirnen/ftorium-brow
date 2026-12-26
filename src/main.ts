import { language, t } from "./i18n";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { mountHistory, recordSearch, recordVisit } from "./history";
import { hostOf, isPinned, loadPins, renderPinned, togglePin } from "./pinned";
import { applyAppearance, getSettings, motionEnabled, mountSettings, searchUrl } from "./settings";
import { renderStart } from "./startpage";
import { mountPasswords } from "./passwords";
import { mountWelcome } from "./welcome";

interface PageState {
  tabId: number;
  url: string;
  title: string;
  loading: boolean;
  canBack: boolean;
  canForward: boolean;
}

type Internal = "settings" | "history" | "welcome";

interface Tab {
  id: number;
  url: string;
  title: string;
  loading: boolean;
  canBack: boolean;
  canForward: boolean;
  hasPage: boolean;
  internal: Internal | null;
  logged: string;
  favicon?: string;
}

const INTERNAL_URL: Record<Internal, string> = {
  settings: "ftorium:settings",
  history: "ftorium:history",
  welcome: "ftorium:welcome",
};
const INTERNAL_TITLE: Record<Internal, string> = {
  settings: "Settings",
  history: "History",
  welcome: "Welcome",
};
const LOCAL_PATTERN = /^(localhost|(\d{1,3}\.){3}\d{1,3})(:\d+)?([/?#]\S*)?$/i;
const HOST_PATTERN = /^(localhost|(\d{1,3}\.){3}\d{1,3}|([a-z0-9-]+\.)+[a-z]{2,})(:\d+)?([/?#]\S*)?$/i;
const RELOAD_ICON = '<path d="M13 8a5 5 0 1 1-1.5-3.5" /><path d="M13 2.5V5h-2.5" />';
const STOP_ICON = '<path d="m4 4 8 8M12 4l-8 8" />';
const CLOSE_ICON = '<svg viewBox="0 0 12 12"><path d="M3 3 9 9M9 3 3 9" /></svg>';

applyAppearance();

const address = document.getElementById("address") as HTMLInputElement;
const siteBtn = document.getElementById("site-btn") as HTMLButtonElement;
const popover = document.getElementById("site-popover") as HTMLElement;
const viewport = document.getElementById("viewport") as HTMLElement;
const elementTile = document.getElementById("element-tile") as HTMLButtonElement;
const panel = document.getElementById("element-panel") as HTMLElement;
const panelClose = document.getElementById("panel-close") as HTMLButtonElement;
const backBtn = document.getElementById("nav-back") as HTMLButtonElement;
const forwardBtn = document.getElementById("nav-forward") as HTMLButtonElement;
const reloadBtn = document.getElementById("nav-reload") as HTMLButtonElement;
const reloadIcon = reloadBtn.querySelector("svg") as SVGElement;
const tabsEl = document.querySelector(".tabs") as HTMLElement;
const newTabBtn = document.getElementById("new-tab") as HTMLButtonElement;
const pinBtn = document.getElementById("bookmark") as HTMLButtonElement;
const historyBtn = document.getElementById("history-btn") as HTMLButtonElement;
const settingsBtn = document.getElementById("settings-btn") as HTMLButtonElement;
const pinnedEl = document.getElementById("pinned") as HTMLElement;
const settingsView = document.getElementById("settings-view") as HTMLElement;
const historyView = document.getElementById("history-view") as HTMLElement;
const panelBody = document.getElementById("panel-body") as HTMLElement;
const welcomeView = document.getElementById("welcome-view") as HTMLElement;

const tabs: Tab[] = [];
const shownIcons = new WeakMap<HTMLElement, string>();
const tabEls = new Map<number, HTMLElement>();
let activeId = 0;
let nextId = 1;
let ready = false;

function call(command: string, args?: Record<string, unknown>): void {
  invoke(command, args).catch(console.error);
}

function isWeb(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

function createTab(internal: Internal | null = null): Tab {
  const tab: Tab = {
    id: nextId,
    url: internal ? INTERNAL_URL[internal] : "",
    title: internal ? INTERNAL_TITLE[internal] : "",
    loading: false,
    canBack: false,
    canForward: false,
    hasPage: false,
    internal,
    logged: "",
  };
  nextId += 1;
  tabs.push(tab);
  return tab;
}

function activeTab(): Tab {
  return tabs.find((tab) => tab.id === activeId) as Tab;
}

function buildTab(id: number): HTMLElement {
  const el = document.createElement("div");
  el.className = "tab";
  el.dataset.id = String(id);
  const icon = document.createElement("span");
  icon.className = "tab-icon";
  icon.setAttribute("aria-hidden", "true");
  const title = document.createElement("span");
  title.className = "tab-title";
  const close = document.createElement("button");
  close.className = "tab-close";
  close.setAttribute("aria-label", t("Close tab"));
  close.innerHTML = CLOSE_ICON;
  el.append(icon, title, close);
  tabsEl.append(el);
  tabEls.set(id, el);
  return el;
}

function renderTab(tab: Tab): void {
  const el = tabEls.get(tab.id) ?? buildTab(tab.id);
  el.classList.toggle("active", tab.id === activeId);
  el.classList.toggle("loading", tab.loading);
  const title = el.querySelector<HTMLElement>(".tab-title")!;
  const text = tab.internal ? t(INTERNAL_TITLE[tab.internal]) : tab.title || tab.url || t("New tab");
  if (title.textContent !== text) title.textContent = el.title = text;

  const icon = el.querySelector<HTMLElement>(".tab-icon")!;
  const key = tab.favicon ?? tab.internal ?? (tab.url ? hostOf(tab.url) : "home");
  if (shownIcons.get(icon) === key) return;
  shownIcons.set(icon, key);
  if (tab.favicon) {
    const img = new Image(16, 16);
    img.draggable = false;
    img.alt = "";
    img.src = tab.favicon;
    icon.replaceChildren(img);
  } else if (tab.internal === "settings" || tab.internal === "history") {
    const source = tab.internal === "settings" ? settingsBtn : historyBtn;
    icon.replaceChildren(source.querySelector("svg")!.cloneNode(true));
  } else {
    icon.textContent = tab.url && !tab.internal ? key.replace(/^www\./, "").charAt(0).toUpperCase() : "F";
  }
}

function revealActive(): void {
  tabEls.get(activeId)?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "auto" });
}

void listen<{ tabId: number; url: string; png: string }>("tab-icon", ({ payload }) => {
  const tab = tabs.find(item => item.id === payload.tabId);
  if (!tab || tab.url !== payload.url) return;
  tab.favicon = "data:image/png;base64," + payload.png;
  renderTab(tab);
  if (isPinned(tab.url)) refreshPins();
});

function renderPin(): void {
  const tab = activeTab();
  const web = tab.hasPage && isWeb(tab.url);
  const on = web && isPinned(tab.url);
  pinBtn.disabled = !web;
  pinBtn.classList.toggle("on", on);
  pinBtn.setAttribute("aria-label", on ? t("Unpin page") : t("Pin page"));
}

function renderChrome(forceAddress = false): void {
  const tab = activeTab();
  viewport.dataset.view = tab.internal ?? "home";
  backBtn.disabled = !tab.canBack;
  forwardBtn.disabled = !tab.canForward;
  siteBtn.disabled = !isWeb(tab.url);
  siteBtn.classList.toggle("insecure", /^http:/i.test(tab.url));
  reloadBtn.disabled = !tab.hasPage;
  const action = tab.loading ? "stop" : "reload";
  if (reloadBtn.dataset.action !== action) {
    reloadBtn.dataset.action = action;
    reloadIcon.innerHTML = tab.loading ? STOP_ICON : RELOAD_ICON;
  }
  reloadBtn.setAttribute("aria-label", tab.loading ? t("Stop") : t("Reload"));
  if (forceAddress || document.activeElement !== address) {
    address.value = tab.url;
  }
  renderPin();
}

function activate(id: number): void {
  passwords.close();
  showPermissions(false);
  tabEls.get(activeId)?.classList.remove("active");
  activeId = id;
  call("show_tab", { tabId: id });
  renderTab(activeTab());
  revealActive();
  renderChrome(true);
}

function removeTabElement(el: HTMLElement): void {
  if (!motionEnabled()) {
    el.remove();
    return;
  }
  const rect = el.getBoundingClientRect();
  const strip = tabsEl.getBoundingClientRect();
  if (rect.right <= strip.left || rect.left >= strip.right) {
    el.remove();
    return;
  }

  // Keep the scroll position under user control when the tab strip overflows.
  const neighbors = tabsEl.scrollWidth > tabsEl.clientWidth
    ? []
    : Array.from(tabEls.values())
        .filter(tab => tab !== el)
        .map(tab => ({ tab, left: tab.offsetLeft }));

  // Free the slot immediately. Only the fading image stays at the old position.
  el.inert = true;
  el.classList.add("tab-exit");
  el.style.left = `${rect.left}px`;
  el.style.top = `${rect.top}px`;
  el.style.width = `${rect.width}px`;
  el.style.clipPath = `inset(0 ${Math.max(0, rect.right - strip.right)}px 0 ${Math.max(0, strip.left - rect.left)}px)`;
  document.body.append(el);
  const shifts = neighbors.map(({ tab, left }) => ({ tab, dx: left - tab.offsetLeft }));
  for (const { tab, dx } of shifts) {
    if (Math.abs(dx) < 1) continue;
    tab.animate([{ translate: `${dx}px` }, { translate: "0px" }], {
      duration: 180, easing: "cubic-bezier(0.2, 0.75, 0.25, 1)",
    });
  }
  const cleanup = (event: AnimationEvent) => {
    if (event.animationName === "tab-exit") el.remove();
  };
  el.addEventListener("animationend", cleanup);
  el.addEventListener("animationcancel", cleanup);
  window.setTimeout(() => el.remove(), 160);
}

function closeTab(id: number): void {
  const index = tabs.findIndex((tab) => tab.id === id);
  if (index === -1) {
    return;
  }
  tabs.splice(index, 1);
  const el = tabEls.get(id);
  if (el) removeTabElement(el);
  tabEls.delete(id);
  call("close_tab", { tabId: id });
  if (tabs.length === 0) {
    activate(createTab().id);
    return;
  }
  if (id === activeId) {
    activate(tabs[Math.min(index, tabs.length - 1)].id);
    return;
  }
}

function resolveInput(raw: string): { url: string; query: string | null } | null {
  const text = raw.trim();
  if (text === "") {
    return null;
  }
  if (/^https?:\/\//i.test(text)) {
    try {
      return { url: new URL(text).href, query: null };
    } catch {
      return null;
    }
  }
  if (LOCAL_PATTERN.test(text)) {
    return { url: `http://${text}`, query: null };
  }
  if (HOST_PATTERN.test(text)) {
    return { url: `https://${text}`, query: null };
  }
  return { url: searchUrl(text), query: text };
}

async function go(raw: string): Promise<void> {
  const target = resolveInput(raw);
  if (target === null) {
    return;
  }
  if (target.query !== null && getSettings().saveHistory) {
    recordSearch(target.query);
  }
  const tab = activeTab();
  passwords.close();
  showPermissions(false);
  tab.internal = null;
  if (tab.favicon && hostOf(tab.url) !== hostOf(target.url)) tab.favicon = undefined;
  tab.url = target.url;
  tab.title = "";
  tab.hasPage = true;
  tab.loading = true;
  renderTab(tab);
  renderChrome(true);
  address.blur();
  try {
    await invoke("open_page", { tabId: tab.id, url: target.url });
  } catch (error) {
    console.error(error);
    tab.loading = false;
    if (tabEls.has(tab.id)) renderTab(tab);
    renderChrome();
  }
}

function openUrl(url: string, newTab: boolean): void {
  if (newTab) {
    activate(createTab().id);
  }
  void go(url);
}

function newTab(): void {
  activate(createTab().id);
  const settings = getSettings();
  if (settings.newTabPage === "homepage" && settings.homepage !== "") {
    void go(settings.homepage);
    return;
  }
  address.focus();
}

function openInternal(kind: Internal): void {
  if (kind === "welcome") window.dispatchEvent(new Event("ftorium:welcome"));
  const existing = tabs.find((tab) => tab.internal === kind);
  activate(existing ? existing.id : createTab(kind).id);
  if (kind === "history") {
    void refreshHistory();
  }
}

function finishWelcome(): void {
  const tab = tabs.find((item) => item.internal === "welcome");
  if (tab) {
    closeTab(tab.id);
  }
}

function refreshPins(): void {
  renderPinned(pinnedEl, {
    open: openUrl,
    changed: refreshPins,
    icon: url => tabs.find(tab => tab.url === url && tab.favicon)?.favicon,
  });
  renderPin();
}

function setPanel(open: boolean): void {
  viewport.classList.toggle("panel-open", open);
  elementTile.classList.toggle("active", open);
  elementTile.setAttribute("aria-expanded", String(open));
  panel.setAttribute("aria-hidden", String(!open));
  if (open) {
    showPermissions(false);
  }
}

void listen<PageState>("page-state", (event) => {
  const state = event.payload;
  const tab = tabs.find((item) => item.id === state.tabId);
  if (!tab) {
    return;
  }
  if (!isWeb(state.url)) return;
  if (tab.id === activeId && (state.url !== tab.url || (state.loading && !tab.loading))) {
    passwords.close();
    showPermissions(false);
  }
  if (tab.favicon && new URL(state.url).origin !== new URL(tab.url).origin) tab.favicon = undefined;
  tab.url = state.url;
  tab.title = state.title;
  tab.loading = state.loading;
  tab.canBack = state.canBack;
  tab.canForward = state.canForward;
  tab.hasPage = true;
  if (!state.loading && isWeb(state.url) && state.url !== tab.logged) {
    tab.logged = state.url;
    if (getSettings().saveHistory) {
      recordVisit(state.url, state.title);
    }
  }
  renderTab(tab);
  if (tab.id === activeId) {
    renderChrome();
  }
});

window.addEventListener("ftorium:open", (event) => {
  const kind = (event as CustomEvent<string>).detail;
  if (kind === "history" || kind === "settings" || kind === "welcome") {
    openInternal(kind);
  }
});

backBtn.addEventListener("click", () => call("go_back", { tabId: activeId }));
forwardBtn.addEventListener("click", () => call("go_forward", { tabId: activeId }));
reloadBtn.addEventListener("click", () => {
  call(activeTab().loading ? "stop" : "reload", { tabId: activeId });
});

newTabBtn.addEventListener("click", newTab);
historyBtn.addEventListener("click", () => openInternal("history"));
settingsBtn.addEventListener("click", () => openInternal("settings"));

pinBtn.addEventListener("click", () => {
  const tab = activeTab();
  if (!tab.hasPage || !isWeb(tab.url)) {
    return;
  }
  togglePin(tab.url, tab.title || hostOf(tab.url));
  refreshPins();
});

for (const strip of [tabsEl, pinnedEl]) {
  strip.addEventListener("wheel", event => {
    if (event.ctrlKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY) || strip.scrollWidth <= strip.clientWidth) return;
    event.preventDefault();
    strip.scrollLeft += event.deltaY * (event.deltaMode === 1 ? 24 : 1);
  }, { passive: false });
}
new ResizeObserver(revealActive).observe(tabsEl);

tabsEl.addEventListener("pointerdown", event => {
  const target = event.target as Element;
  if (event.button !== 0 || event.pointerType !== "mouse" || target.closest(".tab-close")) return;
  const tab = target.closest<HTMLElement>(".tab");
  if (tab && Number(tab.dataset.id) !== activeId) activate(Number(tab.dataset.id));
});

tabsEl.addEventListener("click", (event) => {
  const target = event.target as Element;
  const tabEl = target.closest<HTMLElement>(".tab");
  if (!tabEl) {
    return;
  }
  const id = Number(tabEl.dataset.id);
  if (target.closest(".tab-close")) {
    closeTab(id);
  } else if (id !== activeId) {
    activate(id);
  }
});

tabsEl.addEventListener("auxclick", (event) => {
  if (event.button !== 1) {
    return;
  }
  const tabEl = (event.target as Element).closest<HTMLElement>(".tab");
  if (tabEl) {
    closeTab(Number(tabEl.dataset.id));
  }
});

elementTile.addEventListener("click", () => {
  setPanel(!viewport.classList.contains("panel-open"));
});

panelClose.addEventListener("click", () => setPanel(false));

const groups = Array.from(popover.querySelectorAll<HTMLElement>(".seg"));
const blocks: Record<string, boolean[]> = {};
try {
  const saved = JSON.parse(localStorage.getItem("siteBlocks") ?? "{}");
  for (const [origin, flags] of Object.entries(saved)) {
    if (origin.startsWith("https://") && Array.isArray(flags) && flags.length === groups.length
        && flags.every(value => typeof value === "boolean")) blocks[origin] = flags;
  }
} catch (error) {
  console.error(error);
}
call("set_blocks", { blocks });

const passwords = mountPasswords(activeTab, width => {
  viewport.classList.toggle("permissions-open", width > 0);
  call("site_panel", { width });
}, () => showPermissions(false));

function showPermissions(open: boolean): void {
  if (open) passwords.close();
  if (!open && popover.hidden) return;
  popover.hidden = !open;
  siteBtn.setAttribute("aria-expanded", String(open));
  if (open) {
    const { origin, protocol } = new URL(activeTab().url);
    const secure = protocol === "https:";
    popover.querySelector(".pop-title")!.textContent = origin;
    popover.querySelector(".pop-sub")!.textContent = secure
      ? t("HTTPS · Site permissions") : t("Unencrypted HTTP · Permissions blocked");
    groups.forEach((group, i) => {
      group.querySelectorAll("button").forEach((button, j) => {
        const selected = j === Number(!secure || !!blocks[origin]?.[i]);
        button.disabled = !secure;
        button.classList.toggle("active", selected);
        button.setAttribute("aria-pressed", String(selected));
      });
    });
  }
  viewport.classList.toggle("permissions-open", open);
  call("site_panel", { width: open ? popover.offsetWidth : 0 });
}

siteBtn.addEventListener("click", () => showPermissions(!!popover.hidden));
document.addEventListener("click", (event) => {
  const target = event.target as Node;
  if (!popover.contains(target) && !siteBtn.contains(target)) showPermissions(false);
});
groups.forEach((group, index) => {
  group.querySelectorAll("button").forEach((button, choice) => {
    button.addEventListener("click", () => {
      const { origin } = new URL(activeTab().url);
      blocks[origin] ??= groups.map(() => false);
      blocks[origin][index] = choice === 1;
      call("set_blocks", { blocks });
      showPermissions(true);
      localStorage.setItem("siteBlocks", JSON.stringify(blocks));
    });
  });
});

address.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    void go(address.value);
  }
});

function runShortcut(code: string): boolean {
  switch (code) {
    case "KeyL":
      passwords.close();
      showPermissions(false);
      address.focus();
      address.select();
      break;
    case "KeyT": newTab(); break;
    case "KeyW": closeTab(activeId); break;
    case "KeyH": openInternal("history"); break;
    case "Comma": openInternal("settings"); break;
    default: return false;
  }
  return true;
}

void listen<[number, string]>("browser-shortcut", ({ payload: [id, code] }) => {
  if (id === activeId) runShortcut(code);
});

window.addEventListener("keydown", (event) => {
  if (event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey && runShortcut(event.code)) {
    event.preventDefault();
    return;
  }
  if (event.key === "Escape") {
    if (passwords.visible()) {
      passwords.close();
    } else if (!popover.hidden) {
      showPermissions(false);
    } else if (viewport.classList.contains("panel-open")) {
      setPanel(false);
    } else {
      address.blur();
    }
  }
});

// Keep the original labels of static controls so language switches are reversible.
const labels = Array.from(document.querySelectorAll<HTMLElement>("[aria-label]"),
  el => ({ el, key: el.getAttribute("aria-label")! }));
const permissionLabels = Array.from(popover.querySelectorAll(".perm, .perm span, .perm button"),
  el => ({ node: el.firstChild!, key: el.firstChild!.textContent!.trim() }));
const homeActions = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-shortcut]"), button => {
  const label = button.querySelector("span")!;
  button.addEventListener("click", () => runShortcut(button.dataset.shortcut!));
  return { label, key: label.textContent! };
});
function translateChrome(): void {
  for (const { label, key } of homeActions) label.textContent = t(key);
  for (const { el, key } of labels) el.setAttribute("aria-label", t(key));
  for (const { node, key } of permissionLabels) node.textContent = t(key);
  address.placeholder = t("Search or enter address");
  call("set_language", { russian: language() === "ru" });
  if (ready) {
    for (const tab of tabs) {
      renderTab(tab);
      tabEls.get(tab.id)?.querySelector(".tab-close")?.setAttribute("aria-label", t("Close tab"));
    }
    renderChrome();
    refreshPins();
  }
}
translateChrome();
window.addEventListener("ftorium:language", translateChrome);
mountSettings(settingsView);
mountWelcome(welcomeView, finishWelcome);
renderStart(elementTile, panelBody);
window.addEventListener("ftorium:settings", () => renderStart(elementTile, panelBody));
const refreshHistory = mountHistory(historyView, {
  open: openUrl,
  search: (query, newTab) => openUrl(searchUrl(query), newTab),
});

activate(createTab(getSettings().welcomeDone ? null : "welcome").id);
ready = true;

void loadPins().then(refreshPins);

const startup = getSettings();
if (startup.welcomeDone && startup.startupPage === "homepage" && startup.homepage !== "") {
  void go(startup.homepage);
}
