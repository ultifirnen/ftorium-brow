import { elementName, getElement } from "./elements";
import { language, languages, t } from "./i18n";
import { buildPeriodic } from "./periodic";
import { ENGINES, getSettings, updateSettings } from "./settings";
import { BUILTIN, findTheme } from "./themes";
import { previewColors, themeSwatches } from "./themeui";

function selectedTheme(): string {
  const s = getSettings();
  return findTheme(s.themeId)?.name ??
    `${elementName(getElement(s.themeElement))} · ${t(s.theme === "dark" ? "Dark" : "Light")}`;
}

function node<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = "") {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  return el;
}

function choice(label: string, active: boolean, select: () => void): HTMLButtonElement {
  const button = node("button", active ? "choice active" : "choice", label);
  button.setAttribute("aria-pressed", String(active));
  button.onclick = select;
  return button;
}

export function mountWelcome(root: HTMLElement, finish: () => void): void {
  let step = 0;
  let reached = 0;
  const card = node("div", "welcome-card");
  root.append(card);
  const local = (ru: string, en: string) => language() === "ru" ? ru : en;
  const steps = [intro, look, search, privacy, finale];
  const last = steps.length - 1;

  function done(): void {
    updateSettings({ welcomeDone: true });
    reached = step = 0;
    finish();
    render();
  }

  function go(index: number): void {
    const direction = Math.sign(index - step);
    step = index;
    reached = Math.max(reached, step);
    render(direction);
    card.querySelector<HTMLElement>("h1,h2")?.focus({ preventScroll: true });
  }

  function progress(): HTMLElement {
    const nav = node("nav", "setup-progress");
    nav.setAttribute("aria-label", t("Welcome setup"));
    const labels = ["Language", "Appearance", "Search", "Privacy", local("Итог", "Review")];
    labels.forEach((key, index) => {
      const button = node("button", "", t(key));
      button.disabled = index > reached;
      if (step === index) button.setAttribute("aria-current", "step");
      button.onclick = () => go(index);
      nav.append(button);
    });
    return nav;
  }

  function section(title: string, hint: string): HTMLElement {
    const body = node("div", "welcome-body");
    body.append(node("h2", "welcome-title", title), node("p", "welcome-text", hint));
    return body;
  }

  function intro(): HTMLElement {
    const body = node("div", "welcome-body intro");
    const el = getElement(getSettings().themeElement);
    const tile = node("div", "setup-element", el.symbol);
    tile.setAttribute("aria-hidden", "true");
    tile.append(node("small", "", String(el.number)));
    const grid = node("div", "setup-languages");
    for (const { value, label } of languages) {
      const button = choice(label, language() === value, () => {
        if (language() === value) return;
        updateSettings({ language: value });
        card.querySelector<HTMLButtonElement>(".setup-languages .active")?.focus();
      });
      button.lang = value;
      grid.append(button);
    }
    body.append(tile, node("h1", "welcome-logo", "ftorium"),
      node("p", "welcome-text", local("Выберите язык браузера. Дальше настроим оформление, поиск и приватность.",
        "Choose your language, then personalize the look, search and privacy settings.")), grid);
    return body;
  }

  let showElements = false;

  function look(): HTMLElement {
    const body = section(t("Appearance"), local("Выберите тему или создайте палитру по элементу. Изменения видны сразу.",
      "Pick a theme or an element to preview its palette."));
    const toolbar = node("div", "setup-theme-bar");
    const groups = node("div", "seg large");
    const current = node("output", "setup-current");
    const presets = node("div", "setup-presets");
    const elements = node("div", "setup-elements");
    const modes = node("div", "seg large");

    function toggle(button: HTMLButtonElement, active: boolean): void {
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    }

    function sync(): void {
      const s = getSettings();
      current.textContent = selectedTheme();
      if (s.themeId !== "element") {
        elements.querySelector('.pcell[aria-pressed="true"]')?.setAttribute("aria-pressed", "false");
      }
      presets.hidden = showElements;
      elements.hidden = !showElements;
      toggle(named, !showElements);
      toggle(periodic, showElements);
      presets.querySelectorAll("button").forEach(button => toggle(button, button.value === s.themeId));
      modes.querySelectorAll("button").forEach(button => toggle(button, s.themeId === "element" && button.value === s.theme));
    }

    const named = node("button", "", local("Готовые темы", "Presets"));
    named.onclick = () => {
      showElements = false;
      sync();
    };
    const periodic = node("button", "", t("Elements"));
    periodic.onclick = () => {
      showElements = true;
      sync();
    };
    groups.append(named, periodic);
    toolbar.append(groups, current);

    for (const item of BUILTIN) {
      const button = node("button", "setup-preset");
      button.value = item.id;
      button.append(themeSwatches(previewColors(item.colors)), node("span", "", item.name));
      button.onclick = () => {
        updateSettings({ themeId: item.id });
        sync();
      };
      presets.append(button);
    }

    for (const [value, key] of [["dark", "Dark"], ["light", "Light"]]) {
      const button = node("button", "", t(key));
      button.value = value;
      button.onclick = () => {
        updateSettings({ theme: value, themeId: "element" });
        elements.querySelector(".periodic")?.replaceWith(table());
        sync();
      };
      modes.append(button);
    }
    function table(): HTMLElement {
      const s = getSettings();
      return buildPeriodic(s.themeElement, s.theme, number => {
        updateSettings({ themeElement: number, themeId: "element" });
        sync();
      });
    }
    elements.append(modes, table());
    body.append(toolbar, presets, elements);
    sync();
    return body;
  }

  function search(): HTMLElement {
    const body = section(t("Default search engine"), t("Used for text typed in the address bar."));
    const grid = node("div", "choice-grid");
    for (const [key, engine] of Object.entries(ENGINES)) {
      grid.append(choice(engine.name, getSettings().searchEngine === key, () => {
        updateSettings({ searchEngine: key });
        render();
        card.querySelector<HTMLButtonElement>(".choice.active")?.focus();
      }));
    }
    body.append(grid);
    return body;
  }

  function privacy(): HTMLElement {
    const body = section(local("История и анимация", "History and motion"),
      local("Фильтр рекламы включён. Свои домены можно добавить в разделе AdBlock.",
        "Ad blocking is on. You can add domains in AdBlock settings."));
    const list = node("div", "settings-card");
    for (const [key, title, hint] of [
      ["saveHistory", "Remember browsing history", "Save visited pages and searches to a text file on this computer."],
      ["animations", "Animations", "Transitions for tabs, panels, themes and setup steps."],
    ] as const) {
      const row = node("div", "row");
      const text = node("div", "row-text");
      text.append(node("div", "row-label", t(title)), node("div", "row-desc", t(hint)));
      const control = node("button", "switch");
      control.setAttribute("role", "switch");
      control.setAttribute("aria-label", t(title));
      control.setAttribute("aria-checked", String(getSettings()[key]));
      control.onclick = () => {
        updateSettings({ [key]: !getSettings()[key] });
        control.setAttribute("aria-checked", String(getSettings()[key]));
      };
      row.append(text, control);
      list.append(row);
    }
    body.append(list);
    return body;
  }

  function finale(): HTMLElement {
    const body = section(local("Всё готово", "All set"),
      local("Нажмите на строку, чтобы изменить выбор. Позже откройте настройки через значок шестерёнки.",
        "Select a row to edit it. Use the gear icon to open Settings later."));
    const s = getSettings();
    const theme = selectedTheme();
    const list = node("div", "settings-card");
    const state = (on: boolean) => on ? local("Вкл.", "On") : local("Выкл.", "Off");
    for (const [label, value, index] of [
      ["Language", languages.find(item => item.value === s.language)!.label, 0],
      ["Appearance", theme, 1],
      ["Search", ENGINES[s.searchEngine]?.name ?? t("Custom…"), 2],
      ["History", state(s.saveHistory), 3],
      ["Animations", state(s.animations), 3],
    ] as const) {
      const row = node("button", "row review-row");
      row.append(node("span", "", t(label)), node("strong", "", value + "  ›"));
      row.onclick = () => go(index);
      list.append(row);
    }
    body.append(list);
    return body;
  }

  function actions(): HTMLElement {
    const bar = node("div", "welcome-actions");
    const left = node("div", "");
    if (step > 0) {
      const back = node("button", "action-btn", t("Back"));
      back.onclick = () => go(step - 1);
      left.append(back);
    }
    if (reached < last) {
      const skip = node("button", "action-btn ghost", local("Пропустить", "Skip setup"));
      skip.onclick = done;
      left.append(skip);
    }
    const label = step === last ? local("Открыть браузер", "Start browsing")
      : reached === last ? local("К итогу", "Review") : local("Далее", "Next");
    const next = node("button", "action-btn primary", label);
    next.onclick = () => step === last ? done() : go(reached === last ? last : step + 1);
    bar.append(left, next);
    return bar;
  }

  function render(direction = 0): void {
    const body = steps[step]();
    if (direction) body.classList.add(direction > 0 ? "step-next" : "step-back");
    body.querySelector("h1,h2")!.setAttribute("tabindex", "-1");
    card.replaceChildren(progress(), body, actions());
  }

  window.addEventListener("ftorium:language", () => render());
  window.addEventListener("ftorium:welcome", () => {
    reached = 0;
    showElements = false;
    go(0);
  });
  render();
}
