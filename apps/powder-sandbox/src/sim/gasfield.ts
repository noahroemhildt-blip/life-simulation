import { ELEMENTS, ID } from './elements';

/**
 * Gasarten (Eigenschaften für Pixelgas) und Hilfsklasse zum Einleiten von Gas.
 *
 * Gase sind Pixel (`gasPixels.on`). Das frühere Konzentrationsfeld ist entfernt; `GasField` legt nur noch
 * Gaspixel an (`add`, Mengen unter 1 werden gesammelt) und wandelt Feldmengen alter Spielstände in Pixel um.
 */
const BUOY = 0.7; // Pixel/Schritt Steiggeschwindigkeit bei voller Dichtedifferenz

export interface GasSpecies {
  key: string;
  /** Dichte relativ zu Luft bei gleicher Temperatur */
  rel: number;
  /** Zerfall je Schritt (Rauch löst sich auf) */
  decay: number;
  /** Anteil, der je Schritt in jede der vier Nachbarzellen diffundiert */
  diff: number;
  /** Element-ID des Gaspixels (Rauch, CO₂, Dampf, Methan …) */
  eid: number;
  /** reaktives Gas: wird in der Nähe von Flammen, Funken, Lava usw. wieder zu Pixeln, damit Zündung, Explosion und Reaktionen greifen */
  rx: boolean;
  /** Zündtemperatur (°C) brennbarer Gase */
  burn: number;
  /** hat einen Siedepunkt: kondensiert zur Flüssigkeit/zum Feststoff, sobald die Zelle kälter als der (druckabhängige) Siedepunkt ist */
  cond: boolean;
  thin: [number, number, number];
  dense: [number, number, number];
  /** Deckkraft je Mengeneinheit (Darstellung) und Lichtabsorption je Pixel (Schatten) */
  k: number;
  opa: number;
  /** Sprengwert brennbarer Gase (aus elements.ts) und Anteil, der je Schritt in einer heißen Zelle verbrennt */
  ex: number; brate: number;
}

/**
 * Alle Gase als Feld. rel = molare Masse / 28,96 (Dichte relativ zu Luft bei gleicher Temperatur):
 * H₂ 0,07 · He 0,14 · CH₄ 0,55 · NH₃ 0,59 · Dampf 0,62 · Ne 0,70 · N₂ 0,97 · O₂ 1,10 · Ar 1,38 · CO₂/Propan 1,52 · Butan 2,0 · Cl₂ 2,45.
 * Siedepunkte stehen in elements.ts (boil) und werden vom Feld zur Kondensation genutzt.
 * Radon, Deuterium, Flammen und Staubwolken bleiben Teilchen (Zerfall bzw. Fusion bzw. eigene Lebensdauer).
 */
type Def = [key: string, rel: number, decay: number, diff: number, thin: [number, number, number], dense: [number, number, number], k: number, opa: number];
const DEFS: Def[] = [
  ['SMKE', 1.0, 0.0012, 0.05, [172, 172, 178], [6, 6, 8], 0.85, 0.09],
  ['CO2', 1.52, 0, 0.035, [200, 212, 224], [170, 190, 210], 0.14, 0.012],
  ['STEM', 0.62, 0, 0.05, [236, 238, 246], [200, 206, 222], 0.3, 0.05],
  ['GAS', 0.554, 0, 0.06, [232, 232, 172], [200, 200, 120], 0.07, 0.004],
  ['OXYG', 1.105, 0, 0.05, [170, 200, 255], [130, 170, 255], 0.05, 0.003],
  ['HYDR', 0.07, 0, 0.09, [240, 244, 255], [220, 230, 255], 0.03, 0.002],
  ['NITG', 0.967, 0, 0.05, [165, 175, 210], [140, 150, 200], 0.04, 0.003],
  ['HELI', 0.138, 0, 0.09, [255, 230, 210], [255, 210, 190], 0.03, 0.002],
  ['AMMO', 0.587, 0, 0.06, [215, 232, 255], [180, 215, 255], 0.09, 0.005],
  ['CHLR', 2.45, 0, 0.035, [200, 235, 110], [150, 205, 50], 0.22, 0.03],
  ['NEON', 0.70, 0, 0.07, [255, 160, 140], [255, 90, 70], 0.05, 0.002],
  ['PROP', 1.52, 0, 0.04, [205, 215, 180], [170, 185, 130], 0.08, 0.005],
  ['BUTN', 2.0, 0, 0.035, [215, 205, 170], [185, 170, 120], 0.09, 0.006],
  ['ARGN', 1.38, 0, 0.04, [200, 175, 235], [170, 135, 225], 0.05, 0.003],
  // Flamme: heißes, leuchtendes Reaktionsgas (kein Pixel). Farbe kommt aus der Temperatur (shadeAt), Zerfall in step()
  ['FLAM', 1.0, 0, 0.07, [255, 150, 60], [255, 240, 200], 0.6, 0],
];
const NORX = new Set(['SMKE', 'CO2', 'STEM', 'NITG', 'HELI', 'ARGN', 'FLAM']);
export const GAS_SPECIES: GasSpecies[] = DEFS.map(([key, rel, decay, diff, thin, dense, k, opa]) => {
  const el = ELEMENTS.find((e) => e.key === key)!, sub = ELEMENTS.find((e) => e.key === (el.sub ?? key))!;
  const ex = el.flammable ? el.explosive ?? 1 : 0;
  return { key, rel, decay, diff, thin, dense, k, opa, ex, brate: Math.min(0.9, 0.3 + 0.3 * ex), eid: ID[key], rx: !NORX.has(key), burn: el.flammable ? el.burnTemp ?? 400 : Infinity, cond: sub.boil !== undefined };
});
/** Element-ID → Gasart-Index (−1 = kein Feldgas) */
export const GAS_OF = new Int8Array(ELEMENTS.length).fill(-1);
GAS_SPECIES.forEach((sp, k) => { GAS_OF[sp.eid] = k; });
const sidx = (k: string) => GAS_SPECIES.findIndex((sp) => sp.key === k);
export const GAS_FLAM = sidx('FLAM');

/** Gase (und Flammen) als echte Pixel. Feldwerte (Auftrieb, Diffusion, Zerfall) steuern die Pixelbewegung. */
export const gasPixels = { on: true, buoy: BUOY };

const CELL = 2; // Zellgröße alter Feldspeicherstände

export class GasField {
  /** wird von der Simulation gesetzt: legt ein Gaspixel bei (x, y) an, false = kein Platz */
  spawn: ((x: number, y: number, eid: number, temp: number) => boolean) | null = null;
  private pend: Float32Array[] = [];
  readonly w: number; readonly h: number; readonly gw: number; readonly gh: number;

  constructor(w: number, h: number) {
    this.w = w; this.h = h;
    this.gw = Math.ceil(w / CELL); this.gh = Math.ceil(h / CELL);
  }

  /** Gasmenge `amount` der Art s an Pixel (x, y) einleiten: je volle Einheit ein Pixel */
  add(x: number, y: number, s: number, amount: number, temp: number) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h || !this.spawn) return;
    const eid = s === GAS_FLAM ? ID.FIRE : GAS_SPECIES[s].eid;
    const c0 = (y >> 1) * this.gw + (x >> 1), pd = this.pend[s] ??= new Float32Array(this.gw * this.gh);
    pd[c0] += amount;
    while (pd[c0] >= 1) { if (!this.spawn(x, y, eid, temp)) break; pd[c0] -= 1; }
    if (pd[c0] > 0 && pd[c0] < 1 && Math.random() < pd[c0] * 0.5 && this.spawn(x, y, eid, temp)) pd[c0] = 0;
    if (pd[c0] > 4) pd[c0] = 4; // Volumen-Deckel: was keinen Platz findet, verfällt (sonst staut sich unbegrenzt Gas)
  }

  /** Gesammelte Restmengen verwerfen (neue Welt, Laden) */
  clear() { for (const p of this.pend) p?.fill(0); }

  /** Alte Spielstände: Feldmengen (je Zelle 2×2 Pixel und Gasart) in Pixel umwandeln */
  importLegacy(species: unknown[], conc: Float32Array[], temp: Float32Array | null) {
    if (!this.spawn) return;
    const gw = this.gw, gh = this.gh;
    GAS_SPECIES.forEach((sp, s) => {
      const at = species.indexOf(sp.key), a = at >= 0 ? conc[at] : null;
      if (!a) return;
      for (let c = 0; c < gw * gh; c++) {
        const m = a[c];
        if (Number.isFinite(m) && m > 0.05) this.add((c % gw) * CELL, ((c / gw) | 0) * CELL, s, Math.min(m, 1000), temp && Number.isFinite(temp[c]) ? temp[c] : 22);
      }
    });
  }
}
