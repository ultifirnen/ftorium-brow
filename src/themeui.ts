import { t } from "./i18n";
import {
  allThemes,
  applyColors,
  deleteCustom,
  getAppliedColors,
  hexToHsl,
  hslToHex,
  isHex,
  newCustomId,
  saveCustom,
} from "./themes";
import type { Colors, NamedTheme } from "./themes";

export interface ThemeHandlers {
  select: (id: string) => void;
  changed: () => void;
  restore: () => void;
}

interface Draft {
  id: string | null;
  name: string;
  colors: Colors;
  token: keyof Colors;
}

interface SliderRef {
  row: HTMLElement;
  input: HTMLInputElement;
  value: HTMLElement;
}

const TOKENS: { key: keyof Colors; label: string }[] = [
  { key: "bg", label: "Page background" },
  { key: "surface", label: "Toolbar and panels" },
  { key: "raised", label: "Active tab and raised items" },
  { key: "border", label: "Borders" },
  { key: "focus", label: "Focus borders" },
  { key: "text", label: "Text" },
  { key: "muted", label: "Muted text" },
  { key: "accent", label: "Accent" },
];

const HUE_TRACK =
  "linear-gradient(90deg, hsl(0 100% 50%), hsl(60 100% 50%), hsl(120 100% 50%), hsl(180 100% 50%), hsl(240 100% 50%), hsl(300 100% 50%), hsl(360 100% 50%))";
const ELEMENT_SWATCH = [8, 68, 142, 215, 275].map((hue) => hslToHex(hue, 60, 62));

let draft: Draft | null = null;

function node(tag: string, className: string, text = ""): HTMLElement {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  return el;
}

export function themeSwatches(swatches: string[]): HTMLElement {
  const strip = node("span", "theme-swatches");
  for (const color of swatches) {
    const dot = node("span", "theme-dot");
    dot.style.background = color;
    strip.append(dot);
  }
  return strip;
}

export function previewColors(c: Colors): string[] {
  return [c.bg, c.surface, c.raised, c.accent];
}

function card(
  id: string,
  name: string,
  swatches: string[],
  active: boolean,
  handlers: ThemeHandlers,
  custom: NamedTheme | null,
): HTMLElement {
  const wrap = node("div", active ? "theme-card active" : "theme-card");

  const pick = node("button", "theme-pick");
  pick.setAttribute("aria-pressed", String(active));
  const strip = themeSwatches(swatches);
  pick.append(strip, node("span", "theme-name", name));
  pick.addEventListener("click", () => handlers.select(id));
  wrap.append(pick);

  if (custom) {
    const actions = node("span", "theme-actions");

    const edit = node("button", "theme-mini", t("Edit"));
    edit.addEventListener("click", () => {
      draft = { id: custom.id, name: custom.name, colors: { ...custom.colors }, token: "bg" };
      applyColors(custom.colors);
      handlers.changed();
    });

    let armed = false;
    const remove = node("button", "theme-mini", t("Delete"));
    remove.addEventListener("click", () => {
      if (!armed) {
        armed = true;
        remove.textContent = t("Sure?");
        window.setTimeout(() => {
          armed = false;
          remove.textContent = t("Delete");
        }, 3000);
        return;
      }
      deleteCustom(custom.id);
      if (active) {
        handlers.select("element");
      } else {
        handlers.changed();
      }
    });

    actions.append(edit, remove);
    wrap.append(actions);
  }
  return wrap;
}

export function buildGallery(activeId: string, handlers: ThemeHandlers): HTMLElement {
  const grid = node("div", "theme-grid");
  grid.append(card("element", t("Elements"), ELEMENT_SWATCH, activeId === "element", handlers, null));
  for (const item of allThemes()) {
    grid.append(
      card(item.id, item.name, previewColors(item.colors), activeId === item.id, handlers, item.custom ? item : null),
    );
  }
  return grid;
}

function makeSlider(label: string, max: number): SliderRef {
  const row = node("div", "slider-row");
  const input = document.createElement("input");
  input.type = "range";
  input.className = "slider";
  input.min = "0";
  input.max = String(max);
  input.step = "1";
  const value = node("span", "slider-value");
  row.append(node("span", "slider-label", label), input, value);
  return { row, input, value };
}

export function buildEditor(handlers: ThemeHandlers): HTMLElement {
  const wrap = node("div", "theme-editor");
  if (draft === null) {
    const plate = node("button", "theme-plate", t("+  Create your own theme"));
    plate.addEventListener("click", () => {
      draft = { id: null, name: t("My theme"), colors: getAppliedColors(), token: "bg" };
      handlers.changed();
    });
    wrap.append(plate);
    return wrap;
  }

  const state = draft;
  const head = node("div", "editor-head");
  const nameInput = document.createElement("input");
  nameInput.className = "text-input";
  nameInput.type = "text";
  nameInput.maxLength = 40;
  nameInput.placeholder = t("Theme name");
  nameInput.value = state.name;
  nameInput.addEventListener("input", () => {
    state.name = nameInput.value;
  });
  const cancel = node("button", "action-btn", t("Cancel"));
  const save = node("button", "action-btn primary", t("Save theme"));
  head.append(nameInput, cancel, save);

  const list = node("div", "token-list");
  const rows = new Map<keyof Colors, { row: HTMLElement; swatch: HTMLElement; hex: HTMLElement }>();
  for (const token of TOKENS) {
    const row = node("button", "token-row");
    const swatch = node("span", "token-swatch");
    const hex = node("span", "token-hex");
    row.append(swatch, node("span", "token-label", t(token.label)), hex);
    row.addEventListener("click", () => {
      state.token = token.key;
      paintRows();
      loadSliders();
    });
    rows.set(token.key, { row, swatch, hex });
    list.append(row);
  }

  const pane = node("div", "slider-pane");
  const paneTitle = node("div", "slider-title");
  const hexRow = node("div", "slider-row");
  const hexInput = document.createElement("input");
  hexInput.className = "text-input hex-input";
  hexInput.type = "text";
  hexInput.maxLength = 7;
  hexInput.spellcheck = false;
  hexRow.append(node("span", "slider-label", "Hex"), hexInput);
  const hue = makeSlider(t("Hue"), 360);
  const sat = makeSlider(t("Saturation"), 100);
  const light = makeSlider(t("Lightness"), 100);
  pane.append(paneTitle, hexRow, hue.row, sat.row, light.row);

  function paintRows(): void {
    for (const token of TOKENS) {
      const ref = rows.get(token.key);
      if (!ref) {
        continue;
      }
      const color = state.colors[token.key];
      ref.swatch.style.background = color;
      ref.hex.textContent = color;
      ref.row.classList.toggle("active", token.key === state.token);
    }
  }

  function paintTracks(): void {
    const h = Number(hue.input.value);
    const s = Number(sat.input.value);
    const l = Number(light.input.value);
    hue.input.style.background = HUE_TRACK;
    sat.input.style.background = `linear-gradient(90deg, hsl(${h} 0% ${l}%), hsl(${h} 100% ${l}%))`;
    light.input.style.background = `linear-gradient(90deg, hsl(${h} ${s}% 0%), hsl(${h} ${s}% 50%), hsl(${h} ${s}% 100%))`;
    hue.value.textContent = String(h);
    sat.value.textContent = String(s);
    light.value.textContent = String(l);
  }

  function setSliders(hex: string): void {
    const [h, s, l] = hexToHsl(hex);
    hue.input.value = String(Math.round(h));
    sat.input.value = String(Math.round(s));
    light.input.value = String(Math.round(l));
    paintTracks();
  }

  function loadSliders(): void {
    const color = state.colors[state.token];
    paneTitle.textContent = t(TOKENS.find((token) => token.key === state.token)?.label ?? "");
    hexInput.value = color;
    setSliders(color);
  }

  function commit(hex: string): void {
    state.colors[state.token] = hex;
    applyColors(state.colors);
    paintRows();
  }

  for (const slider of [hue, sat, light]) {
    slider.input.addEventListener("input", () => {
      const hex = hslToHex(Number(hue.input.value), Number(sat.input.value), Number(light.input.value));
      hexInput.value = hex;
      paintTracks();
      commit(hex);
    });
  }

  hexInput.addEventListener("input", () => {
    const value = `#${hexInput.value.trim().replace(/^#/, "")}`.toLowerCase();
    if (isHex(value)) {
      setSliders(value);
      commit(value);
    }
  });

  cancel.addEventListener("click", () => {
    draft = null;
    handlers.restore();
    handlers.changed();
  });

  save.addEventListener("click", () => {
    const name = state.name.trim() || t("My theme");
    const id = state.id ?? newCustomId();
    saveCustom({ id, name, colors: { ...state.colors }, custom: true });
    draft = null;
    handlers.select(id);
  });

  const body = node("div", "editor-body");
  body.append(list, pane);
  wrap.append(head, body);

  paintRows();
  loadSliders();
  return wrap;
}
