import { t } from "./i18n";
import { invoke } from "@tauri-apps/api/core";

export interface Pin {
  url: string;
  title: string;
}

export interface PinnedHandlers {
  open: (url: string, newTab: boolean) => void;
  changed: () => void;
  icon: (url: string) => string | undefined;
}

let pins: Pin[] = [];

function persist(): void {
  invoke("pinned_save", { pins }).catch(console.error);
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

function hueOf(text: string): number {
  let hash = 0;
  for (const char of text) {
    hash = (hash * 31 + char.charCodeAt(0)) % 360;
  }
  return hash;
}

function initialOf(pin: Pin): string {
  const letter = hostOf(pin.url).replace(/^www\./, "").charAt(0).toUpperCase();
  return letter === "" ? "?" : letter;
}

export async function loadPins(): Promise<void> {
  try {
    pins = await invoke<Pin[]>("pinned_load");
  } catch (error) {
    console.error(error);
    pins = [];
  }
}

export function isPinned(url: string): boolean {
  return pins.some((pin) => pin.url === url);
}

export function togglePin(url: string, title: string): void {
  const index = pins.findIndex((pin) => pin.url === url);
  if (index === -1) {
    pins.push({ url, title });
  } else {
    pins.splice(index, 1);
  }
  persist();
}

export function removePin(url: string): void {
  pins = pins.filter((pin) => pin.url !== url);
  persist();
}

export function renderPinned(root: HTMLElement, handlers: PinnedHandlers): void {
  root.replaceChildren(
    ...pins.map((pin) => {
      const chip = document.createElement("button");
      chip.className = "chip";
      chip.title = `${pin.title}\n${pin.url}\n${t("Right-click to unpin")}`;
      chip.style.setProperty("--h", String(hueOf(hostOf(pin.url))));
      chip.setAttribute("aria-label", pin.title || hostOf(pin.url));
      const icon = handlers.icon(pin.url);
      if (icon) {
        const image = new Image(16, 16);
        image.draggable = false;
        image.alt = "";
        image.src = icon;
        chip.append(image);
      } else {
        chip.textContent = initialOf(pin);
      }
      chip.addEventListener("click", () => handlers.open(pin.url, false));
      chip.addEventListener("auxclick", (event) => {
        if (event.button === 1) {
          handlers.open(pin.url, true);
        }
      });
      chip.addEventListener("contextmenu", (event) => {
        event.preventDefault();
        removePin(pin.url);
        handlers.changed();
      });
      return chip;
    }),
  );
}
