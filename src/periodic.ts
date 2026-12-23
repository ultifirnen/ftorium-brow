import { t } from "./i18n";
import { elementName, CATEGORY_LABEL, ELEMENTS, hueOf } from "./elements";

export function buildPeriodic(selected: number, onSelect: (number: number) => void): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "periodic";

  const info = document.createElement("div");
  info.className = "periodic-info";

  const grid = document.createElement("div");
  grid.className = "ptable";

  function describe(number: number): void {
    const element = ELEMENTS[number - 1];
    info.textContent = `${element.number} · ${elementName(element)} · ${t(CATEGORY_LABEL[element.category])} · ${element.mass}`;
  }

  describe(selected);

  for (const element of ELEMENTS) {
    const cell = document.createElement("button");
    cell.className = "pcell";
    cell.classList.toggle("active", element.number === selected);
    cell.style.gridRow = String(element.row);
    cell.style.gridColumn = String(element.col);
    cell.style.setProperty("--ch", String(Math.round(hueOf(element))));
    cell.title = elementName(element);

    const number = document.createElement("span");
    number.className = "pcell-num";
    number.textContent = String(element.number);

    const symbol = document.createElement("span");
    symbol.className = "pcell-sym";
    symbol.textContent = element.symbol;

    cell.append(number, symbol);
    cell.addEventListener("mouseenter", () => describe(element.number));
    cell.addEventListener("click", () => onSelect(element.number));
    grid.append(cell);
  }

  for (const [row, label] of [
    [6, "57–71"],
    [7, "89–103"],
  ] as const) {
    const gap = document.createElement("div");
    gap.className = "pcell-gap";
    gap.style.gridRow = String(row);
    gap.style.gridColumn = "3";
    gap.textContent = label;
    grid.append(gap);
  }

  grid.addEventListener("mouseleave", () => describe(selected));

  wrap.append(info, grid);
  return wrap;
}
