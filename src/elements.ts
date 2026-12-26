import { language } from "./i18n";
export type Category =
  | "alkali"
  | "earth"
  | "transition"
  | "post"
  | "metalloid"
  | "nonmetal"
  | "halogen"
  | "noble"
  | "lanthanide"
  | "actinide";

export interface ChemElement {
  number: number;
  symbol: string;
  name: string;
  mass: string;
  category: Category;
  row: number;
  col: number;
  period: number;
  group: number | null;
  block: string;
  state: string;
}

export interface Notes {
  text: string;
  props: [string, string][];
}

export const CATEGORY_LABEL: Record<Category, string> = {
  alkali: "Alkali metal",
  earth: "Alkaline earth metal",
  transition: "Transition metal",
  post: "Post-transition metal",
  metalloid: "Metalloid",
  nonmetal: "Reactive nonmetal",
  halogen: "Halogen",
  noble: "Noble gas",
  lanthanide: "Lanthanide",
  actinide: "Actinide",
};

const CATEGORY_HUE: Record<Category, number> = {
  alkali: 8,
  earth: 28,
  transition: 215,
  post: 172,
  metalloid: 142,
  nonmetal: 100,
  halogen: 68,
  noble: 275,
  lanthanide: 322,
  actinide: 348,
};

const RAW = `H|Hydrogen|1.008
He|Helium|4.0026
Li|Lithium|6.94
Be|Beryllium|9.0122
B|Boron|10.81
C|Carbon|12.011
N|Nitrogen|14.007
O|Oxygen|15.999
F|Fluorine|18.998
Ne|Neon|20.180
Na|Sodium|22.990
Mg|Magnesium|24.305
Al|Aluminium|26.982
Si|Silicon|28.085
P|Phosphorus|30.974
S|Sulfur|32.06
Cl|Chlorine|35.45
Ar|Argon|39.948
K|Potassium|39.098
Ca|Calcium|40.078
Sc|Scandium|44.956
Ti|Titanium|47.867
V|Vanadium|50.942
Cr|Chromium|51.996
Mn|Manganese|54.938
Fe|Iron|55.845
Co|Cobalt|58.933
Ni|Nickel|58.693
Cu|Copper|63.546
Zn|Zinc|65.38
Ga|Gallium|69.723
Ge|Germanium|72.630
As|Arsenic|74.922
Se|Selenium|78.971
Br|Bromine|79.904
Kr|Krypton|83.798
Rb|Rubidium|85.468
Sr|Strontium|87.62
Y|Yttrium|88.906
Zr|Zirconium|91.224
Nb|Niobium|92.906
Mo|Molybdenum|95.95
Tc|Technetium|[98]
Ru|Ruthenium|101.07
Rh|Rhodium|102.91
Pd|Palladium|106.42
Ag|Silver|107.87
Cd|Cadmium|112.41
In|Indium|114.82
Sn|Tin|118.71
Sb|Antimony|121.76
Te|Tellurium|127.60
I|Iodine|126.90
Xe|Xenon|131.29
Cs|Caesium|132.91
Ba|Barium|137.33
La|Lanthanum|138.91
Ce|Cerium|140.12
Pr|Praseodymium|140.91
Nd|Neodymium|144.24
Pm|Promethium|[145]
Sm|Samarium|150.36
Eu|Europium|151.96
Gd|Gadolinium|157.25
Tb|Terbium|158.93
Dy|Dysprosium|162.50
Ho|Holmium|164.93
Er|Erbium|167.26
Tm|Thulium|168.93
Yb|Ytterbium|173.05
Lu|Lutetium|174.97
Hf|Hafnium|178.49
Ta|Tantalum|180.95
W|Tungsten|183.84
Re|Rhenium|186.21
Os|Osmium|190.23
Ir|Iridium|192.22
Pt|Platinum|195.08
Au|Gold|196.97
Hg|Mercury|200.59
Tl|Thallium|204.38
Pb|Lead|207.2
Bi|Bismuth|208.98
Po|Polonium|[209]
At|Astatine|[210]
Rn|Radon|[222]
Fr|Francium|[223]
Ra|Radium|[226]
Ac|Actinium|[227]
Th|Thorium|232.04
Pa|Protactinium|231.04
U|Uranium|238.03
Np|Neptunium|[237]
Pu|Plutonium|[244]
Am|Americium|[243]
Cm|Curium|[247]
Bk|Berkelium|[247]
Cf|Californium|[251]
Es|Einsteinium|[252]
Fm|Fermium|[257]
Md|Mendelevium|[258]
No|Nobelium|[259]
Lr|Lawrencium|[266]
Rf|Rutherfordium|[267]
Db|Dubnium|[268]
Sg|Seaborgium|[269]
Bh|Bohrium|[270]
Hs|Hassium|[277]
Mt|Meitnerium|[278]
Ds|Darmstadtium|[281]
Rg|Roentgenium|[282]
Cn|Copernicium|[285]
Nh|Nihonium|[286]
Fl|Flerovium|[289]
Mc|Moscovium|[290]
Lv|Livermorium|[293]
Ts|Tennessine|[294]
Og|Oganesson|[294]`;

const NONMETAL = [1, 6, 7, 8, 15, 16, 34];
const NOBLE = [2, 10, 18, 36, 54, 86, 118];
const HALOGEN = [9, 17, 35, 53, 85, 117];
const ALKALI = [3, 11, 19, 37, 55, 87];
const EARTH = [4, 12, 20, 38, 56, 88];
const METALLOID = [5, 14, 32, 33, 51, 52];
const POST = [13, 31, 49, 50, 81, 82, 83, 84, 113, 114, 115, 116];
const GAS = [1, 2, 7, 8, 9, 10, 17, 18, 36, 54, 86];
const LIQUID = [35, 80];

function categoryOf(n: number): Category {
  if (NOBLE.includes(n)) {
    return "noble";
  }
  if (HALOGEN.includes(n)) {
    return "halogen";
  }
  if (ALKALI.includes(n)) {
    return "alkali";
  }
  if (EARTH.includes(n)) {
    return "earth";
  }
  if (METALLOID.includes(n)) {
    return "metalloid";
  }
  if (NONMETAL.includes(n)) {
    return "nonmetal";
  }
  if (POST.includes(n)) {
    return "post";
  }
  if (n >= 57 && n <= 71) {
    return "lanthanide";
  }
  if (n >= 89 && n <= 103) {
    return "actinide";
  }
  return "transition";
}

function layoutOf(n: number): { row: number; col: number; period: number } {
  if (n === 1) {
    return { row: 1, col: 1, period: 1 };
  }
  if (n === 2) {
    return { row: 1, col: 18, period: 1 };
  }
  if (n <= 4) {
    return { row: 2, col: n - 2, period: 2 };
  }
  if (n <= 10) {
    return { row: 2, col: n + 8, period: 2 };
  }
  if (n <= 12) {
    return { row: 3, col: n - 10, period: 3 };
  }
  if (n <= 18) {
    return { row: 3, col: n, period: 3 };
  }
  if (n <= 36) {
    return { row: 4, col: n - 18, period: 4 };
  }
  if (n <= 54) {
    return { row: 5, col: n - 36, period: 5 };
  }
  if (n <= 56) {
    return { row: 6, col: n - 54, period: 6 };
  }
  if (n <= 71) {
    return { row: 9, col: n - 54, period: 6 };
  }
  if (n <= 86) {
    return { row: 6, col: n - 68, period: 6 };
  }
  if (n <= 88) {
    return { row: 7, col: n - 86, period: 7 };
  }
  if (n <= 103) {
    return { row: 10, col: n - 86, period: 7 };
  }
  return { row: 7, col: n - 100, period: 7 };
}

export const ELEMENTS: ChemElement[] = RAW.split("\n").map((line, index) => {
  const [symbol, name, mass] = line.split("|");
  const number = index + 1;
  const { row, col, period } = layoutOf(number);
  const fBlock = row >= 9;
  let block = "p";
  if (fBlock) {
    block = "f";
  } else if (number === 2 || col <= 2) {
    block = "s";
  } else if (col <= 12) {
    block = "d";
  }
  let state = "Solid";
  if (GAS.includes(number)) {
    state = "Gas";
  } else if (LIQUID.includes(number)) {
    state = "Liquid";
  } else if (number >= 104) {
    state = "Unknown";
  }
  return {
    number,
    symbol,
    name,
    mass,
    category: categoryOf(number),
    row,
    col,
    period,
    group: fBlock ? null : col,
    block,
    state,
  };
});

export const NOTES: Record<number, Notes> = {
  9: {
    text: "The lightest halogen and the most electronegative element. At room temperature it is a pale yellow, highly toxic gas that reacts with nearly all other elements. The name comes from fluorite, a mineral once used as a flux in metalworking. In everyday life it shows up as fluorides in toothpaste, in non-stick PTFE coatings and in refrigerants.",
    props: [
      ["Electron configuration", "[He] 2s² 2p⁵"],
      ["Electronegativity", "3.98 (Pauling)"],
      ["Density", "1.696 g/L (0 °C)"],
      ["Melting point", "−219.67 °C"],
      ["Boiling point", "−188.11 °C"],
      ["Discovered", "1886, Henri Moissan"],
      ["Name origin", "Latin fluere, “to flow”"],
    ],
  },
};

export function getElement(number: number): ChemElement {
  return ELEMENTS[number - 1] ?? ELEMENTS[8];
}

// Keep recognizable material colors even for elements in the same family.
const MATERIAL_HUES: Record<string, number> = {
  C: 220, O: 198, F: 160, Ne: 14, S: 51, Cl: 95,
  Fe: 208, Co: 229, Cu: 23, Ag: 202, I: 268, Au: 43,
};

export function hueOf(element: ChemElement): number {
  const { symbol, category, col, period } = element;
  const offset = (col * 37 + period * 61) % 97 - 48;
  return MATERIAL_HUES[symbol] ?? (CATEGORY_HUE[category] + offset + 360) % 360;
}

const namesRu = `Водород Гелий Литий Бериллий Бор Углерод Азот Кислород Фтор Неон
Натрий Магний Алюминий Кремний Фосфор Сера Хлор Аргон Калий Кальций
Скандий Титан Ванадий Хром Марганец Железо Кобальт Никель Медь Цинк
Галлий Германий Мышьяк Селен Бром Криптон Рубидий Стронций Иттрий Цирконий
Ниобий Молибден Технеций Рутений Родий Палладий Серебро Кадмий Индий Олово
Сурьма Теллур Иод Ксенон Цезий Барий Лантан Церий Празеодим Неодим
Прометий Самарий Европий Гадолиний Тербий Диспрозий Гольмий Эрбий Тулий Иттербий
Лютеций Гафний Тантал Вольфрам Рений Осмий Иридий Платина Золото Ртуть
Таллий Свинец Висмут Полоний Астат Радон Франций Радий Актиний Торий
Протактиний Уран Нептуний Плутоний Америций Кюрий Берклий Калифорний Эйнштейний Фермий
Менделевий Нобелий Лоуренсий Резерфордий Дубний Сиборгий Борий Хассий Мейтнерий Дармштадтий
Рентгений Коперниций Нихоний Флеровий Московий Ливерморий Теннессин Оганесон`.split(/\s+/);

export function elementName(element: ChemElement): string {
  return language() === "ru" ? namesRu[element.number - 1] : element.name;
}
