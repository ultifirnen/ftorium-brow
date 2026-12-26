import { language, languages, t, type Language } from "./i18n";
import { invoke } from "@tauri-apps/api/core";
import { buildPeriodic } from "./periodic";
import { applyTheme } from "./themes";
import { buildEditor, buildGallery } from "./themeui";

export type Theme = "dark" | "light";
export type PageChoice = "start" | "homepage";

export interface Settings {
  language: Language;
  theme: Theme;
  animations: boolean;
  startupPage: PageChoice;
  homepage: string;
  newTabPage: PageChoice;
  searchEngine: string;
  customSearch: string;
  saveHistory: boolean;
  themeElement: number;
  welcomeDone: boolean;
  themeId: string;
}

interface Option {
  value: string;
  label: string;
}

type Control =
  | { kind: "segmented"; key: keyof Settings; options: Option[] }
  | { kind: "select"; key: keyof Settings; options: Option[] }
  | { kind: "toggle"; key: keyof Settings }
  | { kind: "text"; key: keyof Settings; placeholder: string }
  | { kind: "periodic"; key: keyof Settings }
  | { kind: "themes"; key: keyof Settings }
  | { kind: "editor" }
  | { kind: "adblock" }
  | { kind: "button"; label: string; run: () => void };

interface Row {
  category: string;
  label: string;
  description?: string;
  control: Control;
  visible?: (settings: Settings) => boolean;
}

const STORAGE_KEY = "ftorium.settings";
const CHEVRON = '<svg viewBox="0 0 12 12"><path d="m3 4.5 3 3 3-3" /></svg>';

export const ENGINES: Record<string, { name: string; url: string }> = {
  duckduckgo: { name: "DuckDuckGo", url: "https://duckduckgo.com/?q=%s" },
  google: { name: "Google", url: "https://www.google.com/search?q=%s" },
  brave: { name: "Brave Search", url: "https://search.brave.com/search?q=%s" },
  ecosia: { name: "Ecosia", url: "https://www.ecosia.org/search?q=%s" },
  startpage: { name: "Startpage", url: "https://www.startpage.com/do/search?q=%s" },
};

const DEFAULTS: Settings = {
  language: navigator.language.toLowerCase().startsWith("ru") ? "ru" : "en",
  theme: "dark",
  animations: true,
  startupPage: "start",
  homepage: "",
  newTabPage: "start",
  searchEngine: "duckduckgo",
  customSearch: "",
  saveHistory: true,
  themeElement: 9,
  welcomeDone: false,
  themeId: "element",
};

const CATEGORIES = [
  { id: "general", label: "General" },
  { id: "search", label: "Search" },
  { id: "appearance", label: "Appearance" },
  { id: "privacy", label: "Privacy" },
  { id: "adblock", label: "AdBlock" },
];

const ENGINE_OPTIONS: Option[] = [
  ...Object.entries(ENGINES).map(([value, engine]) => ({ value, label: engine.name })),
  { value: "custom", label: "Custom…" },
];

const ROWS: Row[] = [
  {
    category: "general",
    label: "Browser language",
    control: { kind: "segmented", key: "language", options: [...languages] },
  },
  {
    category: "adblock",
    label: "Locally blocked domains",
    description: "Enter one domain or URL per line. Each rule blocks the entire domain and its subdomains. Remove a line to unblock it. The built-in ad and tracker list stays active.",
    control: { kind: "adblock" },
  },
  {
    category: "general",
    label: "On startup",
    description: "Page that opens when ftorium starts.",
    control: {
      kind: "segmented",
      key: "startupPage",
      options: [
        { value: "start", label: "Start page" },
        { value: "homepage", label: "Homepage" },
      ],
    },
  },
  {
    category: "general",
    label: "New tabs open",
    description: "What a fresh tab shows.",
    control: {
      kind: "segmented",
      key: "newTabPage",
      options: [
        { value: "start", label: "Start page" },
        { value: "homepage", label: "Homepage" },
      ],
    },
  },
  {
    category: "general",
    label: "Homepage URL",
    description: "Used on startup and in new tabs when they are set to open the homepage.",
    control: { kind: "text", key: "homepage", placeholder: "https://example.org" },
    visible: (s) => s.startupPage === "homepage" || s.newTabPage === "homepage",
  },
  {
    category: "general",
    label: "Welcome setup",
    description: "Walk through the first-run setup again.",
    control: {
      kind: "button",
      label: "Run again",
      run: () => window.dispatchEvent(new CustomEvent("ftorium:open", { detail: "welcome" })),
    },
  },
  {
    category: "general",
    label: "Restore defaults",
    description: "Reset all settings to their original values.",
    control: { kind: "button", label: "Restore", run: () => resetSettings() },
  },
  {
    category: "search",
    label: "Default search engine",
    description: "Used for text typed in the address bar.",
    control: { kind: "select", key: "searchEngine", options: ENGINE_OPTIONS },
  },
  {
    category: "search",
    label: "Custom search URL",
    description: "Use %s where the search text should go.",
    control: {
      kind: "text",
      key: "customSearch",
      placeholder: "https://example.org/search?q=%s",
    },
    visible: (s) => s.searchEngine === "custom",
  },
  {
    category: "appearance",
    label: "Themes",
    description: "Pick a named theme, the element-based one, or one of your own.",
    control: { kind: "themes", key: "themeId" },
  },
  {
    category: "appearance",
    label: "Mode",
    description: "Light or dark variant of element themes.",
    visible: (s) => s.themeId === "element",
    control: {
      kind: "segmented",
      key: "theme",
      options: [
        { value: "dark", label: "Dark" },
        { value: "light", label: "Light" },
      ],
    },
  },
  {
    category: "appearance",
    label: "Element theme",
    description: "Each element has its own accent, background and surface colors.",
    control: { kind: "periodic", key: "themeElement" },
    visible: (s) => s.themeId === "element",
  },
  {
    category: "appearance",
    label: "Create your own theme",
    description: "Mix colors for every part of the interface with sliders or hex codes.",
    control: { kind: "editor" },
  },
  {
    category: "appearance",
    label: "Animations",
    description: "Transitions for tabs, panels, themes and setup steps.",
    control: { kind: "toggle", key: "animations" },
  },
  {
    category: "privacy",
    label: "Passwords",
    description: "Manage logins in the system keyring.",
    control: {
      kind: "button", label: "Manage passwords",
      run: () => window.dispatchEvent(new Event("ftorium:passwords")),
    },
  },
  {
    category: "privacy",
    label: "Remember browsing history",
    description: "Save visited pages and searches to a text file on this computer.",
    control: { kind: "toggle", key: "saveHistory" },
  },
  {
    category: "privacy",
    label: "Browsing history",
    description: "See the pages you visited and the searches you made.",
    control: {
      kind: "button",
      label: "Show history",
      run: () => window.dispatchEvent(new CustomEvent("ftorium:open", { detail: "history" })),
    },
  },
  {
    category: "privacy",
    label: "Clear browsing history",
    description: "Delete all saved pages and searches.",
    control: {
      kind: "button",
      label: "Clear",
      run: () => {
        void invoke("history_clear");
      },
    },
  },
];

function sanitize(raw: unknown): Settings {
  const out: Settings = { ...DEFAULTS };
  if (typeof raw !== "object" || raw === null) {
    return out;
  }
  const r = raw as Record<string, unknown>;
  if (r.language === "ru" || r.language === "en") out.language = r.language;
  if (r.theme === "dark" || r.theme === "light") {
    out.theme = r.theme;
  }
  if (typeof r.animations === "boolean") {
    out.animations = r.animations;
  }
  if (r.startupPage === "start" || r.startupPage === "homepage") {
    out.startupPage = r.startupPage;
  }
  if (typeof r.homepage === "string") {
    out.homepage = r.homepage;
  }
  if (r.newTabPage === "start" || r.newTabPage === "homepage") {
    out.newTabPage = r.newTabPage;
  }
  if (
    typeof r.searchEngine === "string" &&
    (r.searchEngine === "custom" || Object.keys(ENGINES).includes(r.searchEngine))
  ) {
    out.searchEngine = r.searchEngine;
  }
  if (typeof r.customSearch === "string") {
    out.customSearch = r.customSearch;
  }
  if (typeof r.saveHistory === "boolean") {
    out.saveHistory = r.saveHistory;
  }
  if (
    typeof r.themeElement === "number" &&
    Number.isInteger(r.themeElement) &&
    r.themeElement >= 1 &&
    r.themeElement <= 118
  ) {
    out.themeElement = r.themeElement;
  }
  if (typeof r.welcomeDone === "boolean") {
    out.welcomeDone = r.welcomeDone;
  }
  if (typeof r.themeId === "string" && r.themeId.length > 0 && r.themeId.length <= 60) {
    out.themeId = r.themeId;
  }
  return out;
}

function load(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? sanitize(JSON.parse(raw)) : { ...DEFAULTS };
  } catch {
    return { ...DEFAULTS };
  }
}

function save(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch (error) {
    console.error(error);
  }
}

let current: Settings = load();

export function getSettings(): Settings {
  return current;
}

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

export function motionEnabled(): boolean {
  return current.animations && !reducedMotion.matches;
}

reducedMotion.addEventListener("change", () => {
  document.documentElement.dataset.motion = motionEnabled() ? "full" : "reduced";
});

export function applyAppearance(): void {
  const root = document.documentElement;
  const changed = root.lang !== current.language;
  root.lang = current.language;
  if (changed) window.dispatchEvent(new Event("ftorium:language"));
  root.dataset.motion = motionEnabled() ? "full" : "reduced";
  applyTheme(current);
  window.dispatchEvent(new CustomEvent("ftorium:settings"));
}

export function updateSettings(patch: Record<string, string | boolean | number>): void {
  current = sanitize({ ...current, ...patch });
  save();
  applyAppearance();
}

export function resetSettings(): void {
  current = { ...DEFAULTS };
  save();
  applyAppearance();
}

export function searchUrl(query: string): string {
  const template =
    current.searchEngine === "custom" ? current.customSearch : ENGINES[current.searchEngine]?.url;
  const usable =
    template && /^https?:\/\//i.test(template) && template.includes("%s")
      ? template
      : ENGINES.duckduckgo.url;
  const encoded = encodeURIComponent(query);
  return usable.replace("%s", () => encoded);
}

function domainEditor(): HTMLElement {
  const box = document.createElement("div");
  box.className = "domain-editor";
  const input = document.createElement("textarea");
  input.className = "text-input";
  input.placeholder = "example.org\nads.example.com";
  input.spellcheck = false;
  input.disabled = true;

  const status = document.createElement("div");
  status.className = "row-desc";
  status.setAttribute("role", "status");
  const save = document.createElement("button");
  save.className = "action-btn primary";
  const undo = document.createElement("button");
  undo.className = "action-btn";
  box.append(input, status, undo, save);
  let message = "";
  function translate(): void {
    input.setAttribute("aria-label", t("Locally blocked domains"));
    save.textContent = t("Save list");
    undo.textContent = t("Revert");
    status.textContent = language() === "ru" && message.startsWith("Invalid domain:")
      ? message.replace("Invalid domain:", "Некорректный домен —")
      : t(message);
  }
  window.addEventListener("ftorium:language", translate);

  let saved = "";
  function sync(value: string): void {
    message = value;
    translate();
    save.disabled = undo.disabled = input.disabled || input.value === saved;
  }
  sync("Loading…");
  void invoke<string>("local_domains").then(text => {
    input.value = text;
    saved = input.value;
    input.disabled = false;
    sync("Stored only on this device.");
  }).catch(error => sync(String(error)));

  input.addEventListener("input", () => sync(input.value === saved ? "" : "Unsaved changes"));
  undo.addEventListener("click", () => {
    input.value = saved;
    sync("Changes discarded.");
  });
  save.addEventListener("click", async () => {
    input.disabled = true;
    sync("Applying rules…");
    try {
      const hosts = await invoke<string[]>("save_domains", { input: input.value });
      input.value = saved = hosts.join("\n");
      input.disabled = false;
      sync("List saved. Reload open pages to refresh their content.");
    } catch (error) {
      input.disabled = false;
      sync(String(error));
    }
  });
  return box;
}

export function mountSettings(root: HTMLElement): void {
  let category = CATEGORIES[0].id;
  let domains: HTMLElement | undefined;

  const nav = document.createElement("nav");
  nav.className = "settings-nav";

  const body = document.createElement("div");
  body.className = "settings-body";

  const main = document.createElement("div");
  main.className = "settings-main";

  const heading = document.createElement("h1");
  heading.className = "page-heading";
  heading.textContent = t("Settings");
  const find = document.createElement("input");
  find.className = "text-input settings-find";
  find.type = "text";

  find.spellcheck = false;

  const content = document.createElement("div");

  main.append(heading, find, content);
  body.append(main);
  root.append(nav, body);

  function choose(key: keyof Settings, value: string | boolean | number): void {
    updateSettings({ [key]: value });
    render();
  }

  function segmented(control: Extract<Control, { kind: "segmented" }>): HTMLElement {
    const wrap = document.createElement("div");
    wrap.className = "seg large";
    for (const option of control.options) {
      const button = document.createElement("button");
      button.textContent = t(option.label);
      button.classList.toggle("active", String(current[control.key]) === option.value);
      button.addEventListener("click", () => choose(control.key, option.value));
      wrap.append(button);
    }
    return wrap;
  }

  function select(control: Extract<Control, { kind: "select" }>): HTMLElement {
    const value = String(current[control.key]);
    const selected = control.options.find((option) => option.value === value) ?? control.options[0];

    const wrap = document.createElement("div");
    wrap.className = "select";

    const button = document.createElement("button");
    button.className = "select-btn";
    const label = document.createElement("span");
    label.textContent = t(selected.label);
    button.append(label);
    button.insertAdjacentHTML("beforeend", CHEVRON);

    const menu = document.createElement("div");
    menu.className = "select-menu";
    menu.hidden = true;
    for (const option of control.options) {
      const item = document.createElement("button");
      item.className = "select-option";
      item.textContent = t(option.label);
      item.classList.toggle("active", option.value === value);
      item.addEventListener("click", () => choose(control.key, option.value));
      menu.append(item);
    }

    button.addEventListener("click", () => {
      menu.hidden = !menu.hidden;
    });
    wrap.append(button, menu);
    return wrap;
  }

  function toggle(control: Extract<Control, { kind: "toggle" }>): HTMLElement {
    const on = Boolean(current[control.key]);
    const button = document.createElement("button");
    button.className = "switch";
    button.setAttribute("role", "switch");
    button.setAttribute("aria-checked", String(on));
    button.addEventListener("click", () => choose(control.key, !on));
    return button;
  }

  function text(control: Extract<Control, { kind: "text" }>): HTMLElement {
    const input = document.createElement("input");
    input.className = "text-input";
    input.type = "text";
    input.spellcheck = false;
    input.placeholder = control.placeholder;
    input.value = String(current[control.key]);
    input.addEventListener("change", () => choose(control.key, input.value.trim()));
    return input;
  }

  function action(control: Extract<Control, { kind: "button" }>): HTMLElement {
    const button = document.createElement("button");
    button.className = "action-btn";
    button.textContent = t(control.label);
    button.addEventListener("click", () => {
      control.run();
      render();
    });
    return button;
  }

  function themeHandlers(): { select: (id: string) => void; changed: () => void; restore: () => void } {
    return { select: (id) => choose("themeId", id), changed: render, restore: applyAppearance };
  }

  function themes(control: Extract<Control, { kind: "themes" }>): HTMLElement {
    return buildGallery(String(current[control.key]), themeHandlers());
  }

  function editor(): HTMLElement {
    return buildEditor(themeHandlers());
  }

  function periodic(control: Extract<Control, { kind: "periodic" }>): HTMLElement {
    return buildPeriodic(Number(current[control.key]), current.theme, (number) => choose(control.key, number));
  }

  function buildControl(control: Control): HTMLElement {
    switch (control.kind) {
      case "segmented":
        return segmented(control);
      case "select":
        return select(control);
      case "toggle":
        return toggle(control);
      case "text":
        return text(control);
      case "button":
        return action(control);
      case "periodic":
        return periodic(control);
      case "themes":
        return themes(control);
      case "adblock":
        return domains ??= domainEditor();
      case "editor":
        return editor();
    }
  }

  function buildRow(row: Row): HTMLElement {
    const el = document.createElement("div");
    el.className = ["periodic", "themes", "editor", "adblock"].includes(row.control.kind) ? "row block" : "row";

    const textBox = document.createElement("div");
    textBox.className = "row-text";
    const label = document.createElement("div");
    label.className = "row-label";
    label.textContent = t(row.label);
    textBox.append(label);
    if (row.description) {
      const description = document.createElement("div");
      description.className = "row-desc";
      description.textContent = t(row.description);
      textBox.append(description);
    }

    const controlBox = document.createElement("div");
    controlBox.className = "row-control";
    controlBox.append(buildControl(row.control));

    el.append(textBox, controlBox);
    return el;
  }

  function matches(row: Row, categoryLabel: string, query: string): boolean {
    if (query === "") {
      return true;
    }
    const haystack = `${t(row.label)} ${t(categoryLabel)} ${t(row.description ?? "")} ${row.label} ${row.description ?? ""} ${categoryLabel}`.toLowerCase();
    return haystack.includes(query);
  }

  function render(): void {
    heading.textContent = t("Settings");
    find.placeholder = t("Find in Settings");
    const query = find.value.trim().toLowerCase();

    nav.replaceChildren(
      ...CATEGORIES.map((item) => {
        const button = document.createElement("button");
        button.className = "nav-item";
        button.textContent = t(item.label);
        button.classList.toggle("active", query === "" && item.id === category);
        button.addEventListener("click", () => {
          category = item.id;
          find.value = "";
          render();
        });
        return button;
      }),
    );

    content.replaceChildren();
    let found = false;
    for (const item of CATEGORIES) {
      if (query === "" && item.id !== category) {
        continue;
      }
      const rows = ROWS.filter(
        (row) =>
          row.category === item.id &&
          (!row.visible || row.visible(current)) &&
          matches(row, item.label, query),
      );
      if (rows.length === 0) {
        continue;
      }
      found = true;
      const section = document.createElement("section");
      section.className = "settings-section";
      const title = document.createElement("h2");
      title.textContent = t(item.label);
      const card = document.createElement("div");
      card.className = "settings-card";
      for (const row of rows) {
        card.append(buildRow(row));
      }
      section.append(title, card);
      content.append(section);
    }

    if (!found) {
      const empty = document.createElement("p");
      empty.className = "settings-empty";
      empty.textContent = t("No settings match your search.");
      content.append(empty);
    }
  }

  window.addEventListener("ftorium:language", render);
  find.addEventListener("input", render);

  document.addEventListener("click", (event) => {
    const target = event.target as Node;
    content.querySelectorAll<HTMLElement>(".select-menu").forEach((menu) => {
      if (!menu.parentElement?.contains(target)) {
        menu.hidden = true;
      }
    });
  });

  render();
}
