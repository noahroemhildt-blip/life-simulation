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
}

/**
 * Alle Gase als Feld. rel = molare Masse / 28,96 (Dichte relativ zu Luft bei gleicher Temperatur):
 * H₂ 0,07 · He 0,14 · CH₄ 0,55 · NH₃ 0,59 · Dampf 0,62 · Ne 0,70 · N₂ 0,97 · O₂ 1,10 · Ar 1,38 · CO₂/Propan 1,52 · Butan 2,0 · Cl₂ 2,45.
 * Siedepunkte stehen in elements.ts (boil) und werden vom Feld zur Kondensation genutzt.
 * Radon, Deuterium, Flammen und Staubwolken bleiben Teilchen (Zerfall bzw. Fusion bzw. eigene Lebensdauer).
 */
type Def = [key: string, rel: number, decay: number, diff: number, thin: [number, number, number], dense: [number, number, number], k: number, opa: number];
const DEFS: Def[] = [
  ['SMKE', 1.0, 0.0012, 0.05, [158, 158, 166], [30, 30, 36], 0.85, 0.09],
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
];
const NORX = new Set(['SMKE', 'CO2', 'STEM', 'NITG', 'HELI', 'ARGN']);
export const GAS_SPECIES: GasSpecies[] = DEFS.map(([key, rel, decay, diff, thin, dense, k, opa]) => {
  const el = ELEMENTS.find((e) => e.key === key)!, sub = ELEMENTS.find((e) => e.key === (el.sub ?? key))!;
  return { key, rel, decay, diff, thin, dense, k, opa, eid: ID[key], rx: !NORX.has(key), burn: el.flammable ? el.burnTemp ?? 400 : Infinity, cond: sub.boil !== undefined };
});
/** Element-ID → Gasart-Index (−1 = kein Feldgas) */
export const GAS_OF = new Int8Array(ELEMENTS.length).fill(-1);
GAS_SPECIES.forEach((sp, k) => { GAS_OF[sp.eid] = k; });
/** Typen, die Gase entzünden oder mit ihnen reagieren (Flamme, Lava, Schmelze, Funke, Natrium/Lithium) */
const RXT = new Uint8Array(ELEMENTS.length);
for (const k of ['FIRE', 'LAVA', 'MELT', 'SPRK', 'SODM', 'LITH']) if (ID[k] !== undefined) RXT[ID[k]] = 1;
const NS = GAS_SPECIES.length;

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

export class GasField {
  readonly w: number; readonly h: number; readonly gw: number; readonly gh: number; readonly tw: number; readonly th: number;
  conc: Float32Array[]; private nxt: Float32Array[];
  temp: Float32Array; private tacc: Float32Array;
  private ux: Float32Array; private uy: Float32Array;
  private occ: Uint8Array;
  tile: Uint8Array; private tileNext: Uint8Array;
  /** Bitmaske der je Kachel (inkl. Nachbarn) vorkommenden Gasarten – nur diese werden gerechnet */
  private tmask: Uint16Array; private tmaskNext: Uint16Array; private fc: Float32Array; private tr: Float32Array; private pe: Float32Array; private od: Float32Array; private lit: Float32Array;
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
    this.fc = new Float32Array(n); this.tr = new Float32Array(n); this.pe = new Float32Array(n); this.od = new Float32Array(n); this.lit = new Float32Array(n).fill(1);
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
    const cx = x >> 1, cy = y >> 1, c = cy * this.gw + cx, tot = this.total(c);
    this.temp[c] = tot > 0 ? (this.temp[c] * tot + temp * amount) / (tot + amount) : temp;
    this.conc[s][c] += amount;
    this.mark(cx, cy, 1 << s); this.active = true;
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

  /** Reaktive Gase an Flammen & Co. wieder zu echten Pixeln machen (maximal ein Pixel je freiem Zellpixel und Schritt) */
  private materialize(sim: Sim, cx: number, cy: number, c: number, T: number, mask: number) {
    const { w, h, type } = sim, nxt = this.nxt;
    for (let q = 0; q < 4; q++) {
      const x = cx * 2 + (q & 1), y = cy * 2 + (q >> 1);
      if (x >= w || y >= h || type[y * w + x] || (sim.ew[y * w + x] && !sim.ewOpen[y * w + x])) continue;
      const hot = this.reactorAt(sim, x, y);
      let tot = 0;
      for (let s = 0; s < NS; s++) { const sp = GAS_SPECIES[s]; if (((mask >> s) & 1) && sp.rx && (hot || T > sp.burn)) tot += nxt[s][c]; }
      if (tot < 0.5) continue;
      let r = rnd() * tot;
      for (let s = 0; s < NS; s++) {
        const sp = GAS_SPECIES[s]; if (!((mask >> s) & 1) || !sp.rx || !(hot || T > sp.burn)) continue;
        r -= nxt[s][c];
        if (r <= 0) { nxt[s][c] = Math.max(0, nxt[s][c] - 1); sim.place(y * w + x, sp.eid, T); break; }
      }
    }
  }

  /** Lichtabsorption je Pixel an (x, y) – Rauch wirft Schatten */
  opacityAt(x: number, y: number) {
    if (!this.active || !this.tile[(y >> 4) * this.tw + (x >> 4)]) return 0;
    const c = (y >> 1) * this.gw + (x >> 1);
    let o = 0;
    for (let s = 0; s < NS; s++) o += this.conc[s][c] * GAS_SPECIES[s].opa;
    return o;
  }

  /**
   * Beleuchtung der Wolken vor dem Zeichnen: optische Tiefe je Zelle, dann von oben nach unten die Sonnendurchlässigkeit
   * (Selbstschatten – die Oberseite einer dichten Wolke ist hell, die Unterseite dunkel und bläulich).
   */
  prepareLight() {
    const { gw, gh, tw, th, conc, od, lit, tile, tmask } = this;
    od.fill(0);
    for (let ky = 0; ky < th; ky++) for (let kx = 0; kx < tw; kx++) {
      const ti = ky * tw + kx;
      if (!tile[ti]) continue;
      const mask = tmask[ti], cy1 = Math.min(gh, (ky + 1) * TILE), cx1 = Math.min(gw, (kx + 1) * TILE);
      for (let cy = ky * TILE; cy < cy1; cy++) for (let cx = kx * TILE; cx < cx1; cx++) {
        const c = cy * gw + cx; let o = 0;
        for (let s = 0; s < NS; s++) if ((mask >> s) & 1) { const v = conc[s][c]; if (v > 0) o += v * GAS_SPECIES[s].k; }
        od[c] = o;
      }
    }
    for (let cx = 0; cx < gw; cx++) {
      let t = 1;
      for (let cy = 0; cy < gh; cy++) {
        const c = cy * gw + cx, o = od[c];
        lit[c] = t;
        t = t * Math.exp(-0.32 * o) + (1 - t) * (o > 0.02 ? 0.0 : 0.15); // frei von Gas: Licht kehrt zurück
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
    const L = (this.lit[a] * (1 - tx) + this.lit[b] * tx) * (1 - ty) + (this.lit[d] * (1 - tx) + this.lit[e] * tx) * ty;
    let keep = 1, rr = 0, gg = 0, bb = 0, ws = 0, tv = 0;
    // sanft wabernde Wolkenstruktur (Sandspiel-Look): langsames Rauschen moduliert Dichte und Deckkraft
    // zwei Rauschlagen, die langsam in verschiedene Richtungen driften
    const o1 = (frame * 0.12) | 0, o2 = (frame * 0.07) | 0;
    const nz = NOISE[(((y + o1) & (NT - 1)) * NT) + ((x + o2) & (NT - 1))] * 0.6 + NOISE[(((y * 2 - o2) & (NT - 1)) * NT) + ((x * 2 + o1) & (NT - 1))] * 0.4;
    for (let s = 0; s < NS; s++) {
      const arr = this.conc[s], v = (arr[a] * (1 - tx) + arr[b] * tx) * (1 - ty) + (arr[d] * (1 - tx) + arr[e] * tx) * ty;
      if (v < 0.004) continue;
      // Struktur: an dünnen Rändern reißt die Wolke in Schleier auf, im Kern ist sie gleichmäßiger
      const sp = GAS_SPECIES[s], wisp = 0.22 + 0.55 * Math.exp(-v * 0.9), vn = v * (1 + wisp * nz), kv = sp.k * (vn > 0 ? vn : 0), al = Math.min(0.92, 1 - Math.exp(-kv)), dn = Math.min(1, vn / 6);
      // Licht: sonnenbeschienene Seiten warm und hell, Schatten kühl und dunkler; dünnes Gas streut Licht nach vorn (heller)
      const lc = 0.58 + 0.5 * L, scat = 1 + 0.22 * Math.exp(-v * 0.6), cr = Math.min(1.12, lc * scat), tr = 0.9 + 0.12 * L, tb = 1.08 - 0.12 * L;
      const c0 = sp.thin[0] + (sp.dense[0] - sp.thin[0]) * dn, c1 = sp.thin[1] + (sp.dense[1] - sp.thin[1]) * dn, c2 = sp.thin[2] + (sp.dense[2] - sp.thin[2]) * dn;
      rr += Math.min(255, c0 * cr * tr) * al; gg += Math.min(255, c1 * cr * (0.96 + 0.05 * L)) * al; bb += Math.min(255, c2 * cr * tb) * al;
      tv += v;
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
        const ax = sim.sample(sim.vx, px + 1, py + 1), ay = sim.sample(sim.vy, px + 1, py + 1);
        let vx = (ax * 3) / GAS_CELL + Math.sin(cy * 0.21 + tt * 1.55 + 2 * Math.sin(cx * 0.17 - tt * 1.15)) * 0.085 + (rnd() - 0.5) * 0.08;
        let vy = (ay * 3) / GAS_CELL + Math.sin(cx * 0.19 - tt * 1.35 + 2 * Math.sin(cy * 0.15 + tt * 0.95)) * 0.085 + (rnd() - 0.5) * 0.08;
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
            if (dx < 0 || dy < 0 || dx >= gw || dy >= gh) continue; // offener Weltrand: Gas verlässt die Welt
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
        const Tc = temp[c];
        // Siedepunkte: unterhalb der (druckabhängigen) Siedetemperatur kondensiert das Gas zu Flüssigkeit bzw. Feststoff
        for (let s = 0; s < NS; s++) {
          const sp = GAS_SPECIES[s], v = nxt[s][c];
          if (!sp.cond || v < 0.02) continue;
          const used = sim.gasPhase(sp.eid, cx * 2, cy * 2, Tc, v);
          if (used > 0) nxt[s][c] = v - used < 0.003 ? 0 : v - used;
        }
        this.materialize(sim, cx, cy, c, Tc, mask);
        let left = 0;
        for (let s = 0; s < NS; s++) if (((mask >> s) & 1) && nxt[s][c] > 0) { bits |= 1 << s; left += nxt[s][c]; }
        pe[c] = Math.max(0, left * ((Tc + 273.15) / (air + 273.15)) - 4); // bis ≈ 4 Einheiten je Zelle lässt sich Gas zusammenpressen, darüber dehnt es sich aus
      }
      if (bits) { any = true; this.mark(kx * TILE, ky * TILE, bits, tileNext, tmaskNext); }
    }
    for (let s = 0; s < NS; s++) { const a = conc[s]; conc[s] = nxt[s]; nxt[s] = a; }
    this.tile = tileNext; this.tileNext = tile; this.tmask = tmaskNext; this.tmaskNext = tmask;
    this.active = any;
  }
}
