import { language, t } from "./i18n";
import { CATEGORY_LABEL, elementName, getElement, NOTES } from "./elements";
import { getSettings } from "./settings";

function node(tag: string, className: string, text = ""): HTMLElement {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  return el;
}

export function renderStart(tile: HTMLElement, body: HTMLElement): void {
  const element = getElement(getSettings().themeElement);
  const notes = NOTES[element.number];
  const category = t(CATEGORY_LABEL[element.category]);

  tile.setAttribute("aria-label", elementName(element));
  const info = node("div", "el-info");
  info.append(node("span", "el-name", elementName(element)), node("span", "el-mass", element.mass));
  tile.replaceChildren(
    node("span", "el-number", String(element.number)),
    node("span", "el-symbol", element.symbol),
    info,
  );

  const head = node("div", "panel-head");
  const titles = document.createElement("div");
  const title = document.createElement("h2");
  title.textContent = elementName(element);
  const parts = [category];
  if (element.group !== null) {
    parts.push(`${t("Group")} ${element.group}`);
  }
  parts.push(`${t("Period")} ${element.period}`, `${element.block}-${language() === "ru" ? "блок" : "block"}`);
  titles.append(title, node("p", "panel-sub", parts.join(" · ")));
  head.append(node("div", "panel-symbol", element.symbol), titles);

  const text = node(
    "p",
    "panel-text",
    language() === "ru"
      ? element.number === 9
        ? "Фтор — самый лёгкий галоген и самый электроотрицательный элемент. При комнатной температуре это бледно-жёлтый ядовитый газ. Соединения фтора встречаются в зубных пастах, антипригарных покрытиях и хладагентах."
        : `${elementName(element)} (${element.symbol}) — элемент с атомным номером ${element.number}. Находится в ${element.period}-м периоде таблицы Менделеева.`
      : notes
      ? notes.text
      : `${elementName(element)} (${element.symbol}) is element number ${element.number}, a ${category.toLowerCase()} in period ${element.period}. A detailed description of this element will be added later.`,
  );

  const rows: [string, string][] = [
    ["Atomic number", String(element.number)],
    ["Atomic mass", element.mass],
    ["Category", category],
    ["Group", element.group === null ? "—" : String(element.group)],
    ["Period", String(element.period)],
    ["Block", element.block],
    ["State at 20 °C", element.state],
    ...(notes ? notes.props : []),
  ];
  const list = node("dl", "panel-props");
  for (const [label, value] of rows) {
    const row = document.createElement("div");
    const dt = document.createElement("dt");
    dt.textContent = label === "Block" && language() === "ru" ? "Блок" : t(label);
    const dd = document.createElement("dd");
    dd.textContent = t(value);
    row.append(dt, dd);
    list.append(row);
  }

  body.replaceChildren(head, text, list);
}
