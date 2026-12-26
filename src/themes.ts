import { getElement, hueOf } from "./elements";

export type Mode = "dark" | "light";

export interface Colors {
  bg: string;
  surface: string;
  raised: string;
  border: string;
  focus: string;
  text: string;
  muted: string;
  accent: string;
}

export interface NamedTheme {
  id: string;
  name: string;
  colors: Colors;
  custom: boolean;
}

export const COLOR_KEYS: (keyof Colors)[] = [
  "bg",
  "surface",
  "raised",
  "border",
  "focus",
  "text",
  "muted",
  "accent",
];

const STORAGE_KEY = "ftorium.themes";
const HEX = /^#[0-9a-f]{6}$/i;

export function isHex(value: string): boolean {
  return HEX.test(value);
}

export function hexToRgb(hex: string): [number, number, number] {
  const value = parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function hexToHsl(hex: string): [number, number, number] {
  const [r, g, b] = hexToRgb(hex).map((channel) => channel / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lightness = (max + min) / 2;
  const delta = max - min;
  if (delta === 0) {
    return [0, 0, lightness * 100];
  }
  const saturation = delta / (1 - Math.abs(2 * lightness - 1));
  let hue: number;
  if (max === r) {
    hue = ((g - b) / delta) % 6;
  } else if (max === g) {
    hue = (b - r) / delta + 2;
  } else {
    hue = (r - g) / delta + 4;
  }
  hue *= 60;
  if (hue < 0) {
    hue += 360;
  }
  return [hue, saturation * 100, lightness * 100];
}

export function hslToHex(h: number, s: number, l: number): string {
  const sat = s / 100;
  const lig = l / 100;
  const k = (n: number): number => (n + h / 30) % 12;
  const a = sat * Math.min(lig, 1 - lig);
  const f = (n: number): number =>
    lig - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const channel = (n: number): string =>
    Math.round(f(n) * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

export function modeOf(bg: string): Mode {
  const [r, g, b] = hexToRgb(bg);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 < 0.5 ? "dark" : "light";
}

function theme(
  id: string,
  name: string,
  c: [string, string, string, string, string, string, string, string],
): NamedTheme {
  return {
    id,
    name,
    custom: false,
    colors: {
      bg: c[0],
      surface: c[1],
      raised: c[2],
      border: c[3],
      focus: c[4],
      text: c[5],
      muted: c[6],
      accent: c[7],
    },
  };
}

export const BUILTIN: NamedTheme[] = [
  theme("gruvbox-dark", "Gruvbox Dark", ["#1d2021", "#282828", "#3c3836", "#504945", "#665c54", "#ebdbb2", "#a89984", "#fabd2f"]),
  theme("gruvbox-light", "Gruvbox Light", ["#f9f5d7", "#fbf1c7", "#ebdbb2", "#d5c4a1", "#bdae93", "#3c3836", "#7c6f64", "#b57614"]),
  theme("kanagawa-wave", "Kanagawa Wave", ["#16161d", "#1f1f28", "#2a2a37", "#363646", "#54546d", "#dcd7ba", "#727169", "#7e9cd8"]),
  theme("kanagawa-dragon", "Kanagawa Dragon", ["#12120f", "#181616", "#282727", "#393836", "#625e5a", "#c5c9c5", "#737c73", "#8ba4b0"]),
  theme("catppuccin-mocha", "Catppuccin Mocha", ["#181825", "#1e1e2e", "#313244", "#45475a", "#585b70", "#cdd6f4", "#7f849c", "#cba6f7"]),
  theme("catppuccin-latte", "Catppuccin Latte", ["#e6e9ef", "#eff1f5", "#ccd0da", "#bcc0cc", "#9ca0b0", "#4c4f69", "#6c6f85", "#8839ef"]),
  theme("nord", "Nord", ["#2e3440", "#3b4252", "#434c5e", "#4c566a", "#616e88", "#d8dee9", "#8c96a8", "#88c0d0"]),
  theme("tokyo-night", "Tokyo Night", ["#16161e", "#1a1b26", "#292e42", "#3b4261", "#545c7e", "#c0caf5", "#737aa2", "#7aa2f7"]),
  theme("dracula", "Dracula", ["#21222c", "#282a36", "#343746", "#44475a", "#6272a4", "#f8f8f2", "#8e99c4", "#bd93f9"]),
  theme("rose-pine", "Rosé Pine", ["#191724", "#1f1d2e", "#26233a", "#403d52", "#524f67", "#e0def4", "#908caa", "#c4a7e7"]),
  theme("rose-pine-dawn", "Rosé Pine Dawn", ["#faf4ed", "#fffaf3", "#f2e9e1", "#dfdad9", "#cecacd", "#575279", "#797593", "#907aa9"]),
  theme("everforest", "Everforest", ["#232a2e", "#2d353b", "#343f44", "#3d484d", "#475258", "#d3c6aa", "#859289", "#a7c080"]),
  theme("one-dark", "One Dark", ["#21252b", "#282c34", "#2c313a", "#3e4451", "#4b5263", "#abb2bf", "#7f848e", "#61afef"]),
];

function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map(channel => {
    const v = channel / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// The raised surface is the least contrasting background for accent text.
function readableAccent(hue: number, saturation: number, raised: string, dark: boolean): string {
  const base = luminance(raised) + 0.05;
  for (let l = dark ? 62 : 38; l > 0 && l < 100; l += dark ? 2 : -2) {
    const color = hslToHex(hue, saturation, l);
    const ratio = (luminance(color) + 0.05) / base;
    if ((dark ? ratio : 1 / ratio) >= 4.5) return color;
  }
  return dark ? "#ffffff" : "#000000";
}

export function elementColors(mode: Mode, elementNumber: number): Colors {
  if (mode === "dark" && elementNumber === 9) {
    return {
      bg: "#151819", surface: "#1d2123", raised: "#282e30", border: "#353b3d",
      focus: "#637170", text: "#e5e9e8", muted: "#99a6a6", accent: "#91cdb9",
    };
  }
  const element = getElement(elementNumber);
  const { col, period, number, symbol } = element;
  const dark = mode === "dark";
  const hue = hueOf(element);
  // Alternate warm/cool undertones and depth along each row of the table.
  const undertone = (hue + [-44, 0, 32, 154][(col + period) % 4] + 360) % 360;
  const tint = 8 + (number * 11) % 19;
  const depth = (col * 3 + period) % 5;
  const saturation = symbol === "Ag" || symbol === "C" ? 22 : 52 + (number * 13) % 37;
  const raised = hslToHex(undertone, tint - 3, dark ? 15 + depth : 92 - depth);
  return {
    bg: hslToHex(undertone, tint, dark ? 6 + depth : 97 - depth),
    surface: hslToHex(undertone, tint + 2, dark ? 10 + depth : 99 - depth / 2),
    raised,
    border: hslToHex(undertone, tint - 4, dark ? 23 + depth : 82 - depth),
    focus: hslToHex(hue, tint + 8, dark ? 46 : 54),
    text: hslToHex(undertone, tint, dark ? 91 : 12),
    muted: hslToHex(undertone, 8, dark ? 68 : 34),
    accent: readableAccent(hue, saturation, raised, dark),
  };
}

function isColors(value: unknown): value is Colors {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return COLOR_KEYS.every((key) => typeof record[key] === "string" && isHex(record[key] as string));
}

function loadCustom(): NamedTheme[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    const result: NamedTheme[] = [];
    for (const item of parsed) {
      if (typeof item !== "object" || item === null) {
        continue;
      }
      const entry = item as Record<string, unknown>;
      const colors = entry.colors;
      if (
        typeof entry.id !== "string" ||
        !entry.id.startsWith("custom-") ||
        typeof entry.name !== "string" ||
        !isColors(colors)
      ) {
        continue;
      }
      result.push({ id: entry.id, name: entry.name.slice(0, 40), custom: true, colors: { ...colors } });
    }
    return result.slice(0, 30);
  } catch {
    return [];
  }
}

let custom: NamedTheme[] = loadCustom();
let applied: Colors = elementColors("dark", 9);

function persist(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(custom));
  } catch (error) {
    console.error(error);
  }
}

export function allThemes(): NamedTheme[] {
  return [...BUILTIN, ...custom];
}

export function findTheme(id: string): NamedTheme | undefined {
  return allThemes().find((item) => item.id === id);
}

export function saveCustom(item: NamedTheme): void {
  const index = custom.findIndex((entry) => entry.id === item.id);
  if (index === -1) {
    custom.push(item);
  } else {
    custom[index] = item;
  }
  persist();
}

export function deleteCustom(id: string): void {
  custom = custom.filter((entry) => entry.id !== id);
  persist();
}

export function newCustomId(): string {
  return `custom-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
}

export function getAppliedColors(): Colors {
  return { ...applied };
}

export function applyColors(colors: Colors): void {
  applied = { ...colors };
  const root = document.documentElement;
  const vars: Record<string, string> = {
    "--bg": colors.bg,
    "--surface": colors.surface,
    "--raised": colors.raised,
    "--border": colors.border,
    "--border-focus": colors.focus,
    "--text": colors.text,
    "--muted": colors.muted,
    "--hover": rgba(colors.text, 0.06),
    "--accent": colors.accent,
    "--accent-soft": rgba(colors.accent, 0.4),
    "--accent-faint": rgba(colors.accent, 0.1),
  };
  for (const [name, value] of Object.entries(vars)) {
    root.style.setProperty(name, value);
  }
  root.dataset.theme = modeOf(colors.bg);
}

export function applyTheme(settings: { theme: Mode; themeElement: number; themeId: string }): void {
  const named = findTheme(settings.themeId);
  applyColors(named ? named.colors : elementColors(settings.theme, settings.themeElement));
}
