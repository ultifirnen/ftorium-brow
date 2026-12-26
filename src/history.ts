import { language, t } from "./i18n";
import { invoke } from "@tauri-apps/api/core";

interface Visit {
  time: number;
  url: string;
  title: string;
}

interface Search {
  time: number;
  query: string;
}

interface HistoryData {
  visits: Visit[];
  searches: Search[];
}

interface Item {
  time: number;
  primary: string;
  secondary: string;
  open: (newTab: boolean) => void;
  remove?: () => void;
}

export interface HistoryHandlers {
  open: (url: string, newTab: boolean) => void;
  search: (query: string, newTab: boolean) => void;
}

const DELETE_ICON = '<svg viewBox="0 0 16 16"><path d="m4 4 8 8M12 4l-8 8" /></svg>';
const MAX_ROWS = 500;
const DAY = 86400000;

export function recordVisit(url: string, title: string): void {
  invoke("history_add", { url, title }).catch(reportError);
}

export function recordSearch(query: string): void {
  invoke("search_add", { query }).catch(reportError);
}

function dayStart(time: number): number {
  const date = new Date(time);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function dayLabel(time: number): string {
  const diff = Math.round((dayStart(Date.now()) - dayStart(time)) / DAY);
  if (diff === 0) {
    return t("Today");
  }
  if (diff === 1) {
    return t("Yesterday");
  }
  return new Date(time).toLocaleDateString(language(), {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function clock(time: number): string {
  return new Date(time).toLocaleTimeString(language(), { hour: "2-digit", minute: "2-digit" });
}

function entryRow(item: Item): HTMLElement {
  const row = document.createElement("div");
  row.className = "entry";

  const stamp = document.createElement("span");
  stamp.className = "entry-time";
  stamp.textContent = clock(item.time);

  const body = document.createElement("button");
  body.className = "entry-main";
  const title = document.createElement("span");
  title.className = "entry-title";
  title.textContent = item.primary;
  body.append(title);
  if (item.secondary !== "") {
    const sub = document.createElement("span");
    sub.className = "entry-url";
    sub.textContent = item.secondary;
    body.append(sub);
  }

  row.append(stamp, body);

  const remove = item.remove;
  if (remove) {
    const button = document.createElement("button");
    button.className = "icon-btn";
    button.setAttribute("aria-label", t("Remove"));
    button.innerHTML = DELETE_ICON;
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      remove();
    });
    row.append(button);
  }

  row.addEventListener("click", (event) => item.open(event.ctrlKey));
  row.addEventListener("auxclick", (event) => {
    if (event.button === 1) {
      item.open(true);
    }
  });
  return row;
}

export function mountHistory(root: HTMLElement, handlers: HistoryHandlers): () => Promise<void> {
  let mode: "pages" | "searches" = "pages";
  let data: HistoryData = { visits: [], searches: [] };
  let armed = false;
  let armTimer = 0;

  const main = document.createElement("div");
  main.className = "history-main";

  const head = document.createElement("div");
  head.className = "history-head";

  const heading = document.createElement("h1");
  heading.className = "page-heading";
  heading.textContent = t("History");
  const find = document.createElement("input");
  find.className = "text-input settings-find";
  find.type = "text";
  find.placeholder = t("Search history");
  find.spellcheck = false;

  const seg = document.createElement("div");
  seg.className = "seg large";
  const pagesBtn = document.createElement("button");
  pagesBtn.textContent = t("Pages");
  const searchesBtn = document.createElement("button");
  searchesBtn.textContent = t("Searches");
  seg.append(pagesBtn, searchesBtn);

  const clear = document.createElement("button");
  clear.className = "action-btn";
  clear.textContent = t("Clear all");

  head.append(find, seg, clear);

  const list = document.createElement("div");
  const errorMessage = document.createElement("p");
  errorMessage.className = "settings-empty";
  errorMessage.setAttribute("role", "alert");
  errorMessage.hidden = true;
  main.append(heading, head, errorMessage, list);

  function reportError(error: unknown): void {
    console.error(error);
    errorMessage.hidden = false;
    errorMessage.textContent = language() === "ru"
      ? "Не удалось прочитать или обновить историю."
      : "Could not read or update history.";
  }
  root.append(main);

  async function refresh(): Promise<void> {
    try {
      data = await invoke<HistoryData>("history_load");
      errorMessage.hidden = true;
    } catch (error) {
      reportError(error);
      return;
    }
    render();
  }

  function items(): Item[] {
    if (mode === "pages") {
      return data.visits.map((visit) => ({
        time: visit.time,
        primary: visit.title || visit.url,
        secondary: visit.url,
        open: (newTab: boolean) => handlers.open(visit.url, newTab),
        remove: () => {
          invoke("history_remove", { time: visit.time, url: visit.url, title: visit.title })
            .then(refresh).catch(reportError);
        },
      }));
    }
    return data.searches.map((search) => ({
      time: search.time,
      primary: search.query,
      secondary: "",
      open: (newTab: boolean) => handlers.search(search.query, newTab),
    }));
  }

  function render(): void {
    pagesBtn.classList.toggle("active", mode === "pages");
    searchesBtn.classList.toggle("active", mode === "searches");

    const query = find.value.trim().toLowerCase();
    const rows = items()
      .filter((item) => query === "" || `${item.primary} ${item.secondary}`.toLowerCase().includes(query))
      .slice(0, MAX_ROWS);

    list.replaceChildren();
    if (rows.length === 0) {
      const empty = document.createElement("p");
      empty.className = "settings-empty";
      empty.textContent = query === "" ? t("Nothing here yet.") : t("No matches.");
      list.append(empty);
      return;
    }

    let day = "";
    let card = document.createElement("div");
    for (const item of rows) {
      const label = dayLabel(item.time);
      if (label !== day) {
        day = label;
        const heading = document.createElement("h2");
        heading.className = "history-day";
        heading.textContent = label;
        card = document.createElement("div");
        card.className = "settings-card";
        list.append(heading, card);
      }
      card.append(entryRow(item));
    }
  }

  function disarm(): void {
    armed = false;
    clear.textContent = t("Clear all");
  }

  pagesBtn.addEventListener("click", () => {
    mode = "pages";
    render();
  });

  searchesBtn.addEventListener("click", () => {
    mode = "searches";
    render();
  });

  clear.addEventListener("click", () => {
    if (!armed) {
      armed = true;
      clear.textContent = t("Click to confirm");
      armTimer = window.setTimeout(disarm, 3000);
      return;
    }
    window.clearTimeout(armTimer);
    disarm();
    invoke("history_clear").then(refresh).catch(reportError);
  });

  window.addEventListener("ftorium:language", () => {
    heading.textContent = t("History");
    find.placeholder = t("Search history");
    pagesBtn.textContent = t("Pages");
    searchesBtn.textContent = t("Searches");
    disarm();
    render();
  });
  find.addEventListener("input", render);

  render();
  return refresh;
}
