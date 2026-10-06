export type State = 'none' | 'powder' | 'liquid' | 'gas' | 'solid';
export type Category = 'powder' | 'liquid' | 'gas' | 'solid' | 'explosive' | 'electronic' | 'tools';

export interface ElementDef {
  key: string;
  name: string;
  desc: string;
  cat: Category;
  state: State;
  color: [number, number, number];
  density: number;
  conduct: number;
  temp: number;
  high?: { t: number; to: string };
  low?: { t: number; to: string };
  flammable?: number;
  burnTemp?: number;
  explosive?: number;
  conductor?: boolean;
  life?: number;
  breaks?: { p: number; to: string };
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
  { key: 'NONE', name: 'Leer', desc: '', cat: 'tools', state: 'none', color: [0, 0, 0], density: 0, conduct: 0, temp: 22, hidden: true },
  // Pulver
  { key: 'SAND', name: 'Sand', desc: 'Rieselt, schmilzt bei 1700 °C zu Glas', cat: 'powder', state: 'powder', color: [222, 190, 122], density: 1.6, conduct: 0.15, temp: 22, high: { t: 1700, to: 'GLAS' } },
  { key: 'SALT', name: 'Salz', desc: 'Löst sich in Wasser zu Salzwasser', cat: 'powder', state: 'powder', color: [238, 238, 232], density: 2.1, conduct: 0.2, temp: 22, high: { t: 801, to: 'LAVA' } },
  { key: 'SNOW', name: 'Schnee', desc: 'Schmilzt über 0 °C', cat: 'powder', state: 'powder', color: [226, 238, 255], density: 0.9, conduct: 0.3, temp: -10, high: { t: 0, to: 'WATR' } },
  { key: 'DUST', name: 'Staub', desc: 'Leicht entzündlich, verpufft', cat: 'powder', state: 'powder', color: [190, 160, 120], density: 0.8, conduct: 0.1, temp: 22, flammable: 0.4, burnTemp: 250 },
  { key: 'ASH', name: 'Asche', desc: 'Rückstand von Verbrennungen', cat: 'powder', state: 'powder', color: [118, 114, 110], density: 0.7, conduct: 0.1, temp: 22 },
  // Flüssigkeiten
  { key: 'WATR', name: 'Wasser', desc: 'Siedet bei 100 °C, gefriert bei 0 °C', cat: 'liquid', state: 'liquid', color: [40, 110, 230], density: 1.0, conduct: 0.4, temp: 22, high: { t: 100, to: 'STEM' }, low: { t: 0, to: 'ICE' } },
  { key: 'SLTW', name: 'Salzwasser', desc: 'Gefriert erst bei −21 °C', cat: 'liquid', state: 'liquid', color: [70, 130, 220], density: 1.03, conduct: 0.45, temp: 22, high: { t: 102, to: 'STEM' }, low: { t: -21, to: 'ICE' } },
  { key: 'OIL', name: 'Öl', desc: 'Schwimmt auf Wasser, brennt', cat: 'liquid', state: 'liquid', color: [92, 70, 30], density: 0.85, conduct: 0.15, temp: 22, flammable: 0.5, burnTemp: 300 },
  { key: 'LAVA', name: 'Lava', desc: 'Erstarrt unter 1000 °C zu Stein', cat: 'liquid', state: 'liquid', color: [255, 92, 22], density: 2.5, conduct: 0.5, temp: 1300, low: { t: 950, to: 'STNE' } },
  { key: 'ACID', name: 'Säure', desc: 'Zersetzt fast alles außer Glas', cat: 'liquid', state: 'liquid', color: [130, 250, 60], density: 1.1, conduct: 0.3, temp: 22 },
  { key: 'LN2', name: 'Flüssigstickstoff', desc: 'Siedet bei −196 °C, kühlt extrem', cat: 'liquid', state: 'liquid', color: [196, 220, 255], density: 0.8, conduct: 0.6, temp: -200, high: { t: -196, to: 'NITG' } },
  // Gase
  { key: 'STEM', name: 'Dampf', desc: 'Kondensiert unter 99 °C', cat: 'gas', state: 'gas', color: [200, 205, 225], density: 0.3, conduct: 0.3, temp: 120, low: { t: 98, to: 'WATR' } },
  { key: 'SMKE', name: 'Rauch', desc: 'Steigt auf und verfliegt', cat: 'gas', state: 'gas', color: [78, 78, 82], density: 0.5, conduct: 0.1, temp: 150, life: 180 },
  { key: 'FIRE', name: 'Feuer', desc: 'Entzündet Brennbares, braucht Sauerstoff', cat: 'gas', state: 'gas', color: [255, 140, 40], density: 0.2, conduct: 0.6, temp: 900, life: 45 },
  { key: 'GAS', name: 'Erdgas', desc: 'Hoch entzündlich, verpufft', cat: 'gas', state: 'gas', color: [220, 220, 140], density: 0.4, conduct: 0.1, temp: 22, flammable: 1, burnTemp: 450, explosive: 1.2 },
  { key: 'OXYG', name: 'Sauerstoff', desc: 'Facht Feuer an', cat: 'gas', state: 'gas', color: [140, 180, 255], density: 0.6, conduct: 0.1, temp: 22 },
  { key: 'HYDR', name: 'Wasserstoff', desc: 'Leichtestes Gas, verbrennt zu Dampf', cat: 'gas', state: 'gas', color: [235, 240, 255], density: 0.1, conduct: 0.2, temp: 22, flammable: 1, burnTemp: 500, explosive: 1.5 },
  { key: 'NITG', name: 'Stickstoff', desc: 'Träges Gas, verflüssigt unter −196 °C', cat: 'gas', state: 'gas', color: [150, 160, 200], density: 0.55, conduct: 0.15, temp: 22, low: { t: -197, to: 'LN2' } },
  // Feststoffe
  { key: 'STNE', name: 'Stein', desc: 'Schmilzt bei 1200 °C, bricht unter Druck', cat: 'solid', state: 'solid', color: [130, 130, 135], density: 3, conduct: 0.25, temp: 22, high: { t: 1200, to: 'LAVA' }, breaks: { p: 6, to: 'SAND' } },
  { key: 'METL', name: 'Metall', desc: 'Leitet Wärme und Strom, glüht', cat: 'solid', state: 'solid', color: [150, 158, 170], density: 8, conduct: 0.9, temp: 22, conductor: true, high: { t: 1538, to: 'LAVA' } },
  { key: 'WOOD', name: 'Holz', desc: 'Brennt langsam', cat: 'solid', state: 'solid', color: [130, 85, 45], density: 0.7, conduct: 0.1, temp: 22, flammable: 0.06, burnTemp: 400 },
  { key: 'ICE', name: 'Eis', desc: 'Schmilzt über 0 °C', cat: 'solid', state: 'solid', color: [170, 210, 250], density: 0.92, conduct: 0.5, temp: -15, high: { t: 0, to: 'WATR' } },
  { key: 'GLAS', name: 'Glas', desc: 'Säurefest, zerspringt unter Druck', cat: 'solid', state: 'solid', color: [180, 220, 220], density: 2.5, conduct: 0.3, temp: 22, high: { t: 1500, to: 'LAVA' }, breaks: { p: 3, to: 'SAND' } },
  { key: 'COAL', name: 'Kohle', desc: 'Glüht lange und heiß', cat: 'solid', state: 'solid', color: [40, 40, 42], density: 1.4, conduct: 0.2, temp: 22, flammable: 0.02, burnTemp: 600 },
  { key: 'PLNT', name: 'Pflanze', desc: 'Wächst mit Wasser, brennbar', cat: 'solid', state: 'solid', color: [40, 170, 55], density: 1, conduct: 0.2, temp: 22, flammable: 0.15, burnTemp: 300 },
  // Explosiv
  { key: 'GUNP', name: 'Schießpulver', desc: 'Explodiert bei Hitze', cat: 'explosive', state: 'powder', color: [190, 190, 160], density: 1.4, conduct: 0.2, temp: 22, flammable: 1, burnTemp: 380, explosive: 3 },
  { key: 'C4', name: 'C-4', desc: 'Stabil, zündet nur durch Funke oder Hitze', cat: 'explosive', state: 'solid', color: [210, 160, 220], density: 1.6, conduct: 0.1, temp: 22, flammable: 1, burnTemp: 900, explosive: 9 },
  { key: 'NITR', name: 'Nitroglyzerin', desc: 'Flüssig, explodiert bei Druck oder Hitze', cat: 'explosive', state: 'liquid', color: [40, 210, 80], density: 1.2, conduct: 0.3, temp: 22, flammable: 1, burnTemp: 200, explosive: 6, breaks: { p: 2, to: 'FIRE' } },
  { key: 'THRM', name: 'Thermit', desc: 'Brennt mit 2700 °C, schmilzt Metall', cat: 'explosive', state: 'powder', color: [180, 110, 90], density: 2, conduct: 0.2, temp: 22, flammable: 1, burnTemp: 600 },
  // Elektronik
  { key: 'WIRE', name: 'Kupferdraht', desc: 'Leitet Funken sehr schnell', cat: 'electronic', state: 'solid', color: [205, 120, 60], density: 8.9, conduct: 0.95, temp: 22, conductor: true, high: { t: 1085, to: 'LAVA' } },
  { key: 'BTRY', name: 'Batterie', desc: 'Sendet ständig Funken in Leiter', cat: 'electronic', state: 'solid', color: [80, 200, 120], density: 3, conduct: 0.3, temp: 22 },
  { key: 'SPRK', name: 'Funke', desc: 'Auf Metall malen, um Strom auszulösen', cat: 'electronic', state: 'solid', color: [255, 255, 160], density: 8, conduct: 0.9, temp: 22, tool: true },
  // Werkzeuge
  { key: 'HEAT', name: 'Heizen', desc: 'Erwärmt Partikel', cat: 'tools', state: 'none', color: [255, 90, 40], density: 0, conduct: 0, temp: 0, tool: true },
  { key: 'COOL', name: 'Kühlen', desc: 'Kühlt Partikel', cat: 'tools', state: 'none', color: [80, 170, 255], density: 0, conduct: 0, temp: 0, tool: true },
  { key: 'ERAS', name: 'Radierer', desc: 'Entfernt Partikel', cat: 'tools', state: 'none', color: [230, 230, 230], density: 0, conduct: 0, temp: 0, tool: true },
  { key: 'WIND', name: 'Wind', desc: 'Ziehen erzeugt Luftströmung', cat: 'tools', state: 'none', color: [160, 220, 200], density: 0, conduct: 0, temp: 0, tool: true },
  { key: 'WALL', name: 'Wand', desc: 'Unzerstörbar, isoliert', cat: 'tools', state: 'solid', color: [90, 90, 100], density: 99, conduct: 0, temp: 22 },
];

export const ID: Record<string, number> = Object.fromEntries(ELEMENTS.map((e, i) => [e.key, i]));
