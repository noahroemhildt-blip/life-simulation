import { periodicElements } from './periodicelements';
import { compoundElements } from './compounds';

export type State = 'none' | 'powder' | 'liquid' | 'gas' | 'solid' | 'energy';
export type Category = 'powder' | 'liquid' | 'gas' | 'solid' | 'explosive' | 'electronic' | 'logic' | 'nuclear' | 'tools' | 'life' | 'element';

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
  breaks?: { p: number; to: string; /** Bruchverhalten: spröde (Standard), zäh (verformt/erwärmt sich), faserig (Splitter) */ mode?: 'brittle' | 'ductile' | 'fibrous' };
  viscosity?: number;
  /** Verdampfungsenthalpie in kJ/mol (Clausius-Clapeyron); Standard: Trouton-Regel */
  hvap?: number;
  /** Kritische Temperatur in °C; Standard: Guldberg-Regel 1,5·Tb */
  crit?: number;
  tool?: boolean;
  /** Spaltwahrscheinlichkeit bei Treffer durch ein thermisches (langsames) Neutron */
  fissile?: number;
  /** Abbremsung schneller Neutronen pro Stoß (Moderator, 0..1) */
  moderator?: number;
  /** Neutronen-Einfangwahrscheinlichkeit pro Treffer */
  absorber?: number;
  /** Spontaner Zerfall: Wahrscheinlichkeit pro Frame, ein Neutron auszusenden */
  decay?: number;
  /** Zerfallswärme in °C pro Frame */
  selfHeat?: number;
  /** Halbleiter: leitet erst oberhalb dieser Temperatur */
  semiconductor?: number;
  /** Heizdraht: erhitzt sich unter Strom */
  heater?: number;
  hidden?: boolean;
  /** Poröser Feststoff: zerfällt unter extremem Druck zu Schutt/Staub, eingeschlossene Luft beschleunigt den Bruch */
  porous?: boolean;
}

export const CATEGORIES: { id: Category; label: string }[] = [
  { id: 'powder', label: 'Powder' },
  { id: 'liquid', label: 'Liquid' },
  { id: 'gas', label: 'Gas' },
  { id: 'solid', label: 'Solid' },
  { id: 'life', label: 'Life' },
  { id: 'explosive', label: 'Explosive' },
  { id: 'electronic', label: 'Electronic' },
  { id: 'logic', label: 'Logic' },
  { id: 'nuclear', label: 'Nuclear' },
  { id: 'tools', label: 'Tools' },
];

export const ELEMENTS: ElementDef[] = [
  { key: 'NONE', name: 'Air', desc: '', cat: 'tools', state: 'none', color: [0, 0, 0], temp: 22, hidden: true },
  // Generische Zustandsformen (Stoff steht im ctype)
  { key: 'FRZN', name: 'Frozen', desc: '', cat: 'solid', state: 'solid', color: [200, 220, 240], temp: -200, hidden: true },
  { key: 'MELT', name: 'Melt', desc: '', cat: 'liquid', state: 'liquid', color: [255, 120, 40], temp: 1500, hidden: true, viscosity: 1 },
  { key: 'PWDR', name: 'Powder', desc: '', cat: 'powder', state: 'powder', color: [150, 150, 150], temp: 22, hidden: true },
  { key: 'DSTG', name: 'Dust cloud', desc: '', cat: 'gas', state: 'gas', color: [160, 150, 140], temp: 22, rho: [2000, 2000, 1.6], k: [0.1, 0.1, 0.03], life: 140, hidden: true },
  { key: 'VAPR', name: 'Vapor', desc: '', cat: 'gas', state: 'gas', color: [200, 200, 200], temp: 3000, hidden: true },

  // ── Pulver
  { key: 'SAND', name: 'Sand', desc: '1600 kg/m³ · λ 0.25 · melts at 1700 °C into glass', cat: 'powder', state: 'powder', color: [222, 190, 122], temp: 22, rho: [1600, 2200, 2.6], k: [0.25, 1.5, 0.03], melt: 1700, boil: 2230, meltsInto: 'GLAS' },
  { key: 'SALT', name: 'Salt', desc: '2160 kg/m³ · λ 6.5 · melts at 801 °C, boils at 1465 °C', cat: 'powder', state: 'powder', color: [238, 238, 232], temp: 22, rho: [2160, 1550, 2.5], k: [6.5, 0.5, 0.02], melt: 801, boil: 1465, hvap: 171, crit: 3627 },
  { key: 'SNOW', name: 'Snow', desc: '300 kg/m³ · λ 0.15 · melts at 0 °C', cat: 'powder', state: 'powder', color: [226, 238, 255], temp: -10, rho: [300, 1000, 0.75], k: [0.15, 0.606, 0.025], melt: 0, boil: 100, meltsInto: 'WATR', moderator: 0.35 },
  { key: 'DUST', name: 'Dust', desc: '500 kg/m³ · ignites above 250 °C', cat: 'powder', state: 'powder', color: [190, 160, 120], temp: 22, rho: [500, 1100, 2], k: [0.08, 0.2, 0.03], melt: 900, boil: 2000, flammable: 0.4, burnTemp: 250 },
  { key: 'ASH', name: 'Ash', desc: '600 kg/m³ · λ 0.07 · fuses at 1200 °C', cat: 'powder', state: 'powder', color: [118, 114, 110], temp: 22, rho: [600, 2600, 3], k: [0.07, 1.5, 0.03], melt: 1200, boil: 2500, meltsInto: 'STNE' },
  { key: 'IRNP', name: 'Iron powder', desc: '7870 kg/m³ · heavy, pulled by electromagnets, rusts near water, burns with sparks', cat: 'powder', state: 'powder', color: [105, 108, 115], temp: 22, rho: [4000, 6980, 5], k: [20, 40, 0.03], melt: 1538, boil: 2862, conductor: true, flammable: 0.15, burnTemp: 800 },
  { key: 'RUST', name: 'Rust', desc: '5240 kg/m³ · iron oxide, crumbly', cat: 'powder', state: 'powder', color: [150, 70, 35], temp: 22, rho: [2500, 4000, 5], k: [1, 1, 0.03], melt: 1565, boil: 3400 },

  // ── Flüssigkeiten
  { key: 'WATR', name: 'Water', desc: '1000 kg/m³ · λ 0.61 · 0 °C / 100 °C', cat: 'liquid', state: 'liquid', color: [40, 110, 230], temp: 22, rho: [917, 1000, 0.75], k: [2.18, 0.606, 0.025], melt: 0, boil: 100, forms: { 0: 'ICE', 2: 'STEM' }, hvap: 40.66, crit: 373.9, moderator: 0.5 },
  { key: 'SLTW', name: 'Salt water', desc: '1025 kg/m³ · freezes at −21 °C, boils at 102 °C', cat: 'liquid', state: 'liquid', color: [70, 130, 220], temp: 22, rho: [1000, 1025, 0.75], k: [2.0, 0.6, 0.025], melt: -21, boil: 102, hvap: 40.7, crit: 374 },
  { key: 'OIL', name: 'Oil', desc: '900 kg/m³ · λ 0.15 · boils at 300 °C, flammable', cat: 'liquid', state: 'liquid', color: [92, 70, 30], temp: 22, rho: [950, 900, 3.5], k: [0.2, 0.15, 0.02], melt: -20, boil: 300, flammable: 0.5, burnTemp: 260, viscosity: 2, hvap: 55, crit: 450 },
  { key: 'HOIL', name: 'Heavy oil', desc: '980 kg/m³ · very viscous, barely floats on water, flammable', cat: 'liquid', state: 'liquid', color: [45, 35, 20], temp: 22, rho: [1010, 980, 4], k: [0.2, 0.13, 0.02], melt: -5, boil: 350, flammable: 0.4, burnTemp: 300, viscosity: 0.6, hvap: 70, crit: 520 },
  { key: 'TAR', name: 'Tar', desc: '1200 kg/m³ · extremely viscous, sinks in water, flammable', cat: 'liquid', state: 'liquid', color: [28, 24, 22], temp: 22, rho: [1250, 1200, 4], k: [0.2, 0.17, 0.02], melt: -15, boil: 400, flammable: 0.3, burnTemp: 330, viscosity: 0.3, hvap: 80, crit: 600 },
  { key: 'LAVA', name: 'Lava', desc: '2600 kg/m³ · λ 1.5 · solidifies below 1200 °C into stone', cat: 'liquid', state: 'liquid', color: [255, 92, 22], temp: 1900, sub: 'STNE', viscosity: 1 },
  { key: 'ACID', name: 'Sulfuric acid', desc: '1840 kg/m³ · boils at 337 °C, corrodes almost everything', cat: 'liquid', state: 'liquid', color: [130, 250, 60], temp: 22, rho: [1900, 1840, 3.4], k: [0.6, 0.5, 0.02], melt: 10, boil: 337, hvap: 50, crit: 651 },
  { key: 'LN2', name: 'Liquid nitrogen', desc: '808 kg/m³ · boils at −196 °C', cat: 'liquid', state: 'liquid', color: [196, 220, 255], temp: -200, sub: 'NITG' },

  // ── Gase (Dichte bei 20 °C, Luft = 1,204 kg/m³)
  { key: 'STEM', name: 'Steam', desc: '0.6 kg/m³ at 100 °C · rises, condenses', cat: 'gas', state: 'gas', color: [200, 205, 225], temp: 120, sub: 'WATR' },
  { key: 'SMKE', name: 'Smoke', desc: 'Lighter than air when hot, sinks as it cools', cat: 'gas', state: 'gas', color: [78, 78, 82], temp: 180, rho: [1800, 1500, 1.3], k: [0.2, 0.15, 0.025], life: 260 },
  { key: 'FIRE', name: 'Fire', desc: 'Burning gas (422 °C) · dies to smoke, extinguished by water', cat: 'gas', state: 'gas', color: [255, 140, 40], temp: 422, rho: [1800, 1500, 1.2], k: [0.2, 0.15, 0.08], life: 145 },
  { key: 'GAS', name: 'Methane', desc: '0.67 kg/m³ · lighter than air, flammable', cat: 'gas', state: 'gas', color: [220, 220, 140], temp: 22, rho: [500, 422, 0.668], k: [0.3, 0.19, 0.03], melt: -182, boil: -162, flammable: 1, burnTemp: 300, explosive: 1.2, hvap: 8.19, crit: -82.6 },
  { key: 'OXYG', name: 'Oxygen', desc: '1.33 kg/m³ · heavier than air, fuels fire', cat: 'gas', state: 'gas', color: [140, 180, 255], temp: 22, rho: [1426, 1141, 1.331], k: [0.2, 0.15, 0.024], melt: -218, boil: -183, forms: { 1: 'LOXY' }, hvap: 6.82, crit: -118.6 },
  { key: 'HYDR', name: 'Hydrogen', desc: '0.084 kg/m³ · lightest gas, burns to steam', cat: 'gas', state: 'gas', color: [235, 240, 255], temp: 22, rho: [86, 71, 0.0838], k: [0.2, 0.1, 0.168], melt: -259, boil: -253, flammable: 1, burnTemp: 500, explosive: 1.5, hvap: 0.904, crit: -240 },
  { key: 'NITG', name: 'Nitrogen', desc: '1.165 kg/m³ · boils at −196 °C, freezes at −210 °C', cat: 'gas', state: 'gas', color: [150, 160, 200], temp: 22, rho: [1030, 808, 1.165], k: [0.2, 0.14, 0.024], melt: -210, boil: -196, forms: { 1: 'LN2' }, hvap: 5.57, crit: -147 },
  { key: 'CO2', name: 'Carbon dioxide', desc: '1.84 kg/m³ · sinks to the ground, extinguishes fire', cat: 'gas', state: 'gas', color: [170, 170, 190], temp: 22, rho: [1562, 1101, 1.842], k: [0.6, 0.1, 0.0146], melt: -79, boil: -78, forms: { 0: 'DRYI' }, hvap: 25.2, crit: 31 },

  // ── Feststoffe
  { key: 'STNE', name: 'Stone', desc: '2700 kg/m³ · λ 2.5 · melts at 1200 °C', cat: 'solid', state: 'solid', color: [130, 130, 135], temp: 22, rho: [2700, 2600, 3], k: [2.5, 0.4, 0.03], melt: 1200, boil: 2500, forms: { 1: 'LAVA' }, breaks: { p: 6, to: 'SAND', mode: 'brittle' } },
  { key: 'METL', name: 'Iron', desc: '7870 kg/m³ · λ 80 · melts at 1538 °C, conducts electricity', cat: 'solid', state: 'solid', color: [150, 158, 170], temp: 22, rho: [7870, 6980, 5], k: [80, 40, 0.03], melt: 1538, boil: 2862, conductor: true, hvap: 340, crit: 8977, absorber: 0.05 },
  { key: 'WOOD', name: 'Wood', desc: '700 kg/m³ · λ 0.15 · ignites at 600 °C or from a flame', cat: 'solid', state: 'solid', color: [130, 85, 45], temp: 22, rho: [700, 1100, 2.5], k: [0.15, 0.2, 0.03], melt: 2000, boil: 2500, flammable: 0.06, burnTemp: 600, porous: true, hidden: true, breaks: { p: 12, to: 'PWDR', mode: 'fibrous' } },
  { key: 'ICE', name: 'Ice', desc: '917 kg/m³ · λ 2.18 · melts at 0 °C', cat: 'solid', state: 'solid', color: [170, 210, 250], temp: -15, sub: 'WATR', breaks: { p: 4, to: 'SNOW', mode: 'brittle' }, moderator: 0.5 },
  { key: 'GLAS', name: 'Glass', desc: '2500 kg/m³ · λ 1.0 · melts at 1500 °C, fragile', cat: 'solid', state: 'solid', color: [180, 220, 220], temp: 22, rho: [2500, 2300, 3], k: [1.0, 1.5, 0.03], melt: 1500, boil: 2230, breaks: { p: 3, to: 'SAND', mode: 'brittle' } },
  { key: 'COAL', name: 'Coal', desc: '1350 kg/m³ · λ 0.2 · glows for a long time', cat: 'solid', state: 'solid', color: [40, 40, 42], temp: 22, rho: [1350, 1800, 2], k: [0.2, 1.5, 0.03], melt: 3550, boil: 3825, porous: true },
  { key: 'PLNT', name: 'Plant', desc: 'Grass and leaves · spreads over moist ground, dies without water or wood nearby, flammable', cat: 'life', state: 'solid', color: [40, 170, 55], temp: 22, rho: [1000, 1000, 0.75], k: [0.4, 0.6, 0.025], melt: 1500, boil: 1800, flammable: 0.15, burnTemp: 300, hidden: true },

  // ── Explosiv
  { key: 'GUNP', name: 'Gunpowder', desc: '1700 kg/m³ · ignites at 400 °C', cat: 'explosive', state: 'powder', color: [190, 190, 160], temp: 22, rho: [1700, 1600, 2], k: [0.2, 0.2, 0.03], melt: 900, boil: 1500, flammable: 1, burnTemp: 400, explosive: 3 },
  { key: 'C4', name: 'C-4', desc: '1600 kg/m³ · ignites only by spark or heat', cat: 'explosive', state: 'solid', color: [210, 160, 220], temp: 22, rho: [1600, 1500, 2], k: [0.25, 0.2, 0.03], melt: 1000, boil: 1500, flammable: 1, burnTemp: 900, explosive: 6.7 },
  { key: 'NITR', name: 'Nitroglycerin', desc: '1600 kg/m³ · explodes under pressure or at 200 °C', cat: 'explosive', state: 'liquid', color: [40, 210, 80], temp: 22, rho: [1600, 1600, 7.8], k: [0.2, 0.2, 0.02], melt: 13, boil: 256, flammable: 1, burnTemp: 400, explosive: 6.3, breaks: { p: 2, to: 'FIRE' }, viscosity: 2 },
  { key: 'THRM', name: 'Thermite', desc: '4000 kg/m³ · reacts to liquid iron (2700 °C)', cat: 'explosive', state: 'powder', color: [180, 110, 90], temp: 22, rho: [4000, 3500, 4], k: [0.5, 1, 0.03], melt: 1550, boil: 2900, flammable: 1, burnTemp: 600 },

  // ── Elektronik
  { key: 'WIRE', name: 'Copper', desc: '8960 kg/m³ · λ 400 · melts at 1085 °C', cat: 'electronic', state: 'solid', color: [205, 120, 60], temp: 22, rho: [8960, 8020, 5], k: [400, 160, 0.03], melt: 1085, boil: 2562, conductor: true, hvap: 300, crit: 7350, absorber: 0.04 },
  { key: 'BTRY', name: 'Battery', desc: 'Constantly emits sparks into conductors', cat: 'electronic', state: 'solid', color: [80, 200, 120], temp: 22, rho: [3000, 2800, 3], k: [1, 0.8, 0.03], melt: 1300, boil: 2500 },
  { key: 'SPRK', name: 'Power on', desc: 'Switches electronics on for a few steps · no heat, no ignition', cat: 'electronic', state: 'solid', color: [255, 255, 160], temp: 22, tool: true },

  // ── Neue Stoffe
  { key: 'GOLD', name: 'Gold', desc: '19300 kg/m³ · λ 318 · melts at 1064 °C, conducts electricity', cat: 'electronic', state: 'solid', color: [235, 190, 60], temp: 22, rho: [19300, 17310, 7], k: [318, 105, 0.03], melt: 1064, boil: 2856, conductor: true, hvap: 324, crit: 6977, absorber: 0.1 },
  { key: 'ALUM', name: 'Aluminum', desc: '2700 kg/m³ · λ 237 · melts at 660 °C, conducts electricity', cat: 'solid', state: 'solid', color: [200, 205, 212], temp: 22, rho: [2700, 2375, 1.2], k: [237, 91, 0.03], melt: 660, boil: 2470, conductor: true, hvap: 294, crit: 6427 },
  { key: 'MERC', name: 'Mercury', desc: '13534 kg/m³ · λ 8.3 · freezes at −39 °C, boils at 357 °C', cat: 'liquid', state: 'liquid', color: [180, 185, 195], temp: 22, rho: [14190, 13534, 8.2], k: [30, 8.3, 0.009], melt: -39, boil: 357, conductor: true, viscosity: 3, hvap: 59.1, crit: 1477 },
  { key: 'ETHA', name: 'Ethanol', desc: '789 kg/m³ · λ 0.17 · boils at 78 °C, highly flammable', cat: 'liquid', state: 'liquid', color: [215, 235, 245], temp: 22, rho: [1025, 789, 1.9], k: [0.25, 0.17, 0.015], melt: -114, boil: 78, flammable: 0.8, burnTemp: 365, viscosity: 5, hvap: 38.56, crit: 241 },
  { key: 'BENZ', name: 'Gasoline', desc: '740 kg/m³ · boils at ~95 °C, very volatile, highly flammable', cat: 'liquid', state: 'liquid', color: [235, 215, 150], temp: 22, rho: [800, 740, 3.9], k: [0.15, 0.12, 0.015], melt: -60, boil: 95, flammable: 1, burnTemp: 250, viscosity: 6, hvap: 33, crit: 280 },
  { key: 'WAX', name: 'Wax', desc: '900 kg/m³ · λ 0.25 · melts at 60 °C, flammable', cat: 'solid', state: 'solid', color: [240, 225, 180], temp: 22, rho: [900, 780, 4], k: [0.25, 0.15, 0.02], melt: 60, boil: 370, flammable: 0.3, burnTemp: 400 },

  // ── Elektronik (neu)
  { key: 'SILI', name: 'Silicon', desc: '2330 kg/m³ · λ 148 · semiconductor, conducts only above 100 °C', cat: 'electronic', state: 'solid', color: [90, 100, 125], temp: 22, rho: [2330, 2570, 2], k: [148, 60, 0.03], melt: 1414, boil: 3265, semiconductor: 100 },
  { key: 'SLVR', name: 'Silver', desc: '10490 kg/m³ · λ 429 · best conductor, melts at 962 °C', cat: 'electronic', state: 'solid', color: [215, 220, 228], temp: 22, rho: [10490, 9320, 6], k: [429, 175, 0.03], melt: 962, boil: 2162, conductor: true, hvap: 255, crit: 6100, absorber: 0.2 },
  { key: 'TUNG', name: 'Tungsten', desc: '19250 kg/m³ · λ 173 · melts only at 3422 °C · excellent conductor, no self-heating under current', cat: 'electronic', state: 'solid', color: [120, 125, 135], temp: 22, rho: [19250, 17600, 8], k: [173, 70, 0.03], melt: 3422, boil: 5555, conductor: true, hvap: 774, crit: 13500 },
  { key: 'NICR', name: 'Heating wire', desc: 'Nichrome · 8400 kg/m³ · λ 11 · glows under current', cat: 'electronic', state: 'solid', color: [160, 120, 110], temp: 22, rho: [8400, 7800, 6], k: [11.3, 8, 0.03], melt: 1400, boil: 2700, conductor: true, heater: 60 },
  { key: 'INSL', name: 'Rubber', desc: '1100 kg/m³ · λ 0.16 · insulator, melts at 180 °C', cat: 'electronic', state: 'solid', color: [50, 45, 50], temp: 22, rho: [1100, 1000, 3], k: [0.16, 0.13, 0.02], melt: 180, boil: 400, flammable: 0.1, burnTemp: 350 },
  { key: 'LEAD', name: 'Lead', desc: '11340 kg/m³ · λ 35 · melts at 327 °C, radiation shielding', cat: 'electronic', state: 'solid', color: [95, 100, 115], temp: 22, rho: [11340, 10660, 7], k: [35, 16, 0.03], melt: 327, boil: 1749, conductor: true, absorber: 0.15, hvap: 179.5, crit: 4777 },
  { key: 'GRPH', name: 'Graphite', desc: '2260 kg/m³ · λ 150 · conducts, slows neutrons', cat: 'electronic', state: 'solid', color: [55, 58, 62], temp: 22, rho: [2260, 1800, 2], k: [150, 30, 0.03], melt: 3650, boil: 4200, conductor: true, moderator: 0.45, absorber: 0.002, flammable: 0.01, burnTemp: 700 },
  { key: 'CADM', name: 'Cadmium', desc: '8650 kg/m³ · λ 97 · control rod, absorbs neutrons', cat: 'electronic', state: 'solid', color: [175, 180, 200], temp: 22, rho: [8650, 8000, 6], k: [97, 40, 0.03], melt: 321, boil: 767, conductor: true, absorber: 0.9, hvap: 99.9, crit: 2700 },

  // ── Nuklear
  { key: 'URAN', name: 'Uranium', desc: '19100 kg/m³ · λ 27 · fissile, decays slowly', cat: 'nuclear', state: 'solid', color: [90, 140, 60], temp: 22, rho: [19100, 17300, 8], k: [27, 20, 0.03], melt: 1132, boil: 4131, fissile: 0.6, decay: 0.0003, selfHeat: 0.02 },
  { key: 'PLUT', name: 'Plutonium', desc: '19800 kg/m³ · λ 6.7 · highly fissile, warm', cat: 'nuclear', state: 'solid', color: [130, 80, 120], temp: 22, rho: [19800, 16630, 8], k: [6.7, 6, 0.03], melt: 640, boil: 3228, fissile: 0.85, decay: 0.001, selfHeat: 0.5 },
  { key: 'THOR', name: 'Thorium', desc: '11700 kg/m³ · λ 54 · breeds into uranium', cat: 'nuclear', state: 'solid', color: [110, 110, 90], temp: 22, rho: [11700, 10500, 7], k: [54, 30, 0.03], melt: 1750, boil: 4788, decay: 0.00005 },
  { key: 'POLO', name: 'Polonium', desc: '9200 kg/m³ · λ 20 · extremely hot α emitter', cat: 'nuclear', state: 'powder', color: [190, 200, 160], temp: 22, rho: [9200, 9400, 7], k: [20, 15, 0.03], melt: 254, boil: 962, decay: 0.0005, selfHeat: 0.6 },
  { key: 'RADN', name: 'Radon', desc: '9.73 kg/m³ · heavy radioactive gas', cat: 'nuclear', state: 'gas', color: [130, 230, 170], temp: 22, rho: [4400, 4400, 9.73], k: [0.1, 0.1, 0.0036], melt: -71, boil: -62, decay: 0.002, hvap: 18.1, crit: 104 },
  { key: 'NWAS', name: 'Nuclear waste', desc: 'Fission products · 9000 kg/m³ · radiates and heats', cat: 'nuclear', state: 'powder', color: [60, 200, 70], temp: 22, rho: [9000, 8000, 6], k: [5, 4, 0.03], melt: 1400, boil: 3000, decay: 0.0008, selfHeat: 0.15, absorber: 0.1 },
  { key: 'NEUT', name: 'Neutron', desc: 'Neutral, penetrates matter, splits uranium', cat: 'nuclear', state: 'energy', color: [120, 200, 255], temp: 22, life: 400 },
  { key: 'PROT', name: 'Proton', desc: 'Positively charged, gets slowed down → hydrogen', cat: 'nuclear', state: 'energy', color: [255, 110, 110], temp: 22, life: 300 },
  { key: 'ELEC', name: 'Electron', desc: 'Negatively charged, flows through conductors, stopped by insulators', cat: 'nuclear', state: 'energy', color: [230, 230, 120], temp: 22, life: 200 },
  { key: 'PHOT', name: 'Photon', desc: 'Light/γ radiation, passes through glass, water, ice and gases', cat: 'nuclear', state: 'energy', color: [255, 255, 255], temp: 22, life: 160 },
  { key: 'DEUT', name: 'Deuterium', desc: '0.17 kg/m³ · fuses above 3000 °C into helium', cat: 'nuclear', state: 'gas', color: [200, 160, 255], temp: 22, rho: [195, 163, 0.168], k: [0.2, 0.1, 0.13], melt: -254, boil: -249, flammable: 1, burnTemp: 570, hvap: 1.23, crit: -234.8 },
  { key: 'HELI', name: 'Helium', desc: '0.166 kg/m³ · noble gas, rises strongly', cat: 'nuclear', state: 'gas', color: [255, 220, 200], temp: 22, rho: [187, 125, 0.166], k: [0.1, 0.03, 0.151], melt: -272, boil: -269, hvap: 0.083, crit: -267.96 },
  { key: 'HEVW', name: 'Heavy water', desc: '1107 kg/m³ · λ 0.6 · moderator with little neutron capture', cat: 'nuclear', state: 'liquid', color: [60, 90, 200], temp: 22, rho: [1018, 1107, 0.8], k: [2.2, 0.6, 0.025], melt: 3.8, boil: 101.4, moderator: 0.5, absorber: 0.001, hvap: 41.6, crit: 370.7 },
  { key: 'BORN', name: 'Boron', desc: '2340 kg/m³ · λ 27 · neutron absorber', cat: 'nuclear', state: 'powder', color: [140, 100, 70], temp: 22, rho: [2340, 2080, 2], k: [27, 10, 0.03], melt: 2076, boil: 3927, absorber: 0.8 },

  // ── Weitere Stoffe
  { key: 'MGNS', name: 'Magnesium', desc: '1738 kg/m³ · λ 156 · burns brilliant white (3000 °C)', cat: 'solid', state: 'powder', color: [205, 205, 210], temp: 22, rho: [1738, 1584, 1.5], k: [156, 80, 0.03], melt: 650, boil: 1091, conductor: true, flammable: 0.5, burnTemp: 470, hvap: 128, crit: 3300 },
  { key: 'SODM', name: 'Sodium', desc: '968 kg/m³ · λ 142 · reacts violently with water', cat: 'solid', state: 'solid', color: [225, 225, 200], temp: 22, rho: [968, 927, 0.9], k: [142, 86, 0.03], melt: 98, boil: 883, conductor: true, hvap: 97.4, crit: 2300 },
  { key: 'PHOS', name: 'Phosphorus', desc: '1820 kg/m³ · λ 0.24 · ignites at 34 °C', cat: 'powder', state: 'powder', color: [240, 240, 190], temp: 22, rho: [1820, 1740, 5], k: [0.24, 0.2, 0.02], melt: 44, boil: 280, flammable: 0.8, burnTemp: 34, hvap: 12.4, crit: 721 },
  { key: 'SULF', name: 'Sulfur', desc: '2070 kg/m³ · λ 0.2 · melts at 115 °C, flammable', cat: 'powder', state: 'powder', color: [235, 215, 40], temp: 22, rho: [2070, 1820, 3], k: [0.2, 0.15, 0.02], melt: 115, boil: 445, flammable: 0.3, burnTemp: 230, hvap: 45, crit: 1041 },
  { key: 'CNCR', name: 'Concrete', desc: '2400 kg/m³ · λ 1.7 · breaks under high pressure', cat: 'solid', state: 'solid', color: [160, 160, 155], temp: 22, rho: [2400, 2500, 3], k: [1.7, 1.4, 0.03], melt: 1500, boil: 2500, breaks: { p: 9, to: 'STNE', mode: 'brittle' }, absorber: 0.03, porous: true },
  { key: 'TITN', name: 'Titanium', desc: '4506 kg/m³ · λ 22 · strong and light, melts at 1668 °C', cat: 'solid', state: 'solid', color: [170, 175, 185], temp: 22, rho: [4506, 4110, 4], k: [22, 15, 0.03], melt: 1668, boil: 3287, conductor: true, hvap: 425, crit: 9000 },
  { key: 'BRCK', name: 'Brick', desc: '1900 kg/m³ · λ 0.7 · heat resistant up to 1600 °C', cat: 'solid', state: 'solid', color: [170, 80, 55], temp: 22, rho: [1900, 2400, 3], k: [0.7, 1.2, 0.03], melt: 1600, boil: 2500, breaks: { p: 7, to: 'SAND', mode: 'brittle' }, porous: true },
  { key: 'PLST', name: 'Plastic', desc: '950 kg/m³ · λ 0.3 · melts at 160 °C, burns sooty', cat: 'solid', state: 'solid', color: [230, 240, 250], temp: 22, rho: [950, 800, 3], k: [0.3, 0.2, 0.02], melt: 160, boil: 400, flammable: 0.2, burnTemp: 350 },
  { key: 'AMMO', name: 'Ammonia', desc: '0.73 kg/m³ · boils at −33 °C, lighter than air', cat: 'gas', state: 'gas', color: [210, 230, 255], temp: 22, rho: [817, 682, 0.73], k: [0.5, 0.5, 0.024], melt: -78, boil: -33, hvap: 23.35, crit: 132.4 },
  { key: 'CHLR', name: 'Chlorine', desc: '3.2 kg/m³ · heavy gas, forms salt with sodium', cat: 'gas', state: 'gas', color: [190, 230, 90], temp: 22, rho: [2030, 1560, 3.2], k: [0.2, 0.13, 0.009], melt: -101, boil: -34, hvap: 20.4, crit: 143.8 },

  { key: 'LITH', name: 'Lithium', desc: '534 kg/m³ · λ 85 · lightest metal, reacts with water', cat: 'electronic', state: 'solid', color: [200, 195, 205], temp: 22, rho: [534, 512, 0.5], k: [85, 45, 0.03], melt: 181, boil: 1342, conductor: true, hvap: 147, crit: 2950 },
  { key: 'NEON', name: 'Neon', desc: '0.9 kg/m³ · noble gas, glows red under current', cat: 'gas', state: 'gas', color: [255, 90, 70], temp: 22, rho: [1444, 1207, 0.9], k: [0.1, 0.1, 0.049], melt: -249, boil: -246, hvap: 1.71, crit: -228.7 },

  // ── Interessante Stoffe
  { key: 'NAPM', name: 'Napalm', desc: '860 kg/m³ · sticky fire gel, burns long and hot', cat: 'explosive', state: 'liquid', color: [200, 120, 40], temp: 22, rho: [950, 860, 4], k: [0.2, 0.15, 0.02], melt: -30, boil: 300, flammable: 0.9, burnTemp: 200, viscosity: 1, hvap: 60, crit: 450 },
  { key: 'FUSE', name: 'Fuse', desc: '600 kg/m³ · burns slowly and evenly', cat: 'explosive', state: 'solid', color: [120, 90, 160], temp: 22, rho: [600, 900, 2], k: [0.1, 0.15, 0.02], melt: 2000, boil: 2500, flammable: 1, burnTemp: 250 },
  { key: 'TNT', name: 'TNT', desc: '1654 kg/m³ · melts at 80 °C, detonates above 300 °C', cat: 'explosive', state: 'solid', color: [200, 60, 50], temp: 22, rho: [1654, 1470, 7.8], k: [0.26, 0.2, 0.02], melt: 80, boil: 240, flammable: 1, burnTemp: 300, explosive: 4.6 },
  { key: 'DRYI', name: 'Dry ice', desc: '1562 kg/m³ · solid CO₂, sublimates at −78 °C', cat: 'solid', state: 'solid', color: [225, 235, 245], temp: -85, sub: 'CO2' },
  { key: 'CAUS', name: 'Caustic soda', desc: '1515 kg/m³ · neutralizes acid, releasing heat', cat: 'liquid', state: 'liquid', color: [180, 120, 220], temp: 22, rho: [2130, 1515, 2], k: [0.7, 0.6, 0.02], melt: 12, boil: 140, hvap: 40.7, crit: 374 },

  // ── Erweiterung: reale Gesteine, Baustoffe, Metalle, Flüssigkeiten, Gase
  { key: 'GRVL', name: 'Gravel', desc: '1700 kg/m³ · coarse aggregate', cat: 'powder', state: 'powder', color: [140, 135, 128], temp: 22, rho: [1700, 2600, 3], k: [0.4, 1.5, 0.03], melt: 1200, boil: 2500, meltsInto: 'LAVA' },
  { key: 'CLAY', name: 'Clay', desc: '1750 kg/m³ · fires into brick above 1000 °C', cat: 'powder', state: 'powder', color: [165, 120, 90], temp: 22, rho: [1750, 2400, 3], k: [0.6, 1.2, 0.03], melt: 1000, boil: 2500, meltsInto: 'BRCK' },
  { key: 'CMNT', name: 'Cement', desc: '1440 kg/m³ · sets with water into concrete', cat: 'powder', state: 'powder', color: [175, 175, 170], temp: 22, rho: [1440, 2500, 3], k: [0.3, 1.4, 0.03], melt: 1450, boil: 2500 },
  { key: 'GYPS', name: 'Gypsum', desc: '2320 kg/m³ · soft mineral powder', cat: 'powder', state: 'powder', color: [240, 238, 230], temp: 22, rho: [2320, 2000, 3], k: [0.5, 0.5, 0.03], melt: 1450, boil: 2500 },
  { key: 'GRNT', name: 'Granite', desc: '2750 kg/m³ · λ 2.8 · hard, feldspar/quartz grains', cat: 'solid', state: 'solid', color: [150, 140, 140], temp: 22, rho: [2750, 2600, 3], k: [2.8, 1.5, 0.03], melt: 1250, boil: 2500, forms: { 1: 'LAVA' }, breaks: { p: 10, to: 'GRVL', mode: 'brittle' } },
  { key: 'MARB', name: 'Marble', desc: '2700 kg/m³ · λ 2.5 · white with gray veins', cat: 'solid', state: 'solid', color: [230, 228, 222], temp: 22, rho: [2700, 2600, 3], k: [2.5, 1.5, 0.03], melt: 1339, boil: 2500, breaks: { p: 6, to: 'GYPS', mode: 'brittle' } },
  { key: 'BASL', name: 'Basalt', desc: '3000 kg/m³ · dark volcanic rock', cat: 'solid', state: 'solid', color: [60, 60, 64], temp: 22, rho: [3000, 2700, 3], k: [2.0, 1.5, 0.03], melt: 1150, boil: 2500, forms: { 1: 'LAVA' }, breaks: { p: 9, to: 'GRVL', mode: 'brittle' } },
  { key: 'OBSD', name: 'Obsidian', desc: '2400 kg/m³ · volcanic glass, splinters', cat: 'solid', state: 'solid', color: [25, 22, 30], temp: 22, rho: [2400, 2300, 3], k: [1.2, 1.5, 0.03], melt: 1000, boil: 2500, forms: { 1: 'LAVA' }, breaks: { p: 3, to: 'SAND', mode: 'brittle' } },
  { key: 'ASPH', name: 'Asphalt', desc: '2300 kg/m³ · softens from 150 °C, flammable', cat: 'solid', state: 'solid', color: [45, 45, 48], temp: 22, rho: [2300, 1200, 4], k: [0.75, 0.2, 0.02], melt: 150, boil: 400, meltsInto: 'TAR', flammable: 0.05, burnTemp: 400, porous: true },
  { key: 'STEL', name: 'Steel', desc: '7850 kg/m³ · λ 50 · very strong, melts at 1450 °C', cat: 'solid', state: 'solid', color: [125, 132, 145], temp: 22, rho: [7850, 7000, 5], k: [50, 30, 0.03], melt: 1450, boil: 2862, conductor: true, absorber: 0.05, hvap: 340, crit: 8977 },
  { key: 'BRNZ', name: 'Bronze', desc: '8800 kg/m³ · λ 60 · copper-tin alloy, melts at 950 °C', cat: 'solid', state: 'solid', color: [180, 125, 70], temp: 22, rho: [8800, 7900, 5], k: [60, 30, 0.03], melt: 950, boil: 2300, conductor: true },
  { key: 'ZINC', name: 'Zinc', desc: '7140 kg/m³ · λ 116 · melts at 420 °C, boils at 907 °C', cat: 'electronic', state: 'solid', color: [170, 180, 190], temp: 22, rho: [7140, 6570, 5], k: [116, 50, 0.03], melt: 420, boil: 907, conductor: true, hvap: 115, crit: 2900 },
  { key: 'TIN', name: 'Tin', desc: '7290 kg/m³ · λ 67 · melts at 232 °C (solder)', cat: 'electronic', state: 'solid', color: [195, 195, 200], temp: 22, rho: [7290, 6990, 5], k: [67, 30, 0.03], melt: 232, boil: 2602, conductor: true, hvap: 296 },
  { key: 'GLYC', name: 'Glycerin', desc: '1260 kg/m³ · very viscous, boils at 290 °C', cat: 'liquid', state: 'liquid', color: [225, 230, 225], temp: 22, rho: [1300, 1260, 3], k: [0.3, 0.29, 0.02], melt: 18, boil: 290, viscosity: 0.5, hvap: 91.7, crit: 577 },
  { key: 'HONY', name: 'Honey', desc: '1420 kg/m³ · extremely viscous', cat: 'liquid', state: 'liquid', color: [220, 150, 30], temp: 22, rho: [1500, 1420, 1], k: [0.5, 0.5, 0.02], melt: -20, boil: 110, viscosity: 0.25, hvap: 40.7, crit: 374 },
  { key: 'ACET', name: 'Acetone', desc: '784 kg/m³ · boils at 56 °C, very volatile, flammable', cat: 'liquid', state: 'liquid', color: [220, 225, 240], temp: 22, rho: [900, 784, 2.0], k: [0.2, 0.16, 0.012], melt: -95, boil: 56, flammable: 1, burnTemp: 465, viscosity: 6, hvap: 29.1, crit: 235 },
  { key: 'PROP', name: 'Propane', desc: '1.88 kg/m³ · heavier than air, boils at −42 °C, flammable', cat: 'gas', state: 'gas', color: [200, 210, 170], temp: 22, rho: [700, 580, 1.88], k: [0.2, 0.1, 0.018], melt: -188, boil: -42, flammable: 1, burnTemp: 470, explosive: 1.2, hvap: 19.0, crit: 96.7 },
  { key: 'BUTN', name: 'Butane', desc: '2.48 kg/m³ · boils at −1 °C, flammable (lighter fuel)', cat: 'gas', state: 'gas', color: [210, 200, 160], temp: 22, rho: [735, 600, 2.48], k: [0.2, 0.1, 0.016], melt: -138, boil: -1, flammable: 1, burnTemp: 405, explosive: 1.2, hvap: 22.4, crit: 152 },
  { key: 'ARGN', name: 'Argon', desc: '1.66 kg/m³ · noble gas, heavier than air, inert', cat: 'gas', state: 'gas', color: [190, 160, 230], temp: 22, rho: [1616, 1395, 1.66], k: [0.1, 0.1, 0.018], melt: -189, boil: -186, hvap: 6.43, crit: -122.3 },

  { key: 'LOXY', name: 'Liquid oxygen', desc: '1141 kg/m³ · −183 °C, pale blue, intensifies fire enormously', cat: 'liquid', state: 'liquid', color: [150, 190, 255], temp: -190, sub: 'OXYG' },

  // ── Elektronik: Bauteile & Logik
  { key: 'CLNE', name: 'Clone block', desc: 'Remembers the first substance it touches and produces it endlessly · pauses spark', cat: 'electronic', state: 'solid', color: [205, 200, 60], temp: 22, rho: [99999], k: [0] },
  { key: 'PIPE', name: 'Pipe', desc: 'Draw as a line: transports particles in the drawing direction', cat: 'electronic', state: 'solid', color: [95, 100, 92], temp: 22, rho: [99999], k: [0] },
  { key: 'EWAL', name: 'E-wall', desc: 'Closed without current, opens on a spark for ~1 s (also for air)', cat: 'electronic', state: 'none', color: [120, 130, 160], temp: 22, tool: true },
  { key: 'SWCH', name: 'Switch', desc: 'Conducts only when on · spark from P turns it on, from N turns it off', cat: 'electronic', state: 'solid', color: [110, 120, 70], temp: 22, rho: [7000, 6500, 5], k: [50, 30, 0.03], melt: 1400, boil: 2800 },
  { key: 'PSCN', name: 'P-semiconductor', desc: 'Conducts; passes current on to N (diode), turns a switch on', cat: 'electronic', state: 'solid', color: [200, 90, 80], temp: 22, rho: [2330, 2570, 2], k: [148, 60, 0.03], melt: 1414, boil: 3265, conductor: true },
  { key: 'NSCN', name: 'N-semiconductor', desc: 'Conducts; does not pass current back to P, turns a switch off', cat: 'electronic', state: 'solid', color: [80, 100, 210], temp: 22, rho: [2330, 2570, 2], k: [148, 60, 0.03], melt: 1414, boil: 3265, conductor: true },
  { key: 'INST', name: 'Inverter', desc: 'Sends sparks via N-semiconductor as long as no input spark arrives', cat: 'electronic', state: 'solid', color: [160, 70, 160], temp: 22, rho: [3000, 2800, 3], k: [0] },
  { key: 'TSNS', name: 'Temperature sensor', desc: 'Sparks when a neighbor is hotter than the threshold (heating/cooling changes the threshold)', cat: 'electronic', state: 'solid', color: [230, 110, 60], temp: 22, rho: [3000, 2800, 3], k: [0] },
  { key: 'PSNS', name: 'Pressure sensor', desc: 'Sparks above the threshold pressure (heating/cooling changes the threshold)', cat: 'electronic', state: 'solid', color: [90, 200, 200], temp: 22, rho: [3000, 2800, 3], k: [0] },
  { key: 'LSNS', name: 'Light sensor', desc: 'Sparks near photons or glowing embers', cat: 'electronic', state: 'solid', color: [240, 240, 140], temp: 22, rho: [3000, 2800, 3], k: [0] },
  { key: 'LAMP', name: 'Light bulb', desc: 'Glows warm white under current, emits photons · burns out if powered too long', cat: 'electronic', state: 'solid', color: [200, 195, 170], temp: 22, rho: [2500, 2300, 3], k: [0] },
  { key: 'FAN', name: 'Fan', desc: 'Blows air in the drawing direction while powered', cat: 'electronic', state: 'solid', color: [120, 140, 150], temp: 22, rho: [3000, 2800, 3], k: [0] },
  { key: 'LASR', name: 'Laser', desc: 'Fires a photon beam in the drawing direction while powered · heats and ignites', cat: 'electronic', state: 'solid', color: [170, 40, 50], temp: 22, rho: [3000, 2800, 3], k: [0] },
  { key: 'SOLR', name: 'Solar cell', desc: 'Turns light (photons, flames) into sparks · more light, higher voltage', cat: 'electronic', state: 'solid', color: [40, 60, 120], temp: 22, rho: [2330, 2570, 2], k: [0] },
  { key: 'TCPL', name: 'Thermocouple', desc: 'Sparks when its neighbours differ by more than 50 °C (Seebeck effect)', cat: 'electronic', state: 'solid', color: [170, 130, 90], temp: 22, rho: [8000, 7500, 5], k: [0] },
  { key: 'PELT', name: 'Peltier element', desc: 'While powered: cools the top side, heats the bottom side', cat: 'electronic', state: 'solid', color: [190, 200, 215], temp: 22, rho: [3000, 2800, 3], k: [0] },
  { key: 'EMAG', name: 'Electromagnet', desc: 'While powered: pulls iron powder towards it', cat: 'electronic', state: 'solid', color: [150, 70, 50], temp: 22, rho: [7870, 6980, 5], k: [0] },

  // ── Werkzeuge
  { key: 'BOLT', name: 'Lightning', desc: 'Click: forked lightning strike downwards · plasma heat, thunder, energises conductors, sand → glass', cat: 'tools', state: 'none', color: [210, 220, 255], temp: 0, tool: true },
  { key: 'HEAT', name: 'Heat', desc: 'Heats particles and air', cat: 'tools', state: 'none', color: [255, 90, 40], temp: 0, tool: true },
  { key: 'COOL', name: 'Cool', desc: 'Cools particles and air', cat: 'tools', state: 'none', color: [80, 170, 255], temp: 0, tool: true },
  { key: 'ERAS', name: 'Eraser', desc: 'Removes particles', cat: 'tools', state: 'none', color: [230, 230, 230], temp: 0, tool: true },
  { key: 'WIND', name: 'Wind', desc: 'Drag to create an air current', cat: 'tools', state: 'none', color: [160, 220, 200], temp: 0, tool: true },
  { key: 'WALL', name: 'Wall', desc: 'Indestructible, insulates, blocks air', cat: 'tools', state: 'solid', color: [90, 90, 100], temp: 22, rho: [99999], k: [0] },

  // ── Leben (hinten angefügt, damit ältere Speicherstände kompatibel bleiben)
  { key: 'ALGA', name: 'Algae', desc: 'Grows only under water, as a thin film on surfaces · dies when it dries out', cat: 'life', state: 'solid', color: [60, 150, 90], temp: 22, rho: [1050, 1050, 1], k: [0.5, 0.6, 0.025], melt: 1500, boil: 1800, flammable: 0.1, burnTemp: 300, hidden: true },
  { key: 'DPLT', name: 'Dead plant', desc: 'Withered biomass · turns into silage at once, then ferments in stages', cat: 'life', state: 'powder', color: [176, 146, 92], temp: 22, rho: [700, 1000, 1], k: [0.12, 0.2, 0.025], melt: 1200, boil: 1800, flammable: 0.3, burnTemp: 280, hidden: true },
  { key: 'TREE', name: 'Tree seed', desc: 'Falls like a powder · on solid ground it sprouts into a tree (bigger with moisture nearby)', cat: 'life', state: 'powder', color: [150, 105, 55], temp: 22, rho: [600, 900, 1], k: [0.15, 0.2, 0.025], melt: 1200, boil: 1800, flammable: 0.2, burnTemp: 280 },
  { key: 'TBUD', name: 'Tree bud', desc: 'Growing tip of a tree (internal)', cat: 'life', state: 'solid', color: [120, 85, 45], temp: 22, rho: [700, 1100, 2.5], k: [0.15, 0.2, 0.03], melt: 2000, boil: 2500, flammable: 0.06, burnTemp: 300, hidden: true },
  // ── Biogas-Kette: Silage / Gülle → Gärsubstrat → Gärrest (Farben liegen eng beieinander, Übergänge zufällig)
  { key: 'SILA', name: 'Silage', desc: 'Fresh biomass feed · stage 0 · turns piece by piece into hydrolysate (faster when warm and wet)', cat: 'life', state: 'powder', color: [104, 164, 52], temp: 22, rho: [700, 1000, 1], k: [0.12, 0.2, 0.025], melt: 1200, boil: 1800, flammable: 0.25, burnTemp: 290, hidden: true },
  { key: 'SLRY', name: 'Slurry', desc: 'Manure slurry · turns into silage at once, then ferments in stages', cat: 'life', state: 'powder', color: [132, 82, 56], temp: 22, rho: [700, 1000, 1], k: [0.12, 0.2, 0.025], melt: 1200, boil: 1800, flammable: 0.1, burnTemp: 320, hidden: true },
  { key: 'FERM', name: 'Fermenting substrate', desc: 'Anaerobic digestion · releases biogas (methane + CO₂) while warm, optimum ~38 °C, then matures into digestate', cat: 'life', state: 'powder', color: [214, 152, 44], temp: 22, rho: [700, 1000, 1], k: [0.12, 0.2, 0.025], melt: 1200, boil: 1800, flammable: 0.12, burnTemp: 320, hidden: true },
  { key: 'DIGE', name: 'Digestate', desc: 'Fermentation residue · nutrient-rich, almost black', cat: 'life', state: 'powder', color: [46, 38, 34], temp: 22, rho: [700, 1000, 1], k: [0.12, 0.2, 0.025], melt: 1200, boil: 1800, flammable: 0.06, burnTemp: 340, hidden: true },
  { key: 'HYDL', name: 'Hydrolysate', desc: 'Stage 1 · bacteria break biomass down into sugars and fatty acids → acidified mash', cat: 'life', state: 'powder', color: [152, 176, 60], temp: 22, rho: [700, 1000, 1], k: [0.12, 0.2, 0.025], melt: 1200, boil: 1800, flammable: 0.2, burnTemp: 300, hidden: true },
  { key: 'ACDS', name: 'Acidified mash', desc: 'Stage 2 · acid formation, releases a little CO₂ → fermenting substrate', cat: 'life', state: 'powder', color: [208, 188, 70], temp: 22, rho: [700, 1000, 1], k: [0.12, 0.2, 0.025], melt: 1200, boil: 1800, flammable: 0.15, burnTemp: 310, hidden: true },
  { key: 'IF', name: 'IF', desc: 'Configurable condition (temperature, pressure, voltage, touch …, with AND / OR) · sends a power signal when true · set it up in the panel below', cat: 'logic', state: 'solid', color: [130, 90, 210], temp: 22, rho: [2500, 2500, 1], k: [1.2, 1.2, 0.025], melt: 1500, boil: 3000 },
  { key: 'TIMR', name: 'Timer', desc: 'Clock · sends a power signal on and off every N steps', cat: 'logic', state: 'solid', color: [60, 170, 210], temp: 22, rho: [2500, 2500, 1], k: [1.2, 1.2, 0.025], melt: 1500, boil: 3000 },
  { key: 'DLAY', name: 'Delay', desc: 'Passes the input signal on N steps later', cat: 'logic', state: 'solid', color: [220, 130, 190], temp: 22, rho: [2500, 2500, 1], k: [1.2, 1.2, 0.025], melt: 1500, boil: 3000 },
  { key: 'WIFI', name: 'WiFi', desc: 'Wireless · all WiFi blocks on the same channel are linked: if one receives power, all of them send', cat: 'logic', state: 'solid', color: [70, 200, 150], temp: 22, rho: [2500, 2500, 1], k: [1.2, 1.2, 0.025], melt: 1500, boil: 3000 },
  { key: 'NOT', name: 'NOT', desc: 'Sends a power signal while its input is not powered', cat: 'logic', state: 'solid', color: [210, 80, 90], temp: 22, rho: [2500, 2500, 1], k: [1.2, 1.2, 0.025], melt: 1500, boil: 3000 },
  { key: 'FLAM', name: 'Flame gas', desc: 'Burning gas cloud (internal field species)', cat: 'gas', state: 'gas', color: [255, 150, 50], temp: 1000, rho: [1800, 1500, 1.2], k: [0.2, 0.15, 0.08], hidden: true },
];

// Alle übrigen Elemente des Periodensystems (am Ende angehängt: bestehende IDs und Spielstände bleiben gültig)
ELEMENTS.push(...periodicElements(ELEMENTS.map((e) => e.key)));

// Verbindungsklassen des Valenzmodells (valence.ts): das Kation steht im ctype, die Werte sind klassentypisch
const COMPOUNDS: ElementDef[] = [
  { key: 'OXID', name: 'Oxide', desc: 'Metal or nonmetal burnt with oxygen (valence model) · about 4000 kg/m³ · melts near 1800 °C · cation in ctype', cat: 'powder', state: 'powder', color: [176, 166, 150], temp: 22, rho: [4000, 3500, 3], k: [5, 2, 0.03], melt: 1800, boil: 3500, hvap: 300, crit: 6000 },
  { key: 'HALD', name: 'Halide', desc: 'Salt of a halogen (valence model) · about 2500 kg/m³ · melts near 750 °C · cation in ctype', cat: 'powder', state: 'powder', color: [226, 226, 216], temp: 22, rho: [2500, 1900, 3], k: [6, 0.5, 0.02], melt: 750, boil: 1400, hvap: 170, crit: 3500 },
  { key: 'SLFD', name: 'Sulfide', desc: 'Metal bound to sulfur or selenium (valence model) · about 4500 kg/m³ · melts near 1100 °C · cation in ctype', cat: 'powder', state: 'powder', color: [112, 100, 70], temp: 22, rho: [4500, 3500, 4], k: [8, 2, 0.03], melt: 1100, boil: 2000, hvap: 200, crit: 4500 },
  { key: 'NTRD', name: 'Nitride', desc: 'Metal bound to nitrogen or phosphorus (valence model) · about 3300 kg/m³ · melts near 2400 °C · cation in ctype', cat: 'powder', state: 'powder', color: [96, 102, 116], temp: 22, rho: [3300, 3000, 4], k: [20, 5, 0.03], melt: 2400, boil: 3500, hvap: 350, crit: 6500 },
  { key: 'HYDD', name: 'Hydride', desc: 'Metal bound to hydrogen (valence model) · about 1100 kg/m³ · decomposes near 600 °C · cation in ctype', cat: 'powder', state: 'powder', color: [200, 200, 214], temp: 22, rho: [1100, 900, 2], k: [3, 1, 0.03], melt: 600, boil: 900, hvap: 90, crit: 2000 },
  { key: 'CRBD', name: 'Carbide', desc: 'Metal bound to carbon or boron (valence model) · about 4500 kg/m³ · hard, melts near 2700 °C · cation in ctype', cat: 'powder', state: 'powder', color: [70, 76, 82], temp: 22, rho: [4500, 4000, 5], k: [25, 8, 0.03], melt: 2700, boil: 4200, hvap: 400, crit: 8000 },
  { key: 'MOLG', name: 'Molecular gas', desc: 'Nonmetal compound such as HCl or SO₂ (valence model) · about 2 kg/m³ · sinks · condenses near −40 °C', cat: 'gas', state: 'gas', color: [194, 204, 188], temp: 22, rho: [1500, 1000, 2], k: [0.6, 0.1, 0.015], melt: -80, boil: -40, hvap: 20, crit: 80 },
];
ELEMENTS.push(...COMPOUNDS);
// Eigene Stoffe je Verbindung (compounds.ts), versteckt; die Klassen oben bleiben für ältere Spielstände und Erdalkali-Hydroxide
ELEMENTS.push(...compoundElements());

// ── Leben (Neufassung): Gras, Weizen, Laub, Dorf. Am Ende angehängt, damit bestehende IDs und Spielstände gültig bleiben
ELEMENTS.push(
  { key: 'GRAS', name: 'Grass', desc: 'Grows on moist ground, spreads, dies without water · some blades carry flowers', cat: 'life', state: 'solid', color: [66, 168, 58], temp: 22, rho: [700, 1000, 0.75], k: [0.4, 0.5, 0.025], melt: 1200, boil: 1800, flammable: 0.5, burnTemp: 250 },
  { key: 'WSED', name: 'Wheat seed', desc: 'Falls like a powder · sprouts into wheat on moist ground', cat: 'life', state: 'powder', color: [214, 184, 96], temp: 22, rho: [800, 900, 1], k: [0.15, 0.2, 0.025], melt: 1200, boil: 1800, flammable: 0.2, burnTemp: 280 },
  { key: 'VILG', name: 'Villager', desc: 'Walks at random, chops wood, builds houses, farms wheat and carries water', cat: 'life', state: 'solid', color: [232, 190, 150], temp: 22, rho: [1000, 1000, 1], k: [0.5, 0.5, 0.025], melt: 1200, boil: 1800 },
  { key: 'WHET', name: 'Wheat (growing)', desc: 'Young wheat stalk (internal)', cat: 'life', state: 'solid', color: [120, 172, 60], temp: 22, rho: [700, 1000, 0.75], k: [0.3, 0.4, 0.025], melt: 1200, boil: 1800, flammable: 0.5, burnTemp: 250, hidden: true },
  { key: 'WRIP', name: 'Wheat (ripe)', desc: 'Ripe wheat, harvested by villagers (internal)', cat: 'life', state: 'solid', color: [226, 186, 66], temp: 22, rho: [700, 1000, 0.75], k: [0.3, 0.4, 0.025], melt: 1200, boil: 1800, flammable: 0.5, burnTemp: 250, hidden: true },
  { key: 'LEAF', name: 'Foliage', desc: 'Tree crown (internal)', cat: 'life', state: 'solid', color: [56, 142, 50], temp: 22, rho: [500, 1000, 0.75], k: [0.3, 0.4, 0.025], melt: 1200, boil: 1800, flammable: 0.35, burnTemp: 250, hidden: true },
  { key: 'BWOD', name: 'Birch wood', desc: 'Pale trunk of birches (internal)', cat: 'life', state: 'solid', color: [226, 220, 206], temp: 22, rho: [650, 1100, 2.5], k: [0.15, 0.2, 0.03], melt: 2000, boil: 2500, flammable: 0.06, burnTemp: 580, porous: true, hidden: true },
  { key: 'PLNK', name: 'Planks', desc: 'House platform (internal)', cat: 'life', state: 'solid', color: [176, 128, 72], temp: 22, rho: [700, 1100, 2.5], k: [0.15, 0.2, 0.03], melt: 2000, boil: 2500, flammable: 0.06, burnTemp: 600, hidden: true },
  { key: 'HWAL', name: 'House wall', desc: 'Wall of a village house (internal)', cat: 'life', state: 'solid', color: [150, 98, 56], temp: 22, rho: [700, 1100, 2.5], k: [0.15, 0.2, 0.03], melt: 2000, boil: 2500, flammable: 0.06, burnTemp: 600, hidden: true },
  { key: 'HROF', name: 'House roof', desc: 'Roof of a village house (internal)', cat: 'life', state: 'solid', color: [168, 62, 50], temp: 22, rho: [700, 1100, 2.5], k: [0.15, 0.2, 0.03], melt: 2000, boil: 2500, flammable: 0.04, burnTemp: 650, hidden: true },
  { key: 'HBED', name: 'Bed', desc: 'Bed of a village house, passable for villagers (internal)', cat: 'life', state: 'solid', color: [190, 64, 78], temp: 22, rho: [400, 1100, 2.5], k: [0.1, 0.2, 0.03], melt: 2000, boil: 2500, flammable: 0.2, burnTemp: 400, hidden: true },
  { key: 'HDOR', name: 'House door', desc: 'Door, passable for villagers only (internal)', cat: 'life', state: 'solid', color: [112, 72, 38], temp: 22, rho: [700, 1100, 2.5], k: [0.15, 0.2, 0.03], melt: 2000, boil: 2500, flammable: 0.06, burnTemp: 600, hidden: true },
  { key: 'WYEL', name: 'Wheat (yellowing)', desc: 'Wheat before harvest, ripens after about 30 s (internal)', cat: 'life', state: 'solid', color: [190, 188, 64], temp: 22, rho: [700, 1000, 0.75], k: [0.3, 0.4, 0.025], melt: 1200, boil: 1800, flammable: 0.5, burnTemp: 250, hidden: true },
);

export const ID: Record<string, number> = Object.fromEntries(ELEMENTS.map((e, i) => [e.key, i]));

/** Alltäglichkeit: Reihenfolge innerhalb der Menüs (alltägliche Stoffe zuerst) */
const COMMON = ['TREE','GRAS','WSED','VILG','PLNT','ALGA','DPLT','SILA','SLRY','HYDL','ACDS','FERM','DIGE','WATR','SAND','STNE','WOOD','FIRE','SMKE','STEM','ICE','SNOW','SALT','DUST','GRVL','CLAY','BRCK','CNCR','CMNT','GLAS','METL','STEL','ALUM','WIRE','OIL','BENZ','ETHA','GAS','PROP','BUTN','OXYG','CO2','NITG','HYDR','COAL','ASH','LAVA','GRNT','MARB','BASL','ASPH','GYPS','HONY','GLYC','ACET','PLST','WAX','INSL','SLTW','GOLD','SLVR','BRNZ','ZINC','TIN','LEAD','MERC','SODM','LITH','MGNS','HOIL','TAR','ACID','CAUS','AMMO','CHLR','ARGN','NEON','HELI','SULF','PHOS','OBSD','TITN','TUNG','SILI','NICR','BTRY','SWCH','PSCN','NSCN','INST','TSNS','PSNS','LSNS','CLNE','PIPE','EWAL','LAMP','FAN','LASR','SOLR','TCPL','PELT','EMAG','IRNP','RUST','GUNP','FUSE','TNT','C4','NITR','THRM','NAPM','DRYI','LOXY','LN2','GRPH','CADM','BORN','URAN','PLUT','THOR','POLO','RADN','NWAS','DEUT','HEVW','NEUT','PROT','ELEC','PHOT'];
export const COMMONNESS: Record<string, number> = Object.fromEntries(COMMON.map((k, i) => [k, i]));

/** Parametersatz im Stil von The Powder Toy – aus den physikalischen Stoffdaten abgeleitet */
export interface TPTProps {
  identifier: string; name: string; description: string; colour: [number, number, number];
  menusection: Category; menuvisible: boolean; advection: number; airdrag: number; airloss: number; loss: number;
  collision: number; diffusion: number; explosive: number; falldown: 0 | 1 | 2; flammable: number; gravity: number;
  hardness: number; heatconduct: number; hotair: number; meltable: boolean; state: ElementDef['state'];
  temperature: number; weight: number; properties: string[];
  lowtemperature?: number; lowtemperaturetransition?: string; hightemperature?: number; hightemperaturetransition?: string;
  lowpressure?: number; lowpressuretransition?: string; highpressure?: number; highpressuretransition?: string;
  /** Zusätzlich: echte Dichte (kg/m³), Wärmeleitfähigkeit (W/m·K), Siedepunkt-Kennwerte */
  density: number; conductivity: number; hvap?: number; crit?: number; viscosity?: number;
}
export function tptProps(e: ElementDef): TPTProps {
  const ph = e.state === 'gas' ? 2 : e.state === 'liquid' ? 1 : 0;
  const rho = e.rho?.[ph] ?? (ph === 2 ? 1.2 : 1000), k = e.k?.[ph] ?? 0.2;
  const props: string[] = [];
  if (e.conductor) props.push('PROP_CONDUCTS'); if (e.porous) props.push('PROP_POROUS');
  if (e.decay || e.fissile) props.push('PROP_RADIOACTIVE'); if (e.life) props.push('PROP_LIFE_DEC');
  return {
    identifier: 'DEFAULT_PT_' + e.key, name: e.key, description: e.desc, colour: e.color, menusection: e.cat, menuvisible: !e.hidden,
    advection: ph === 2 ? 1 : ph === 1 ? 0.6 : e.state === 'powder' ? 0.4 : 0,
    airdrag: ph === 2 ? 0.01 : e.state === 'powder' ? 0.04 : 0.01, airloss: ph === 2 ? 0.99 : 0.95, loss: ph === 2 ? 0.99 : 0.95,
    collision: e.state === 'powder' ? -0.1 : 0, diffusion: ph === 2 ? 0.75 : 0, explosive: e.explosive ?? 0,
    falldown: e.state === 'liquid' ? 2 : e.state === 'powder' ? 1 : 0, flammable: e.flammable ?? 0,
    gravity: ph === 2 ? 0 : 0.1, hardness: e.breaks ? e.breaks.p : Math.round(12 + rho / 500), heatconduct: Math.round(255 * k / (k + 2)),
    hotair: ph === 2 ? 0.001 : 0, meltable: e.melt !== undefined, state: e.state, temperature: e.temp + 273.15, weight: Math.round(Math.min(100, Math.log10(rho + 1) * 25)),
    properties: props,
    lowtemperature: e.melt !== undefined && ph >= 1 ? e.melt : e.boil !== undefined && ph === 2 ? e.boil : undefined,
    lowtemperaturetransition: ph === 2 ? 'liquid' : ph === 1 ? 'solid' : undefined,
    hightemperature: ph === 0 ? e.melt : ph === 1 ? e.boil : undefined, hightemperaturetransition: ph === 0 ? (e.meltsInto ?? 'liquid') : ph === 1 ? 'gas' : undefined,
    highpressure: e.breaks?.p ?? (ph === 0 && e.state === 'solid' ? Math.round(12 + rho / 500) : undefined), highpressuretransition: e.breaks?.to ?? (e.state === 'solid' ? 'PWDR' : undefined),
    density: rho, conductivity: k, hvap: e.hvap, crit: e.crit, viscosity: e.viscosity,
  };
}
export const TPT = ELEMENTS.map(tptProps);
