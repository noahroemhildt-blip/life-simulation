import type { Sim } from './engine';
import { ELEMENTS, ID } from './elements';

/**
 * Gas als Konzentrationsfeld statt als einzelne Teilchen.
 *
 * Jede Zelle (2×2 Pixel) speichert je Gasart eine Menge (1 = ein Gaspixel) und eine gemeinsame Temperatur.
 * Bewegung: konservatives Vorwärts-Splatting (die Menge einer Zelle wird bilinear in Richtung ihrer Geschwindigkeit
 * verteilt → Masse bleibt erhalten) plus Diffusion. Die Geschwindigkeit setzt sich aus Luftströmung, Auftrieb aus der
 * Dichte der Mischung (ideales Gasgesetz: heiß = leicht, CO₂ = schwer), sanftem Rauschen und einem kleinen
 * Zufallsimpuls zusammen. Feststoffe, Pulver und Flüssigkeiten sperren Zellen. Nur Kacheln mit Gas (plus Nachbarn)
 * werden gerechnet – eine Welt ohne Gas kostet nichts.
 */
export const GAS_CELL = 2;
const TILE = 8; // Zellen je Kachel-Kante
const BUOY = 0.7; // Pixel/Schritt Steiggeschwindigkeit bei voller Dichtedifferenz
const EXPAND = 0.12; // Anteil der Druckdifferenz, der je Schritt zwischen Nachbarzellen ausgeglichen wird
const MAX_U = 2.5; // maximale Verschiebung in Zellen je Schritt (muss < TILE bleiben)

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
/** Typen, die Gase entzünden oder mit ihnen reagieren (Flamme, Lava, Schmelze, Funke, Natrium/Lithium) */
const RXT = new Uint8Array(ELEMENTS.length);
for (const k of ['FIRE', 'LAVA', 'MELT', 'SPRK', 'SODM', 'LITH']) if (ID[k] !== undefined) RXT[ID[k]] = 1;
const NS = GAS_SPECIES.length;
const sidx = (k: string) => GAS_SPECIES.findIndex((sp) => sp.key === k);
export const GAS_FLAM = sidx('FLAM');
const G_SMKE = sidx('SMKE'), G_CO2 = sidx('CO2'), G_STEM = sidx('STEM');
/** Stoffe, die Flammen löschen (Wasser, Eis, Schnee) und Gaspixel (nehmen keine Wärme auf) */
const QUENCH = new Uint8Array(ELEMENTS.length), ISGAS = new Uint8Array(ELEMENTS.length);
for (const k of ['WATR', 'SLTW', 'ICE', 'SNOW']) if (ID[k] !== undefined) QUENCH[ID[k]] = 1;
ELEMENTS.forEach((e, i) => { if (e.state === 'gas' || e.state === 'energy' || e.state === 'none') ISGAS[i] = 1; });

/** Glatte, kachelbare Rauschtextur (128², Werte −1..1) für die wabernde Wolkenstruktur – kein Gittermuster wie bei Sinuswellen */
const NT = 128;
const NOISE = (() => {
  const out = new Float32Array(NT * NT);
  let seed = 1234567;
  const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (const [cell, amp] of [[32, 0.55], [16, 0.3], [8, 0.15]] as const) {
    const n = NT / cell, lat = new Float32Array(n * n);
    for (let i = 0; i < lat.length; i++) lat[i] = rand() * 2 - 1;
    for (let y = 0; y < NT; y++) for (let x = 0; x < NT; x++) {
      const fx = x / cell, fy = y / cell, ix = Math.floor(fx), iy = Math.floor(fy);
      let tx = fx - ix, ty = fy - iy; tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
      const x0 = ix % n, x1 = (ix + 1) % n, y0 = iy % n, y1 = (iy + 1) % n;
      const a = lat[y0 * n + x0], b = lat[y0 * n + x1], c = lat[y1 * n + x0], d = lat[y1 * n + x1];
      out[y * NT + x] += amp * ((a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty);
    }
  }
  return out;
})();
const rnd = Math.random;
/** Sinus-Tabelle (1024 Stützstellen): das Wabern pro Zelle braucht vier Sinuswerte, Math.sin war der größte Posten der Vorbereitung */
const SIN = (() => { const t = new Float32Array(1024); for (let i = 0; i < 1024; i++) t[i] = Math.sin((i / 1024) * Math.PI * 2); return t; })();
const fsin = (x: number) => SIN[(x * 162.97466) & 1023];
const FLBIT = 1 << GAS_FLAM;
/** Gasarten, die an Reaktionspartnern wieder zu Pixeln werden (nicht die brennbaren: die brennen im Feld) */
const MATMASK = GAS_SPECIES.reduce((m, sp, s) => (sp.rx && sp.burn === Infinity ? m | (1 << s) : m), 0);
/** Zündwahrscheinlichkeit einer Zelle je Schritt: Basis + Gewinn × Flammenmenge der Nachbarschaft (gedeckelt) */
export const FLAME = { IGN_BASE: 0.06, IGN_GAIN: 0.1, IGN_MAX: 0.5 };
const { IGN_BASE, IGN_GAIN, IGN_MAX } = FLAME;

/** Gase (und Flammen) als echte Pixel statt als Mengenfeld. Das Feld dient nur noch zum Umwandeln alter Spielstände. Feldwerte (Auftrieb, Diffusion, Zerfall) steuern die Pixelbewegung. */
export const gasPixels = { on: true, buoy: BUOY };

export class GasField {
  /** wird von der Simulation gesetzt: legt ein Gaspixel bei (x, y) an, false = kein Platz */
  spawn: ((x: number, y: number, eid: number, temp: number) => boolean) | null = null;
  private pend: Float32Array[] = [];
  readonly w: number; readonly h: number; readonly gw: number; readonly gh: number; readonly tw: number; readonly th: number;
  conc: Float32Array[]; private nxt: Float32Array[];
  temp: Float32Array; private tacc: Float32Array;
  private ux: Float32Array; private uy: Float32Array;
  private occ: Uint8Array;
  tile: Uint8Array; private tileNext: Uint8Array;
  /** Bitmaske der je Kachel (inkl. Nachbarn) vorkommenden Gasarten – nur diese werden gerechnet */
  private tmask: Uint16Array; private tmaskNext: Uint16Array; private fc: Float32Array; private tr: Float32Array; private pe: Float32Array;
  active = false;
  private blocks: Uint8Array;

  constructor(w: number, h: number, blocks: Uint8Array) {
    this.w = w; this.h = h; this.blocks = blocks;
    this.gw = Math.ceil(w / GAS_CELL); this.gh = Math.ceil(h / GAS_CELL);
    this.tw = Math.ceil(this.gw / TILE); this.th = Math.ceil(this.gh / TILE);
    const n = this.gw * this.gh;
    this.conc = Array.from({ length: NS }, () => new Float32Array(n));
    this.nxt = Array.from({ length: NS }, () => new Float32Array(n));
    this.temp = new Float32Array(n).fill(22); this.tacc = new Float32Array(n);
    this.ux = new Float32Array(n); this.uy = new Float32Array(n); this.occ = new Uint8Array(n);
    this.tile = new Uint8Array(this.tw * this.th); this.tileNext = new Uint8Array(this.tw * this.th);
    this.tmask = new Uint16Array(this.tw * this.th); this.tmaskNext = new Uint16Array(this.tw * this.th);
    this.fc = new Float32Array(n); this.tr = new Float32Array(n); this.pe = new Float32Array(n);
  }

  clear() {
    for (let s = 0; s < NS; s++) { this.conc[s].fill(0); this.nxt[s].fill(0); }
    this.temp.fill(22); this.tile.fill(0); this.tileNext.fill(0); this.tmask.fill(0); this.tmaskNext.fill(0); this.active = false;
  }

  private mark(cx: number, cy: number, bits: number, tile = this.tile, mask = this.tmask) {
    const tx = cx >> 3, ty = cy >> 3;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = tx + dx, y = ty + dy;
      if (x >= 0 && y >= 0 && x < this.tw && y < this.th) { tile[y * this.tw + x] = 1; mask[y * this.tw + x] |= bits; }
    }
  }

  total(c: number) { let t = 0; for (let s = 0; s < NS; s++) t += this.conc[s][c]; return t; }

  /** Gasmenge `amount` der Art s an Pixel (x, y) einleiten (Temperatur wird massengewichtet gemischt) */
  add(x: number, y: number, s: number, amount: number, temp: number) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    if (gasPixels.on && this.spawn) {
      const eid = s === GAS_FLAM ? ID.FIRE : GAS_SPECIES[s].eid;
      const c0 = (y >> 1) * this.gw + (x >> 1), pd = this.pend[s] ??= new Float32Array(this.gw * this.gh);
      pd[c0] += amount;
      while (pd[c0] >= 1) { if (!this.spawn(x, y, eid, temp)) break; pd[c0] -= 1; }
      if (pd[c0] > 0 && pd[c0] < 1 && Math.random() < pd[c0] * 0.5 && this.spawn(x, y, eid, temp)) pd[c0] = 0;
      if (pd[c0] > 4) pd[c0] = 4; // Volumen-Deckel: was keinen Platz findet, verfällt (sonst staut sich unbegrenzt Gas)
      return;
    }
    const cx = x >> 1, cy = y >> 1, c = cy * this.gw + cx, tot = this.total(c);
    this.temp[c] = tot > 0 ? (this.temp[c] * tot + temp * amount) / (tot + amount) : temp;
    this.conc[s][c] += amount;
    this.mark(cx, cy, 1 << s); this.active = true;
  }

  /** Alte Spielstände: Feldmengen in Pixel umwandeln und das Feld leeren */
  toPixels() {
    if (!this.spawn) return;
    const gw = this.gw, gh = this.gh;
    for (let s = 0; s < NS; s++) { const a = this.conc[s]; for (let c = 0; c < gw * gh; c++) { const m = a[c]; if (m > 0.05) { a[c] = 0; this.add((c % gw) * 2, ((c / gw) | 0) * 2, s, m, this.temp[c]); } } }
    this.clear();
  }

  /** Menge der Art s an Pixel (x, y) */
  at(s: number, x: number, y: number) {
    if (!this.active || x < 0 || y < 0 || x >= this.w || y >= this.h) return 0;
    return this.conc[s][(y >> 1) * this.gw + (x >> 1)];
  }

  /** Entnimmt bis zu `amount` der Art s an Pixel (x, y); liefert die tatsächlich entnommene Menge */
  take(s: number, x: number, y: number, amount: number) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return 0;
    const c = (y >> 1) * this.gw + (x >> 1), v = Math.min(this.conc[s][c], amount);
    this.conc[s][c] -= v;
    return v;
  }

  /** Reaktionspartner (Flamme, Lava, Funke …) im 3×3-Umfeld von Pixel (x, y)? */
  reactorAt(sim: Sim, x: number, y: number) {
    const { w, h, type } = sim;
    for (let dy = -1; dy <= 1; dy++) {
      const yy = y + dy; if (yy < 0 || yy >= h) continue;
      for (let dx = -1; dx <= 1; dx++) { const xx = x + dx; if (xx >= 0 && xx < w && RXT[type[yy * w + xx]]) return true; }
    }
    return false;
  }

  /** Bitmaske der brennbaren Arten */
  private flamMask = GAS_SPECIES.reduce((m, sp, s) => (sp.burn < Infinity ? m | (1 << s) : m), 0);

  /** Flamme im Umkreis r (Chebyshev) von Pixel (x, y)? */
  reactorNear(sim: Sim, x: number, y: number, r: number) {
    const { w, h, type } = sim;
    for (let dy = -r; dy <= r; dy++) {
      const yy = y + dy; if (yy < 0 || yy >= h) continue;
      for (let dx = -r; dx <= r; dx++) { const xx = x + dx; if (xx >= 0 && xx < w && type[yy * w + xx] === ID.FIRE) return true; }
    }
    return false;
  }

  /**
   * Verbrennung im Feld: eine Zelle mit brennbarem Gas brennt, wenn Flamme in ihr oder ihren Nachbarzellen steht (Summe ≥ 0,12; Diagonalen
   * zählen 0,7 → die Front läuft rund), die Zelle über der Zündtemperatur liegt oder ein Zünder (Funke, Lava, Flammenpixel) anliegt.
   * Je Schritt verbrennt der Anteil `brate` → Flammengas (heiß), CO₂ bzw. Dampf, ein Druckpuls ∝ verbrannter Menge. Flammengas kühlt aus,
   * wird zu etwas Ruß/CO₂ und wird von Wasser/CO₂ gelöscht. Gibt die neue Gasartenmaske der Zelle zurück.
   */
  private combust(sim: Sim, cx: number, cy: number, c: number, mask: number): number {
    const { nxt, gw, gh, temp } = this, FL = GAS_FLAM, fa = nxt[FL];
    let mk = mask;
    let nf = fa[c];
    const L = cx > 0, R = cx < gw - 1, U = cy > 0, D = cy < gh - 1;
    if (L) nf += fa[c - 1]; if (R) nf += fa[c + 1]; if (U) nf += fa[c - gw]; if (D) nf += fa[c + gw];
    if (L && U) nf += 0.7 * fa[c - gw - 1]; if (R && U) nf += 0.7 * fa[c - gw + 1]; if (L && D) nf += 0.7 * fa[c + gw - 1]; if (R && D) nf += 0.7 * fa[c + gw + 1];
    const Tc0 = temp[c];
    if (mask & this.flamMask) {
      let mass = 0;
      for (let s = 0; s < NS; s++) if ((mask >> s) & 1) mass += nxt[s][c];
      let burned = 0, hs = -1, Tf = 0;
      for (let s = 0; s < NS; s++) {
        if (!((this.flamMask >> s) & 1)) continue;
        const v = nxt[s][c]; if (v < 0.01) continue;
        const sp = GAS_SPECIES[s];
        let go = Tc0 > sp.burn || (nf >= 0.12 && rnd() < Math.min(IGN_MAX, IGN_BASE + IGN_GAIN * nf)); // Frontgeschwindigkeit ≈ Zündwahrscheinlichkeit (Zellen je Schritt)
        if (!go) { if (hs < 0) hs = this.reactorAt(sim, cx * 2, cy * 2) || this.reactorAt(sim, cx * 2 + 1, cy * 2 + 1) ? 1 : 0; go = hs === 1; }
        if (!go) continue;
        const mb = v * sp.brate;
        nxt[s][c] = v - mb; burned += mb;
        const prod = sp.key === 'HYDR' ? G_STEM : G_CO2;
        nxt[prod][c] += mb * 0.35; mk |= 1 << prod;
        sim.burnBlast(cx * 2, cy * 2, mb, sp.ex);
        const tf = sp.key === 'HYDR' ? 1300 : Math.min(1500, 1000 + sp.ex * 60); if (tf > Tf) Tf = tf;
      }
      if (burned > 0) {
        fa[c] += burned; mk |= FLBIT;
        if (mass > 0 && Tf > Tc0) temp[c] = (Tc0 * (mass - burned) + Tf * burned) / mass;
      }
    }
    const fv = fa[c];
    if (fv > 0) {
      const Tc = temp[c];
      let cool = Tc < 600 ? 0.3 : 0.07;
      const q = this.flameTouch(sim, cx, cy, Tc, fv);
      if (q) cool = Math.min(0.8, cool + 0.2 * q);
      if (nxt[G_CO2][c] > 0.5) cool += 0.1; // CO₂ erstickt Flammen
      const loss = fv * cool;
      fa[c] = fv - loss < 0.01 ? 0 : fv - loss;
      if (nxt[G_SMKE][c] < 7) { nxt[G_SMKE][c] += loss * 0.12; mk |= 1 << G_SMKE; }
      nxt[G_CO2][c] += loss * 0.2; mk |= 1 << G_CO2;
    }
    return mk;
  }

  /** Flamme heizt Pixel im 4×4-Umfeld der Zelle auf (zündet Brennstoff, kocht Wasser); liefert die Zahl löschender Berührungen */
  private flameTouch(sim: Sim, cx: number, cy: number, T: number, fv: number): number {
    const { w, h, type, temp } = sim;
    const x0 = cx * 2 - 1, y0 = cy * 2 - 1, k = Math.min(0.12, 0.05 * fv);
    let q = 0, hit = false;
    for (let dy = 0; dy < 4; dy++) {
      const y = y0 + dy; if (y < 0 || y >= h) continue;
      for (let dx = 0; dx < 4; dx++) {
        const x = x0 + dx; if (x < 0 || x >= w) continue;
        const i = y * w + x, t = type[i];
        if (!t || t === ID.WALL || ISGAS[t]) continue;
        if (QUENCH[t]) q++;
        temp[i] += (T - temp[i]) * k; hit = true;
      }
    }
    if (hit) sim.wakeRect(Math.max(0, x0), Math.max(0, y0), Math.min(w - 1, x0 + 3), Math.min(h - 1, y0 + 3));
    return q > 2 ? 2 : q;
  }

  /** Reaktive Gase an Flammen & Co. wieder zu echten Pixeln machen (maximal ein Pixel je freiem Zellpixel und Schritt) */
  private materialize(sim: Sim, cx: number, cy: number, c: number, T: number, mask: number) {
    if (!(mask & MATMASK)) return;
    const { w, h, type } = sim, nxt = this.nxt;
    for (let q = 0; q < 4; q++) {
      const x = cx * 2 + (q & 1), y = cy * 2 + (q >> 1);
      if (x >= w || y >= h || type[y * w + x] || (sim.ew[y * w + x] && !sim.ewOpen[y * w + x])) continue;
      const hot = this.reactorAt(sim, x, y);
      // Kettenreaktion: brennbare Gase zünden schon auf Distanz 2–3 (Flammenfront läuft explosionsartig durch die Wolke)
      let tot = 0;
      for (let s = 0; s < NS; s++) { const sp = GAS_SPECIES[s]; if (((mask >> s) & 1) && sp.rx && sp.burn === Infinity && (hot || T > sp.burn)) tot += nxt[s][c]; }
      if (tot < 0.4) continue;
      let r = rnd() * tot;
      for (let s = 0; s < NS; s++) {
        const sp = GAS_SPECIES[s]; if (!((mask >> s) & 1) || !sp.rx || sp.burn < Infinity || !(hot || T > sp.burn)) continue;
        r -= nxt[s][c];
        if (r <= 0) {
          nxt[s][c] = Math.max(0, nxt[s][c] - 1);
          // brennbares Gas wird gleich über der Zündtemperatur geboren → entzündet sich im nächsten Schritt von selbst
          sim.place(y * w + x, sp.eid, T);
          break;
        }
      }
    }
  }

  /** Farbe und Deckkraft der Gaswolke an Pixel (x, y): out = [r, g, b, alpha] (bilinear, alle Gasarten gemischt) */
  shadeAt(x: number, y: number, out: number[], frame = 0) {
    out[3] = 0;
    if (!this.active || !this.tile[(y >> 4) * this.tw + (x >> 4)]) return;
    const { gw, gh } = this;
    const fx = Math.min(gw - 1.001, Math.max(0, (x + 0.5) / GAS_CELL - 0.5)), fy = Math.min(gh - 1.001, Math.max(0, (y + 0.5) / GAS_CELL - 0.5));
    const ix = fx | 0, iy = fy | 0;
    let tx = fx - ix, ty = fy - iy; tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty); // weiche Interpolation: keine sichtbaren Zellkanten
    const a = iy * gw + ix, b = ix + 1 < gw ? a + 1 : a, d = iy + 1 < gh ? a + gw : a, e = d + (b - a);
    // Anschmiegen: belegte Zellen (Wand, Boden, Pulver, Flüssigkeit) tragen kein Gas und würden die Wolke zur Fläche hin ausblenden.
    // Ihr Gewicht wird deshalb auf die freien Eckzellen umverteilt – die Wolke reicht bis an die Fläche heran statt davor zu enden.
    const occ = this.occ;
    let wa = (1 - tx) * (1 - ty), wb = tx * (1 - ty), wd = (1 - tx) * ty, we = tx * ty;
    if (occ[a]) wa = 0; if (occ[b]) wb = 0; if (occ[d]) wd = 0; if (occ[e]) we = 0;
    const wsum = wa + wb + wd + we;
    if (wsum <= 0) return; // Pixel liegt vollständig in belegten Zellen
    wa /= wsum; wb /= wsum; wd /= wsum; we /= wsum;
    let keep = 1, rr = 0, gg = 0, bb = 0, ws = 0;
    // sanft wabernde Wolkenstruktur (Sandspiel-Look): langsames Rauschen moduliert Dichte und Deckkraft
    // zwei Rauschlagen, die langsam in verschiedene Richtungen driften
    const o1 = (frame * 0.12) | 0, o2 = (frame * 0.07) | 0;
    const nz = NOISE[(((y + o1) & (NT - 1)) * NT) + ((x + o2) & (NT - 1))] * 0.6 + NOISE[(((y * 2 - o2) & (NT - 1)) * NT) + ((x * 2 + o1) & (NT - 1))] * 0.4;
    for (let s = 0; s < NS; s++) {
      const arr = this.conc[s], v = arr[a] * wa + arr[b] * wb + arr[d] * wd + arr[e] * we;
      if (v < 0.004) continue;
      if (s === GAS_FLAM) { // Flamme: Farbe aus der Temperatur (rotglühend → orange → gelbweiß), Deckkraft aus der Menge
        const vf = v * (1 + 0.28 * nz), tt = this.temp, Tt = tt[a] * wa + tt[b] * wb + tt[d] * wd + tt[e] * we;
        const hot = Math.max(0, Math.min(1, (Tt - 450) / 950)), alf = Math.min(0.92, 1 - Math.exp(-0.8 * vf)) * Math.max(0, Math.min(1, (Tt - 380) / 250));
        if (alf <= 0.01) continue;
        rr += 255 * alf; gg += (50 + 205 * Math.pow(hot, 1.1)) * alf; bb += (10 + 215 * hot * hot * hot) * alf; ws += alf; keep *= 1 - alf;
        continue;
      }
      // verdichtetes Gas wirkt dichter, satter und etwas heller (Kompression ist sichtbar)
      const sp = GAS_SPECIES[s], vn = v * (1 + 0.28 * nz), kv = sp.k * (vn > 0 ? vn : 0), al = Math.min(0.9, 1 - Math.exp(-kv)), dn = Math.min(1, vn / 5), gl = 1 + 0.25 * Math.min(1, v / 12);
      rr += Math.min(255, (sp.thin[0] + (sp.dense[0] - sp.thin[0]) * dn) * gl) * al; gg += Math.min(255, (sp.thin[1] + (sp.dense[1] - sp.thin[1]) * dn) * gl) * al; bb += Math.min(255, (sp.thin[2] + (sp.dense[2] - sp.thin[2]) * dn) * gl) * al;
      ws += al; keep *= 1 - al;
    }
    if (ws > 0) { out[0] = rr / ws; out[1] = gg / ws; out[2] = bb / ws; out[3] = 1 - keep; }
  }

  /** Nach dem Laden / Größenänderung: Kacheln mit Gas markieren */
  rebuild() {
    this.tile.fill(0); this.tmask.fill(0); this.active = false;
    for (let cy = 0; cy < this.gh; cy++) for (let cx = 0; cx < this.gw; cx++) {
      const c = cy * this.gw + cx;
      for (let s = 0; s < NS; s++) { const v = this.conc[s][c]; if (!(v >= 0)) this.conc[s][c] = 0; }
      let bits = 0;
      for (let s = 0; s < NS; s++) if (this.conc[s][c] > 0) bits |= 1 << s;
      if (bits) { this.mark(cx, cy, bits); this.active = true; }
    }
  }

  copyFrom(o: GasField) {
    const gw = Math.min(this.gw, o.gw), gh = Math.min(this.gh, o.gh);
    for (let cy = 0; cy < gh; cy++) for (let cx = 0; cx < gw; cx++) {
      const a = cy * this.gw + cx, b = cy * o.gw + cx;
      for (let s = 0; s < NS; s++) this.conc[s][a] = o.conc[s][b];
      this.temp[a] = o.temp[b];
    }
    this.rebuild();
  }

  step(sim: Sim) {
    if (!this.active) return;
    const { gw, gh, tw, th, conc, nxt, temp, tacc, ux, uy, occ, tile, tileNext, blocks, tmask, tmaskNext, fc, tr, pe } = this;
    const { type, w, h } = sim;
    const tt = sim.frame * 0.02;

    // Durchgang A: Zellen der aktiven Kacheln vorbereiten (Belegung, Strömung ohne Auftrieb, Mischungsgrößen)
    for (let ky = 0; ky < th; ky++) for (let kx = 0; kx < tw; kx++) {
      const ti = ky * tw + kx;
      if (!tile[ti]) continue;
      const mask = tmask[ti];
      const cy1 = Math.min(gh, (ky + 1) * TILE), cx1 = Math.min(gw, (kx + 1) * TILE);
      for (let cy = ky * TILE; cy < cy1; cy++) for (let cx = kx * TILE; cx < cx1; cx++) {
        const c = cy * gw + cx;
        tacc[c] = 0;
        const px = cx * 2, py = cy * 2;
        let cnt = 0;
        for (let q = 0; q < 4; q++) {
          const x = px + (q & 1), y = py + (q >> 1);
          if (x >= w || y >= h) continue;
          const i = y * w + x, t = type[i];
          if (t && blocks[t]) cnt++;
          else if (sim.ew[i] && !sim.ewOpen[i]) cnt += 2;
        }
        occ[c] = cnt >= 2 ? 1 : 0;
        let tot = 0;
        for (let s = 0; s < NS; s++) if ((mask >> s) & 1) tot += conc[s][c];
        if (occ[c] || tot < 0.0005) { ux[c] = 0; uy[c] = 0; fc[c] = 0; continue; }
        sim.sample2(sim.vx, sim.vy, px + 1, py + 1); const ax = sim.sax, ay = sim.say;
        let vx = (ax * 3) / GAS_CELL + fsin(cy * 0.21 + tt * 1.55 + 2 * fsin(cx * 0.17 - tt * 1.15)) * 0.085 + (rnd() - 0.5) * 0.08;
        let vy = (ay * 3) / GAS_CELL + fsin(cx * 0.19 - tt * 1.35 + 2 * fsin(cy * 0.15 + tt * 0.95)) * 0.085 + (rnd() - 0.5) * 0.08;
        if (vx > MAX_U) vx = MAX_U; else if (vx < -MAX_U) vx = -MAX_U;
        if (vy > MAX_U - 1) vy = MAX_U - 1; else if (vy < -(MAX_U - 1)) vy = -(MAX_U - 1);
        ux[c] = vx; uy[c] = vy;
        // Auftrieb je Gasart: Dichte relativ zur Umgebungsluft (ideales Gasgesetz: heiß = leicht, H₂/He steigen, Cl₂/CO₂ sinken)
        fc[c] = Math.min(1, tot / 2);
        tr[c] = (sim.hv[sim.cell(px + 1, py + 1)] + 273.15) / (temp[c] + 273.15);
      }
    }

    // Durchgang B: Mengen verteilen (konservativ: gesperrte Ziele geben die Menge an die Quellzelle zurück)
    for (let ky = 0; ky < th; ky++) for (let kx = 0; kx < tw; kx++) {
      const ti = ky * tw + kx;
      if (!tile[ti]) continue;
      const mask = tmask[ti];
      const cy1 = Math.min(gh, (ky + 1) * TILE), cx1 = Math.min(gw, (kx + 1) * TILE);
      for (let cy = ky * TILE; cy < cy1; cy++) for (let cx = kx * TILE; cx < cx1; cx++) {
        const c = cy * gw + cx;
        const T = temp[c];
        if (occ[c]) {
          // Zelle wurde zugebaut: Gas weicht in freie Nachbarzellen aus (ohne freie Nachbarn bleibt es liegen)
          let free = 0;
          for (let q = 0; q < 4; q++) { const nx = cx + (q === 0 ? -1 : q === 1 ? 1 : 0), ny = cy + (q === 2 ? -1 : q === 3 ? 1 : 0); if (nx >= 0 && ny >= 0 && nx < gw && ny < gh && !occ[ny * gw + nx]) free++; }
          for (let s = 0; s < NS; s++) {
            if (!((mask >> s) & 1)) continue;
            const m = conc[s][c]; if (m <= 0) continue;
            if (!free) { nxt[s][c] += m; tacc[c] += m * T; continue; }
            for (let q = 0; q < 4; q++) {
              const nx = cx + (q === 0 ? -1 : q === 1 ? 1 : 0), ny = cy + (q === 2 ? -1 : q === 3 ? 1 : 0);
              if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
              const d = ny * gw + nx; if (occ[d]) continue;
              nxt[s][d] += m / free; tacc[d] += (m / free) * T;
            }
          }
          continue;
        }
        const f = fc[c], r = tr[c], bx = cx + ux[c];
        // Druckausgleich: überfüllte Zellen geben Menge an Nachbarn mit geringerem Druck ab (Fluss ∝ Druckdifferenz – stabil, ohne Schachbrettmuster)
        let totc = 0;
        for (let s = 0; s < NS; s++) if ((mask >> s) & 1) totc += conc[s][c];
        let e0 = 0, e1 = 0, e2 = 0, e3 = 0;
        if (pe[c] > 0 && totc > 0) {
          const k = EXPAND / Math.max(totc, 1), p0 = pe[c];
          if (cx > 0 && !occ[c - 1] && p0 > pe[c - 1]) e0 = Math.min(0.15, k * (p0 - pe[c - 1]));
          if (cx < gw - 1 && !occ[c + 1] && p0 > pe[c + 1]) e1 = Math.min(0.15, k * (p0 - pe[c + 1]));
          if (cy > 0 && !occ[c - gw] && p0 > pe[c - gw]) e2 = Math.min(0.15, k * (p0 - pe[c - gw]));
          if (cy < gh - 1 && !occ[c + gw] && p0 > pe[c + gw]) e3 = Math.min(0.15, k * (p0 - pe[c + gw]));
        }
        const eAll = e0 + e1 + e2 + e3;
        for (let s = 0; s < NS; s++) {
          if (!((mask >> s) & 1)) continue;
          const m = conc[s][c];
          if (m <= 0) continue;
          const sp = GAS_SPECIES[s], n4 = nxt[s];
          // dichtes Gas diffundiert stärker (verteilt sich glatt, keine harten Pixelkanten); 8 Nachbarn, diagonal halb so stark
          const df = Math.min(0.1, sp.diff * (1 + 0.12 * Math.min(m, 10))), move = m * (1 - 4.2 * df) * (1 - eAll);
          let vy = uy[c] - (BUOY * f * (1 - sp.rel * r)) / GAS_CELL;
          if (vy > MAX_U) vy = MAX_U; else if (vy < -MAX_U) vy = -MAX_U;
          const fx = bx, fy = cy + vy, ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
          // Strömung: bilineare Verteilung auf die vier Zielzellen
          for (let q = 0; q < 4; q++) {
            const dx = ix + (q & 1), dy = iy + (q >> 1), wgt = ((q & 1) ? tx : 1 - tx) * ((q >> 1) ? ty : 1 - ty), part = move * wgt;
            if (part <= 0) continue;
            if (dx < 0 || dy < 0 || dx >= gw || dy >= gh) {
              // durchlässiger Weltrand: Gas verlässt die Welt; geschlossener Rand: es bleibt in der Zelle
              const oe = sim.openEdges;
              if ((dx < 0 || dx >= gw) ? oe.walls : dy < 0 ? oe.ceil : oe.floor) continue;
              n4[c] += part; tacc[c] += part * T; continue;
            }
            const d = dy * gw + dx;
            if (occ[d]) { n4[c] += part; tacc[c] += part * T; } else { n4[d] += part; tacc[d] += part * T; }
          }
          if (eAll > 0) {
            if (e0 > 0) { n4[c - 1] += m * e0; tacc[c - 1] += m * e0 * T; }
            if (e1 > 0) { n4[c + 1] += m * e1; tacc[c + 1] += m * e1 * T; }
            if (e2 > 0) { n4[c - gw] += m * e2; tacc[c - gw] += m * e2 * T; }
            if (e3 > 0) { n4[c + gw] += m * e3; tacc[c + gw] += m * e3 * T; }
          }
          // Diffusion in die acht Nachbarn
          const dc = m * df * 0.7 * (1 - eAll), dd = m * df * 0.35 * (1 - eAll);
          for (let q = 0; q < 8; q++) {
            const sx = q < 4 ? (q === 0 ? -1 : q === 1 ? 1 : 0) : (q & 1 ? 1 : -1), sy = q < 4 ? (q === 2 ? -1 : q === 3 ? 1 : 0) : (q & 2 ? 1 : -1);
            const nx = cx + sx, ny = cy + sy, dm = q < 4 ? dc : dd;
            if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
            const d = ny * gw + nx;
            if (occ[d]) { n4[c] += dm; tacc[c] += dm * T; } else { n4[d] += dm; tacc[d] += dm * T; }
          }
        }
      }
    }

    // Durchgang C: Zerfall, Abkühlung zur Lufttemperatur, Kondensation, Reaktionen, Kacheln neu bestimmen
    tileNext.fill(0); tmaskNext.fill(0);
    let any = false;
    for (let ky = 0; ky < th; ky++) for (let kx = 0; kx < tw; kx++) {
      const ti = ky * tw + kx;
      if (!tile[ti]) continue;
      const mask = tmask[ti];
      const cy1 = Math.min(gh, (ky + 1) * TILE), cx1 = Math.min(gw, (kx + 1) * TILE);
      let bits = 0;
      for (let cy = ky * TILE; cy < cy1; cy++) for (let cx = kx * TILE; cx < cx1; cx++) {
        const c = cy * gw + cx;
        let tot = 0;
        for (let s = 0; s < NS; s++) if ((mask >> s) & 1) { tot += nxt[s][c]; conc[s][c] = 0; }
        const air = sim.hv[sim.cell(cx * 2, cy * 2)];
        if (tot <= 0) { temp[c] = air; pe[c] = 0; continue; }
        const T = tacc[c] / tot;
        let alive = 0;
        for (let s = 0; s < NS; s++) {
          if (!((mask >> s) & 1)) continue;
          let v = nxt[s][c] * (1 - GAS_SPECIES[s].decay);
          if (v < 0.0008) v = 0; // dünne Reste lösen sich auf
          nxt[s][c] = v; alive += v;
        }
        if (alive <= 0) { temp[c] = air; pe[c] = 0; continue; }
        temp[c] = T + (air - T) * 0.03;
        let mk = mask;
        if ((mask & (this.flamMask | FLBIT)) !== 0) mk = this.combust(sim, cx, cy, c, mask);
        const Tc = temp[c];
        // Siedepunkte: unterhalb der (druckabhängigen) Siedetemperatur kondensiert das Gas zu Flüssigkeit bzw. Feststoff
        for (let s = 0; s < NS; s++) {
          const sp = GAS_SPECIES[s], v = nxt[s][c];
          if (!sp.cond || v < 0.02) continue;
          const used = sim.gasPhase(sp.eid, cx * 2, cy * 2, Tc, v);
          if (used > 0) nxt[s][c] = v - used < 0.003 ? 0 : v - used;
        }
        this.materialize(sim, cx, cy, c, Tc, mk);
        let left = 0;
        for (let s = 0; s < NS; s++) if (((mk >> s) & 1) && nxt[s][c] > 0) { bits |= 1 << s; left += nxt[s][c]; }
        pe[c] = Math.max(0, left * ((Tc + 273.15) / (air + 273.15)) - 4); // bis ≈ 4 Einheiten je Zelle lässt sich Gas zusammenpressen, darüber dehnt es sich aus
      }
      if (bits) { any = true; this.mark(kx * TILE, ky * TILE, bits, tileNext, tmaskNext); }
    }
    for (let s = 0; s < NS; s++) { const a = conc[s]; conc[s] = nxt[s]; nxt[s] = a; }
    this.tile = tileNext; this.tileNext = tile; this.tmask = tmaskNext; this.tmaskNext = tmask;
    this.active = any;
  }
}
