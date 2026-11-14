import type { Sim } from './engine';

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
const MAX_U = 2.5; // maximale Verschiebung in Zellen je Schritt (muss < TILE bleiben)

export interface GasSpecies {
  key: string;
  /** Dichte relativ zu Luft bei gleicher Temperatur */
  rel: number;
  /** Zerfall je Schritt (Rauch löst sich auf) */
  decay: number;
  /** Anteil, der je Schritt in jede der vier Nachbarzellen diffundiert */
  diff: number;
  thin: [number, number, number];
  dense: [number, number, number];
  /** Deckkraft je Mengeneinheit (Darstellung) und Lichtabsorption je Pixel (Schatten) */
  k: number;
  opa: number;
}

export const GAS_SPECIES: GasSpecies[] = [
  { key: 'SMKE', rel: 1.0, decay: 0.0012, diff: 0.05, thin: [158, 158, 166], dense: [30, 30, 36], k: 0.85, opa: 0.09 },
  { key: 'CO2', rel: 1.52, decay: 0, diff: 0.035, thin: [200, 212, 224], dense: [170, 190, 210], k: 0.14, opa: 0.012 },
];
const NS = GAS_SPECIES.length;
const rnd = Math.random;

export class GasField {
  readonly w: number; readonly h: number; readonly gw: number; readonly gh: number; readonly tw: number; readonly th: number;
  conc: Float32Array[]; private nxt: Float32Array[];
  temp: Float32Array; private tacc: Float32Array;
  private ux: Float32Array; private uy: Float32Array;
  private occ: Uint8Array;
  tile: Uint8Array; private tileNext: Uint8Array;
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
  }

  clear() {
    for (let s = 0; s < NS; s++) { this.conc[s].fill(0); this.nxt[s].fill(0); }
    this.temp.fill(22); this.tile.fill(0); this.tileNext.fill(0); this.active = false;
  }

  private mark(cx: number, cy: number, tile = this.tile) {
    const tx = cx >> 3, ty = cy >> 3;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = tx + dx, y = ty + dy;
      if (x >= 0 && y >= 0 && x < this.tw && y < this.th) tile[y * this.tw + x] = 1;
    }
  }

  total(c: number) { let t = 0; for (let s = 0; s < NS; s++) t += this.conc[s][c]; return t; }

  /** Gasmenge `amount` der Art s an Pixel (x, y) einleiten (Temperatur wird massengewichtet gemischt) */
  add(x: number, y: number, s: number, amount: number, temp: number) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const cx = x >> 1, cy = y >> 1, c = cy * this.gw + cx, tot = this.total(c);
    this.temp[c] = tot > 0 ? (this.temp[c] * tot + temp * amount) / (tot + amount) : temp;
    this.conc[s][c] += amount;
    this.mark(cx, cy); this.active = true;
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

  /** Lichtabsorption je Pixel an (x, y) – Rauch wirft Schatten */
  opacityAt(x: number, y: number) {
    if (!this.active || !this.tile[(y >> 4) * this.tw + (x >> 4)]) return 0;
    const c = (y >> 1) * this.gw + (x >> 1);
    let o = 0;
    for (let s = 0; s < NS; s++) o += this.conc[s][c] * GAS_SPECIES[s].opa;
    return o;
  }

  /** Farbe und Deckkraft der Gaswolke an Pixel (x, y): out = [r, g, b, alpha] (bilinear, alle Gasarten gemischt) */
  shadeAt(x: number, y: number, out: number[]) {
    out[3] = 0;
    if (!this.active || !this.tile[(y >> 4) * this.tw + (x >> 4)]) return;
    const { gw, gh } = this;
    const fx = Math.min(gw - 1.001, Math.max(0, (x + 0.5) / GAS_CELL - 0.5)), fy = Math.min(gh - 1.001, Math.max(0, (y + 0.5) / GAS_CELL - 0.5));
    const ix = fx | 0, iy = fy | 0, tx = fx - ix, ty = fy - iy;
    const a = iy * gw + ix, b = ix + 1 < gw ? a + 1 : a, d = iy + 1 < gh ? a + gw : a, e = d + (b - a);
    let keep = 1, rr = 0, gg = 0, bb = 0, ws = 0;
    for (let s = 0; s < NS; s++) {
      const arr = this.conc[s], v = (arr[a] * (1 - tx) + arr[b] * tx) * (1 - ty) + (arr[d] * (1 - tx) + arr[e] * tx) * ty;
      if (v < 0.004) continue;
      const sp = GAS_SPECIES[s], kv = sp.k * v, al = Math.min(0.88, kv / (1 + kv)), dn = Math.min(1, v / 2.5);
      rr += (sp.thin[0] + (sp.dense[0] - sp.thin[0]) * dn) * al; gg += (sp.thin[1] + (sp.dense[1] - sp.thin[1]) * dn) * al; bb += (sp.thin[2] + (sp.dense[2] - sp.thin[2]) * dn) * al;
      ws += al; keep *= 1 - al;
    }
    if (ws > 0) { out[0] = rr / ws; out[1] = gg / ws; out[2] = bb / ws; out[3] = 1 - keep; }
  }

  /** Nach dem Laden / Größenänderung: Kacheln mit Gas markieren */
  rebuild() {
    this.tile.fill(0); this.active = false;
    for (let cy = 0; cy < this.gh; cy++) for (let cx = 0; cx < this.gw; cx++) {
      const c = cy * this.gw + cx;
      for (let s = 0; s < NS; s++) { const v = this.conc[s][c]; if (!(v >= 0)) this.conc[s][c] = 0; }
      if (this.total(c) > 0) { this.mark(cx, cy); this.active = true; }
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
    const { gw, gh, tw, th, conc, nxt, temp, tacc, ux, uy, occ, tile, tileNext, blocks } = this;
    const { type, w, h } = sim;
    const tt = sim.frame * 0.02;

    // Durchgang A: Zellen der aktiven Kacheln vorbereiten (Puffer leeren, Belegung, Geschwindigkeit)
    for (let ky = 0; ky < th; ky++) for (let kx = 0; kx < tw; kx++) {
      if (!tile[ky * tw + kx]) continue;
      const cy1 = Math.min(gh, (ky + 1) * TILE), cx1 = Math.min(gw, (kx + 1) * TILE);
      for (let cy = ky * TILE; cy < cy1; cy++) for (let cx = kx * TILE; cx < cx1; cx++) {
        const c = cy * gw + cx;
        for (let s = 0; s < NS; s++) nxt[s][c] = 0;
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
        let tot = 0, wsum = 0;
        for (let s = 0; s < NS; s++) { const v = conc[s][c]; tot += v; wsum += v * GAS_SPECIES[s].rel; }
        if (occ[c] || tot < 0.0005) { ux[c] = 0; uy[c] = 0; continue; }
        const ax = sim.sample(sim.vx, px + 1, py + 1), ay = sim.sample(sim.vy, px + 1, py + 1);
        // Auftrieb: Mischungsdichte relativ zur Luft; heißes Gas ist leicht, schwere Gase (CO₂) sinken
        const f = Math.min(1, tot / 2), dens = (wsum / tot) * (293.15 / (temp[c] + 273.15)), buoy = f * (1 - dens);
        let vx = (ax * 3) / GAS_CELL + Math.sin(cy * 0.21 + tt * 1.55 + 2 * Math.sin(cx * 0.17 - tt * 1.15)) * 0.05 + (rnd() - 0.5) * 0.24;
        let vy = (ay * 3 - BUOY * buoy) / GAS_CELL + Math.sin(cx * 0.19 - tt * 1.35 + 2 * Math.sin(cy * 0.15 + tt * 0.95)) * 0.05 + (rnd() - 0.5) * 0.24;
        if (vx > MAX_U) vx = MAX_U; else if (vx < -MAX_U) vx = -MAX_U;
        if (vy > MAX_U) vy = MAX_U; else if (vy < -MAX_U) vy = -MAX_U;
        ux[c] = vx; uy[c] = vy;
      }
    }

    // Durchgang B: Mengen verteilen (konservativ: gesperrte Ziele geben die Menge an die Quellzelle zurück)
    for (let ky = 0; ky < th; ky++) for (let kx = 0; kx < tw; kx++) {
      if (!tile[ky * tw + kx]) continue;
      const cy1 = Math.min(gh, (ky + 1) * TILE), cx1 = Math.min(gw, (kx + 1) * TILE);
      for (let cy = ky * TILE; cy < cy1; cy++) for (let cx = kx * TILE; cx < cx1; cx++) {
        const c = cy * gw + cx;
        let tot = 0;
        for (let s = 0; s < NS; s++) tot += conc[s][c];
        if (tot <= 0) continue;
        const T = temp[c];
        if (occ[c]) {
          // Zelle wurde zugebaut: Gas weicht in freie Nachbarzellen aus
          let free = 0;
          for (let q = 0; q < 4; q++) { const nx = cx + (q === 0 ? -1 : q === 1 ? 1 : 0), ny = cy + (q === 2 ? -1 : q === 3 ? 1 : 0); if (nx >= 0 && ny >= 0 && nx < gw && ny < gh && !occ[ny * gw + nx]) free++; }
          if (!free) continue;
          for (let q = 0; q < 4; q++) {
            const nx = cx + (q === 0 ? -1 : q === 1 ? 1 : 0), ny = cy + (q === 2 ? -1 : q === 3 ? 1 : 0);
            if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
            const d = ny * gw + nx; if (occ[d]) continue;
            for (let s = 0; s < NS; s++) { const part = conc[s][c] / free; nxt[s][d] += part; tacc[d] += part * T; }
          }
          continue;
        }
        const fx = cx + ux[c], fy = cy + uy[c], ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
        for (let s = 0; s < NS; s++) {
          const m = conc[s][c];
          if (m <= 0) continue;
          const sp = GAS_SPECIES[s], n4 = nxt[s], move = m * (1 - 4 * sp.diff);
          // Strömung: bilineare Verteilung auf die vier Zielzellen
          for (let q = 0; q < 4; q++) {
            const dx = ix + (q & 1), dy = iy + (q >> 1), wgt = ((q & 1) ? tx : 1 - tx) * ((q >> 1) ? ty : 1 - ty), part = move * wgt;
            if (part <= 0) continue;
            if (dx < 0 || dy < 0 || dx >= gw || dy >= gh) continue; // offener Weltrand: Gas verlässt die Welt
            const d = dy * gw + dx;
            if (occ[d]) { n4[c] += part; tacc[c] += part * T; } else { n4[d] += part; tacc[d] += part * T; }
          }
          // Diffusion in die vier Nachbarn
          const dm = m * sp.diff;
          for (let q = 0; q < 4; q++) {
            const nx = cx + (q === 0 ? -1 : q === 1 ? 1 : 0), ny = cy + (q === 2 ? -1 : q === 3 ? 1 : 0);
            if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
            const d = ny * gw + nx;
            if (occ[d]) { n4[c] += dm; tacc[c] += dm * T; } else { n4[d] += dm; tacc[d] += dm * T; }
          }
        }
      }
    }

    // Durchgang C: Zerfall, Abkühlung zur Lufttemperatur, Kacheln neu bestimmen
    tileNext.fill(0);
    let any = false;
    for (let ky = 0; ky < th; ky++) for (let kx = 0; kx < tw; kx++) {
      if (!tile[ky * tw + kx]) continue;
      const cy1 = Math.min(gh, (ky + 1) * TILE), cx1 = Math.min(gw, (kx + 1) * TILE);
      let has = false;
      for (let cy = ky * TILE; cy < cy1; cy++) for (let cx = kx * TILE; cx < cx1; cx++) {
        const c = cy * gw + cx;
        let tot = 0;
        for (let s = 0; s < NS; s++) tot += nxt[s][c];
        const air = sim.hv[sim.cell(cx * 2, cy * 2)];
        if (tot <= 0) { temp[c] = air; continue; }
        const T = tacc[c] / tot;
        let alive = 0;
        for (let s = 0; s < NS; s++) {
          let v = nxt[s][c] * (1 - GAS_SPECIES[s].decay);
          if (v < 0.003) v = 0; // dünne Reste lösen sich auf
          nxt[s][c] = v; alive += v;
        }
        temp[c] = alive > 0 ? T + (air - T) * 0.04 : air;
        if (alive > 0) has = true;
      }
      if (has) { any = true; this.mark(kx * TILE, ky * TILE, tileNext); }
    }
    for (let s = 0; s < NS; s++) { const a = conc[s]; conc[s] = nxt[s]; nxt[s] = a; }
    this.tile = tileNext; this.tileNext = tile;
    this.active = any;
  }
}
