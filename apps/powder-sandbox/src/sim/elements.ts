export type State = 'none' | 'powder' | 'liquid' | 'gas' | 'solid';
export type Category = 'powder' | 'liquid' | 'gas' | 'solid' | 'explosive' | 'electronic' | 'tools';

/** Stoffdaten pro Aggregatzustand: Index 0 = fest, 1 = flüssig, 2 = gasförmig (Gas-Dichte bei 20 °C) */
type Tri = [number?, number?, number?];

export interface ElementDef {
  key: string;
  name: string;
  desc: string;
  cat: Category;
  state: State;
  color: [number, number, number];
  temp: number;
  /** Dichte in kg/m³ je Zustand (fest, flüssig, gas) – Quellen: Engineering ToolBox, Wikipedia */
  rho?: Tri;
  /** Wärmeleitfähigkeit in W/(m·K) je Zustand */
  k?: Tri;
  melt?: number;
  boil?: number;
  /** Beim Schmelzen entsteht die Schmelze eines anderen Stoffs (z. B. Sand → Glasschmelze) */
  meltsInto?: string;
  /** Eigene Elemente für bestimmte Zustände (z. B. Wasser: fest = Eis, gas = Dampf) */
  forms?: { 0?: string; 1?: string; 2?: string };
  /** Dieses Element ist ein Zustand des genannten Stoffs */
  sub?: string;
  flammable?: number;
  burnTemp?: number;
  explosive?: number;
  conductor?: boolean;
  life?: number;
  breaks?: { p: number; to: string };
  viscosity?: number;
  tool?: boolean;
  hidden?: boolean;
}

export const CATEGORIES: { id: Category; label: string }[] = [
  { id: 'powder', label: 'Pulver' },
  { id: 'liquid', label: 'Flüssigkeiten' },
  { id: 'gas', label: 'Gase' },
  { id: 'solid', label: 'Feststoffe' },
  { id: 'explosive', label: 'Explosiv' },
  { id: 'electronic', label: 'Elektronik' },
  { id: 'tools', label: 'Werkzeuge' },
];

export const ELEMENTS: ElementDef[] = [
  { key: 'NONE', name: 'Luft', desc: '', cat: 'tools', state: 'none', color: [0, 0, 0], temp: 22, hidden: true },
  // Generische Zustandsformen (Stoff steht im ctype)
  { key: 'FRZN', name: 'Erstarrt', desc: '', cat: 'solid', state: 'solid', color: [200, 220, 240], temp: -200, hidden: true },
  { key: 'MELT', name: 'Schmelze', desc: '', cat: 'liquid', state: 'liquid', color: [255, 120, 40], temp: 1500, hidden: true, viscosity: 1 },
  { key: 'VAPR', name: 'Dampf', desc: '', cat: 'gas', state: 'gas', color: [200, 200, 200], temp: 3000, hidden: true },

  // ── Pulver
  { key: 'SAND', name: 'Sand', desc: '1600 kg/m³ · λ 0,25 · schmilzt 1700 °C zu Glas', cat: 'powder', state: 'powder', color: [222, 190, 122], temp: 22, rho: [1600, 2200, 2.6], k: [0.25, 1.5, 0.03], melt: 1700, boil: 2230, meltsInto: 'GLAS' },
  { key: 'SALT', name: 'Salz', desc: '2160 kg/m³ · λ 6,5 · schmilzt 801 °C, siedet 1465 °C', cat: 'powder', state: 'powder', color: [238, 238, 232], temp: 22, rho: [2160, 1550, 2.5], k: [6.5, 0.5, 0.02], melt: 801, boil: 1465 },
  { key: 'SNOW', name: 'Schnee', desc: '300 kg/m³ · λ 0,15 · schmilzt 0 °C', cat: 'powder', state: 'powder', color: [226, 238, 255], temp: -10, rho: [300, 1000, 0.75], k: [0.15, 0.606, 0.025], melt: 0, boil: 100, meltsInto: 'WATR' },
  { key: 'DUST', name: 'Staub', desc: '500 kg/m³ · entzündet sich ab 250 °C', cat: 'powder', state: 'powder', color: [190, 160, 120], temp: 22, rho: [500, 1100, 2], k: [0.08, 0.2, 0.03], melt: 900, boil: 2000, flammable: 0.4, burnTemp: 250 },
  { key: 'ASH', name: 'Asche', desc: '600 kg/m³ · λ 0,07 · verschmilzt bei 1200 °C', cat: 'powder', state: 'powder', color: [118, 114, 110], temp: 22, rho: [600, 2600, 3], k: [0.07, 1.5, 0.03], melt: 1200, boil: 2500, meltsInto: 'STNE' },

  // ── Flüssigkeiten
  { key: 'WATR', name: 'Wasser', desc: '1000 kg/m³ · λ 0,61 · 0 °C / 100 °C', cat: 'liquid', state: 'liquid', color: [40, 110, 230], temp: 22, rho: [917, 1000, 0.75], k: [2.18, 0.606, 0.025], melt: 0, boil: 100, forms: { 0: 'ICE', 2: 'STEM' } },
  { key: 'SLTW', name: 'Salzwasser', desc: '1025 kg/m³ · gefriert −21 °C, siedet 102 °C', cat: 'liquid', state: 'liquid', color: [70, 130, 220], temp: 22, rho: [1000, 1025, 0.75], k: [2.0, 0.6, 0.025], melt: -21, boil: 102 },
  { key: 'OIL', name: 'Öl', desc: '900 kg/m³ · λ 0,15 · siedet 300 °C, brennbar', cat: 'liquid', state: 'liquid', color: [92, 70, 30], temp: 22, rho: [950, 900, 3.5], k: [0.2, 0.15, 0.02], melt: -20, boil: 300, flammable: 0.5, burnTemp: 260, viscosity: 2 },
  { key: 'LAVA', name: 'Lava', desc: '2600 kg/m³ · λ 1,5 · erstarrt unter 1200 °C zu Stein', cat: 'liquid', state: 'liquid', color: [255, 92, 22], temp: 1400, sub: 'STNE', viscosity: 1 },
  { key: 'ACID', name: 'Schwefelsäure', desc: '1840 kg/m³ · siedet 337 °C, zersetzt fast alles', cat: 'liquid', state: 'liquid', color: [130, 250, 60], temp: 22, rho: [1900, 1840, 3.4], k: [0.6, 0.5, 0.02], melt: 10, boil: 337 },
  { key: 'LN2', name: 'Flüssigstickstoff', desc: '808 kg/m³ · siedet −196 °C', cat: 'liquid', state: 'liquid', color: [196, 220, 255], temp: -200, sub: 'NITG' },

  // ── Gase (Dichte bei 20 °C, Luft = 1,204 kg/m³)
  { key: 'STEM', name: 'Wasserdampf', desc: '0,6 kg/m³ bei 100 °C · steigt auf, kondensiert', cat: 'gas', state: 'gas', color: [200, 205, 225], temp: 120, sub: 'WATR' },
  { key: 'SMKE', name: 'Rauch', desc: 'Heiß leichter als Luft, sinkt abgekühlt', cat: 'gas', state: 'gas', color: [78, 78, 82], temp: 180, rho: [1800, 1500, 1.3], k: [0.2, 0.15, 0.025], life: 200 },
  { key: 'FIRE', name: 'Feuer', desc: 'Brennendes Gas (~900 °C) – flackert am Brandherd', cat: 'gas', state: 'gas', color: [255, 140, 40], temp: 900, rho: [1800, 1500, 1.2], k: [0.2, 0.15, 0.08], life: 70 },
  { key: 'GAS', name: 'Methan', desc: '0,67 kg/m³ · leichter als Luft, brennbar', cat: 'gas', state: 'gas', color: [220, 220, 140], temp: 22, rho: [500, 422, 0.668], k: [0.3, 0.19, 0.03], melt: -182, boil: -162, flammable: 1, burnTemp: 540, explosive: 1.2 },
  { key: 'OXYG', name: 'Sauerstoff', desc: '1,33 kg/m³ · schwerer als Luft, facht Feuer an', cat: 'gas', state: 'gas', color: [140, 180, 255], temp: 22, rho: [1426, 1141, 1.331], k: [0.2, 0.15, 0.024], melt: -218, boil: -183 },
  { key: 'HYDR', name: 'Wasserstoff', desc: '0,084 kg/m³ · leichtestes Gas, brennt zu Dampf', cat: 'gas', state: 'gas', color: [235, 240, 255], temp: 22, rho: [86, 71, 0.0838], k: [0.2, 0.1, 0.168], melt: -259, boil: -253, flammable: 1, burnTemp: 500, explosive: 1.5 },
  { key: 'NITG', name: 'Stickstoff', desc: '1,165 kg/m³ · siedet −196 °C, erstarrt −210 °C', cat: 'gas', state: 'gas', color: [150, 160, 200], temp: 22, rho: [1030, 808, 1.165], k: [0.2, 0.14, 0.024], melt: -210, boil: -196, forms: { 1: 'LN2' } },
  { key: 'CO2', name: 'Kohlendioxid', desc: '1,84 kg/m³ · sinkt zu Boden, löscht Feuer', cat: 'gas', state: 'gas', color: [170, 170, 190], temp: 22, rho: [1562, 1101, 1.842], k: [0.6, 0.1, 0.0146], melt: -79, boil: -78 },

  // ── Feststoffe
  { key: 'STNE', name: 'Stein', desc: '2700 kg/m³ · λ 2,5 · schmilzt 1200 °C', cat: 'solid', state: 'solid', color: [130, 130, 135], temp: 22, rho: [2700, 2600, 3], k: [2.5, 1.5, 0.03], melt: 1200, boil: 2500, forms: { 1: 'LAVA' }, breaks: { p: 6, to: 'SAND' } },
  { key: 'METL', name: 'Eisen', desc: '7870 kg/m³ · λ 80 · schmilzt 1538 °C, leitet Strom', cat: 'solid', state: 'solid', color: [150, 158, 170], temp: 22, rho: [7870, 6980, 5], k: [80, 40, 0.03], melt: 1538, boil: 2862, conductor: true },
  { key: 'WOOD', name: 'Holz', desc: '700 kg/m³ · λ 0,15 · entzündet ab 300 °C', cat: 'solid', state: 'solid', color: [130, 85, 45], temp: 22, rho: [700, 1100, 2.5], k: [0.15, 0.2, 0.03], melt: 2000, boil: 2500, flammable: 0.06, burnTemp: 300 },
  { key: 'ICE', name: 'Eis', desc: '917 kg/m³ · λ 2,18 · schmilzt 0 °C', cat: 'solid', state: 'solid', color: [170, 210, 250], temp: -15, sub: 'WATR' },
  { key: 'GLAS', name: 'Glas', desc: '2500 kg/m³ · λ 1,0 · schmilzt 1500 °C, bruchempfindlich', cat: 'solid', state: 'solid', color: [180, 220, 220], temp: 22, rho: [2500, 2300, 3], k: [1.0, 1.5, 0.03], melt: 1500, boil: 2230, breaks: { p: 3, to: 'SAND' } },
  { key: 'COAL', name: 'Kohle', desc: '1350 kg/m³ · λ 0,2 · glüht lange', cat: 'solid', state: 'solid', color: [40, 40, 42], temp: 22, rho: [1350, 1800, 2], k: [0.2, 1.5, 0.03], melt: 3550, boil: 3825, flammable: 0.02, burnTemp: 450 },
  { key: 'PLNT', name: 'Pflanze', desc: 'Wächst mit Wasser, brennbar', cat: 'solid', state: 'solid', color: [40, 170, 55], temp: 22, rho: [1000, 1000, 0.75], k: [0.4, 0.6, 0.025], melt: 1500, boil: 1800, flammable: 0.15, burnTemp: 300 },

  // ── Explosiv
  { key: 'GUNP', name: 'Schießpulver', desc: '1700 kg/m³ · zündet ab 330 °C', cat: 'explosive', state: 'powder', color: [190, 190, 160], temp: 22, rho: [1700, 1600, 2], k: [0.2, 0.2, 0.03], melt: 900, boil: 1500, flammable: 1, burnTemp: 330, explosive: 3 },
  { key: 'C4', name: 'C-4', desc: '1600 kg/m³ · zündet nur durch Funke oder Hitze', cat: 'explosive', state: 'solid', color: [210, 160, 220], temp: 22, rho: [1600, 1500, 2], k: [0.25, 0.2, 0.03], melt: 1000, boil: 1500, flammable: 1, burnTemp: 900, explosive: 9 },
  { key: 'NITR', name: 'Nitroglyzerin', desc: '1600 kg/m³ · explodiert bei Druck oder 200 °C', cat: 'explosive', state: 'liquid', color: [40, 210, 80], temp: 22, rho: [1600, 1600, 7.8], k: [0.2, 0.2, 0.02], melt: 13, boil: 256, flammable: 1, burnTemp: 200, explosive: 6, breaks: { p: 2, to: 'FIRE' }, viscosity: 2 },
  { key: 'THRM', name: 'Thermit', desc: '4000 kg/m³ · reagiert zu flüssigem Eisen (2700 °C)', cat: 'explosive', state: 'powder', color: [180, 110, 90], temp: 22, rho: [4000, 3500, 4], k: [0.5, 1, 0.03], melt: 1550, boil: 2900, flammable: 1, burnTemp: 600 },

  // ── Elektronik
  { key: 'WIRE', name: 'Kupfer', desc: '8960 kg/m³ · λ 400 · schmilzt 1085 °C', cat: 'electronic', state: 'solid', color: [205, 120, 60], temp: 22, rho: [8960, 8020, 5], k: [400, 160, 0.03], melt: 1085, boil: 2562, conductor: true },
  { key: 'BTRY', name: 'Batterie', desc: 'Sendet ständig Funken in Leiter', cat: 'electronic', state: 'solid', color: [80, 200, 120], temp: 22, rho: [3000, 2800, 3], k: [1, 0.8, 0.03], melt: 1300, boil: 2500 },
  { key: 'SPRK', name: 'Funke', desc: 'Auf Metall malen, um Strom auszulösen', cat: 'electronic', state: 'solid', color: [255, 255, 160], temp: 22, tool: true },

  // ── Neue Stoffe
  { key: 'GOLD', name: 'Gold', desc: '19300 kg/m³ · λ 318 · schmilzt 1064 °C, leitet Strom', cat: 'electronic', state: 'solid', color: [235, 190, 60], temp: 22, rho: [19300, 17310, 7], k: [318, 105, 0.03], melt: 1064, boil: 2856, conductor: true },
  { key: 'ALUM', name: 'Aluminium', desc: '2700 kg/m³ · λ 237 · schmilzt 660 °C, leitet Strom', cat: 'solid', state: 'solid', color: [200, 205, 212], temp: 22, rho: [2700, 2375, 1.2], k: [237, 91, 0.03], melt: 660, boil: 2470, conductor: true },
  { key: 'MERC', name: 'Quecksilber', desc: '13534 kg/m³ · λ 8,3 · erstarrt −39 °C, siedet 357 °C', cat: 'liquid', state: 'liquid', color: [180, 185, 195], temp: 22, rho: [14190, 13534, 8.2], k: [30, 8.3, 0.009], melt: -39, boil: 357, conductor: true, viscosity: 3 },
  { key: 'ETHA', name: 'Ethanol', desc: '789 kg/m³ · λ 0,17 · siedet 78 °C, leicht brennbar', cat: 'liquid', state: 'liquid', color: [215, 235, 245], temp: 22, rho: [1025, 789, 1.9], k: [0.25, 0.17, 0.015], melt: -114, boil: 78, flammable: 0.8, burnTemp: 365, viscosity: 5 },
  { key: 'WAX', name: 'Wachs', desc: '900 kg/m³ · λ 0,25 · schmilzt 60 °C, brennbar', cat: 'solid', state: 'solid', color: [240, 225, 180], temp: 22, rho: [900, 780, 4], k: [0.25, 0.15, 0.02], melt: 60, boil: 370, flammable: 0.3, burnTemp: 240 },

  // ── Werkzeuge
  { key: 'HEAT', name: 'Heizen', desc: 'Erwärmt Partikel und Luft', cat: 'tools', state: 'none', color: [255, 90, 40], temp: 0, tool: true },
  { key: 'COOL', name: 'Kühlen', desc: 'Kühlt Partikel und Luft', cat: 'tools', state: 'none', color: [80, 170, 255], temp: 0, tool: true },
  { key: 'ERAS', name: 'Radierer', desc: 'Entfernt Partikel', cat: 'tools', state: 'none', color: [230, 230, 230], temp: 0, tool: true },
  { key: 'WIND', name: 'Wind', desc: 'Ziehen erzeugt Luftströmung', cat: 'tools', state: 'none', color: [160, 220, 200], temp: 0, tool: true },
  { key: 'WALL', name: 'Wand', desc: 'Unzerstörbar, isoliert, blockiert Luft', cat: 'tools', state: 'solid', color: [90, 90, 100], temp: 22, rho: [99999], k: [0] },
];

export const ID: Record<string, number> = Object.fromEntries(ELEMENTS.map((e, i) => [e.key, i]));
