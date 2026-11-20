/**
 * Zusätzliche Stoffdaten: spezifische Wärmekapazität, Schüttwinkel, Verbrennungsrückstände.
 * Werte sind gerundete Literaturwerte (Engineering ToolBox, Wikipedia); nicht aufgeführte Stoffe nutzen
 * die Standardwerte unten (gekennzeichnet als Näherung).
 */

/** Referenz-Wärmekapazität pro Volumen (J/(m³·K)); ein typischer Feststoff liegt damit bei ≈ 1 */
export const CV_REF = 2.0e6;
/**
 * Mindestkapazität von Gas-Pixeln (relativ). Echte Gase haben pro Volumen nur ~0,1 % der Kapazität eines Feststoffs;
 * eine Flamme wird aber ständig von neuem Brennstoff gespeist und gibt dauerhaft Wärme ab. Mit der Untergrenze verhalten
 * sich Gase gegenüber Feststoffen wie bisher (Feuer zündet weiterhin), nur Feststoffe unterscheiden sich untereinander.
 */
export const GAS_CV_FLOOR = 1.0;

/** Spezifische Wärmekapazität in J/(kg·K) je Zustand [fest, flüssig, gasförmig] */
const CP: Record<string, [number, number, number]> = {
  SAND: [830, 1200, 1000], SALT: [880, 1170, 500], SNOW: [2090, 4186, 2010], DUST: [1300, 1500, 1000], ASH: [800, 1100, 1000],
  WATR: [2090, 4186, 2010], SLTW: [2000, 3990, 2010], OIL: [1700, 2000, 1800], HOIL: [1700, 1900, 1800], TAR: [1500, 1700, 1500],
  STNE: [840, 1200, 1000], ACID: [1000, 1380, 1000], NITG: [1900, 2040, 1040],
  GAS: [2500, 3480, 2220], OXYG: [1500, 1700, 918], HYDR: [5000, 9700, 14300], CO2: [1400, 2000, 846],
  METL: [449, 820, 450], WOOD: [1700, 2000, 1500], GLAS: [840, 1300, 1000], COAL: [1300, 1500, 1000], PLNT: [1700, 2000, 1500],
  ALGA: [3000, 3500, 1500], DPLT: [1500, 1800, 1500], TREE: [1700, 2000, 1500], TBUD: [1700, 2000, 1500],
  NITR: [1500, 1500, 1000], WIRE: [385, 495, 390], GOLD: [129, 150, 130], ALUM: [897, 1180, 900], MERC: [140, 140, 104],
  ETHA: [1900, 2440, 1430], BENZ: [1900, 2200, 1700], WAX: [2500, 2500, 2000], SILI: [700, 1000, 700], SLVR: [235, 310, 240],
  TUNG: [132, 190, 140], NICR: [450, 600, 450], INSL: [1900, 2000, 1500], LEAD: [129, 140, 140], GRPH: [710, 1000, 710],
  CADM: [231, 264, 230], URAN: [116, 150, 116], PLUT: [130, 140, 130], THOR: [118, 150, 118], POLO: [125, 135, 125],
  RADN: [95, 105, 94], NWAS: [200, 250, 200], DEUT: [3000, 4500, 7240], HELI: [5193, 5193, 5193], HEVW: [2000, 4180, 1900],
  BORN: [1026, 1300, 1026], MGNS: [1020, 1360, 1030], SODM: [1228, 1380, 1000], PHOS: [770, 850, 700], SULF: [710, 1000, 600],
  CNCR: [880, 1200, 1000], TITN: [520, 700, 520], BRCK: [840, 1200, 1000], PLST: [1500, 2000, 1500], AMMO: [2100, 4700, 2060],
  CHLR: [800, 950, 480], LITH: [3582, 4200, 3300], NEON: [1030, 1800, 1030], NAPM: [1800, 2000, 1800], FUSE: [1400, 1500, 1200],
  TNT: [1100, 1500, 1000], CAUS: [1490, 2000, 1000], GRVL: [800, 1200, 1000], CLAY: [900, 1300, 1000], CMNT: [800, 1000, 1000],
  GYPS: [1090, 1200, 1000], GRNT: [790, 1200, 1000], MARB: [880, 1200, 1000], BASL: [840, 1200, 1000], OBSD: [840, 1200, 1000],
  ASPH: [920, 1700, 1500], STEL: [490, 800, 500], BRNZ: [380, 450, 400], ZINC: [388, 480, 400], TIN: [228, 243, 230],
  GLYC: [2000, 2430, 1500], HONY: [2000, 2400, 2000], ACET: [1800, 2170, 1300], PROP: [1500, 2500, 1670], BUTN: [1500, 2400, 1660],
  ARGN: [700, 1100, 520], PSCN: [700, 1000, 700], NSCN: [700, 1000, 700], SWCH: [490, 800, 500],
};
/** Näherung für Stoffe ohne Eintrag: [fest, flüssig, gas] */
const CP_DEFAULT: [number, number, number] = [800, 2000, 1000];

/** Spezifische Wärmekapazität (J/(kg·K)) von Stoff `key` im Zustand `phase` (0 fest, 1 flüssig, 2 gas) */
export function cpOf(key: string, phase: number): number {
  return (CP[key] ?? CP_DEFAULT)[phase];
}

/**
 * Schüttwinkel trockener Pulver in Grad (Reibungskoeffizient μ = tan(Winkel)).
 * Alles ohne Eintrag (auch Schutt aus zerbrochenen Feststoffen) nutzt DEFAULT_REPOSE.
 */
const REPOSE: Record<string, number> = {
  SAND: 34, SALT: 33, SNOW: 38, DUST: 40, ASH: 40, GUNP: 35, THRM: 35, POLO: 35, NWAS: 35, BORN: 38,
  MGNS: 40, PHOS: 35, SULF: 38, GRVL: 40, CLAY: 36, CMNT: 35, GYPS: 36,
  // Biogas-Kette: breiig-nasse Pulver, fast flache Böschung
  DPLT: 3, SILA: 3, SLRY: 3, HYDL: 3, ACDS: 3, FERM: 3, DIGE: 3,
};
export const DEFAULT_REPOSE = 36;
export function reposeOf(key: string): number { return REPOSE[key] ?? DEFAULT_REPOSE; }

/**
 * Kipp-Regel für den Schüttwinkel auf dem Zellraster: das oberste Korn einer Säule kippt zur Seite, wenn die Oberfläche
 * über k Zellen um mehr als D Zellen abfällt. Stabile Böschung = D/k ≈ tan(Winkel); gewählt wird das Paar (k, D) mit k ≤ 8,
 * das tan(Winkel) am besten trifft (z. B. 34° → 2/3, 40° → 5/6).
 */
export function toppleParams(angleDeg: number): { k: number; D: number } {
  const t = Math.tan((angleDeg * Math.PI) / 180);
  let best = { k: 2, D: 1 }, bestErr = Infinity;
  const kmax = angleDeg < 10 ? 16 : 8; // sehr flache Böschungen brauchen eine längere Messstrecke
  for (let k = 2; k <= kmax; k++) {
    const D = Math.round(k * t);
    if (D < 1 || D >= k) continue;
    const err = Math.abs(D / k - t);
    if (err < bestErr - 1e-9) { bestErr = err; best = { k, D }; }
  }
  return best;
}

/**
 * Rückstände beim Verbrennen eines Brennstoffs (Wahrscheinlichkeiten beim Erlöschen der Flamme)
 * `char`/`charP`: Pyrolyse – mit dieser Wahrscheinlichkeit bleibt beim Zünden Holzkohle zurück und Rauch entweicht.
 */
export interface Fuel { ash: number; smoke: number; char?: string; charP?: number }
export const FUEL: Record<string, Fuel> = {
  WOOD: { ash: 0.08, smoke: 0.25, char: 'COAL', charP: 0.2 },
  PLNT: { ash: 0.06, smoke: 0.3, char: 'COAL', charP: 0.12 },
  ALGA: { ash: 0.05, smoke: 0.3 },
  DPLT: { ash: 0.1, smoke: 0.35, char: 'COAL', charP: 0.1 },
  TREE: { ash: 0.05, smoke: 0.3 },
  TBUD: { ash: 0.08, smoke: 0.25, char: 'COAL', charP: 0.2 },
  COAL: { ash: 0.2, smoke: 0.04 },
  DUST: { ash: 0.05, smoke: 0.1 },
  PLST: { ash: 0, smoke: 0.5 },
  INSL: { ash: 0, smoke: 0.5 },
  WAX: { ash: 0, smoke: 0.2 },
  ASPH: { ash: 0, smoke: 0.4 },
  OIL: { ash: 0, smoke: 0.25 },
  HOIL: { ash: 0, smoke: 0.35 },
  TAR: { ash: 0, smoke: 0.45 },
  NAPM: { ash: 0, smoke: 0.3 },
  FUSE: { ash: 0.3, smoke: 0.15 },
  MGNS: { ash: 0.3, smoke: 0.05 },
  PHOS: { ash: 0, smoke: 0.3 },
};

/**
 * Skalierung der Schmelzwärme (1 = realistisch). Kleiner = Stoffe schmelzen/erstarren schneller.
 */
export const LATENT_SCALE = 1;

/** Spezifische Schmelzenthalpie in kJ/kg (gerundete Literaturwerte; Stoffe ohne Eintrag: LF_DEFAULT, Näherung) */
const LF: Record<string, number> = {
  SAND: 156, SALT: 482, SNOW: 334, WATR: 334, SLTW: 300, OIL: 120, HOIL: 100, TAR: 80, STNE: 400, ACID: 100,
  NITG: 26, OXYG: 14, HYDR: 58, CO2: 184, METL: 247, GLAS: 140, NITR: 25, WIRE: 205, GOLD: 64, ALUM: 397,
  MERC: 11, ETHA: 108, BENZ: 130, WAX: 200, SILI: 1790, SLVR: 105, TUNG: 192, INSL: 100, LEAD: 23, CADM: 54,
  URAN: 38, PLUT: 12, THOR: 60, POLO: 10, RADN: 13, DEUT: 49, HELI: 4, HEVW: 318, BORN: 2060, SODM: 113,
  SULF: 54, CNCR: 150, TITN: 296, BRCK: 300, PLST: 100, AMMO: 332, CHLR: 188, LITH: 432, NEON: 17, NAPM: 100,
  TNT: 98, CAUS: 160, GRVL: 400, CLAY: 300, CMNT: 200, GYPS: 200, GRNT: 400, MARB: 400, BASL: 400, OBSD: 300,
  ASPH: 100, STEL: 270, BRNZ: 190, ZINC: 112, TIN: 59, GLYC: 200, HONY: 100, ACET: 98, PROP: 80, BUTN: 80, ARGN: 28,
};
export const LF_DEFAULT = 200;

/**
 * Schmelzenthalpie als Temperaturäquivalent (K) des Teilchens: so viele Kelvin "Überschuss" muss ein Teilchen am Schmelzpunkt
 * aufnehmen (Schmelzen, phase 0 = fest) bzw. abgeben (Erstarren, phase 1 = flüssig), bevor der Phasenwechsel eintritt.
 */
export function fusionK(key: string, phase: number): number {
  return Math.max(1, ((LF[key] ?? LF_DEFAULT) * 1000) / cpOf(key, phase) / LATENT_SCALE);
}

/**
 * Haftung feuchter Pulver (0 = keine, 1 = voll): nasser Sand/Ton hält steile Wände.
 * Nur Stoffe, die Wasser aufnehmen und dabei kohäsiv werden.
 */
export const COHESION: Record<string, number> = {
  SAND: 1, CLAY: 1, GYPS: 0.8, DUST: 0.7, CMNT: 0.6, ASH: 0.5, GRVL: 0.2,
};
