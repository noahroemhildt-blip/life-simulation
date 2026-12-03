/** Darstellung: Farben, Glut, Gaswolken, Schnellpfade über Farbtabellen. Methoden der Simulation (Sim), in engine.ts dem Prototyp zugewiesen. */
import type { Sim } from './engine';
import { fireCfg, ALWAYSMOD, CLNE, CONDT, DSTG, FASTCOL, FRZN, GLOW, GLOW_DECAY, GLOW_GAIN, KERNEL, LAMP, LAVAT, LCOVER, LD, LIFECOL, LOGIC, LSNS, LTAB, MAX_P, MELT, PIPE, POWERED, PSNS, PWDR, SENST, SPRK, STATE, STRIPE, SWCH, S_ENERGY, S_GAS, S_LIQUID, S_NONE, S_POWDER, S_SOLID, TSNS, VAPR, VTAB, View, blackbody, heatColor, lavafill, lfill, presColor, variant, vfill } from './engine';
import { ELEMENTS as E, ID } from './elements';

/** Feuerfarbe nach Alter wie im Powder Toy: frische Flamme gelb-weiß → orange → kräftiges Rot (nie dunkel) */
const FIRE_STOPS: [number, number, number, number][] = [[0, 200, 40, 0], [0.2, 235, 70, 0], [0.45, 255, 110, 10], [0.7, 255, 170, 40], [1, 255, 235, 170]];
const FIRE_LUT = (() => { const o = new Uint8Array(256 * 3); for (let k = 0; k < 256; k++) { const f = k / 255; let a = FIRE_STOPS[0], b = FIRE_STOPS[FIRE_STOPS.length - 1]; for (let n = 1; n < FIRE_STOPS.length; n++) if (f <= FIRE_STOPS[n][0]) { a = FIRE_STOPS[n - 1]; b = FIRE_STOPS[n]; break; } const u = (f - a[0]) / (b[0] - a[0] || 1); for (let c = 0; c < 3; c++) o[k * 3 + c] = a[c + 1] + (b[c + 1] - a[c + 1]) * u; } return o; })();
const FIRE_MAX_LIFE = (E[ID.FIRE].life ?? 70) * 1.4;
/** Feuerfarbe nach Hitze: ~400 °C kräftiges Rot … ~1600 °C gelb-weiß */
export function fireCol(temp: number) { const k = Math.max(0, Math.min(255, (((temp - 400) / 1200) * 255) | 0)) * 3; return [FIRE_LUT[k], FIRE_LUT[k + 1], FIRE_LUT[k + 2]] as const; }

/** Powder Toy (Renderer.cpp): Flammenfarbe nach Lebensdauer, 200 Stufen, Verlauf schwarz → 0x60300F (50 %) → 0xDFBF6F (90 %) → 0xAF9F0F */
const FLAME = (() => {
  const st: [number, number][] = [[0x000000, 0], [0x60300f, 0.5], [0xdfbf6f, 0.9], [0xaf9f0f, 1]], o = new Uint8Array(200 * 3);
  for (let k = 0; k < 200; k++) {
    const f = k / 199; let n = 1; while (n < st.length - 1 && f > st[n][1]) n++;
    const [a, fa] = st[n - 1], [b, fb] = st[n], u = (f - fa) / (fb - fa);
    for (let ch = 0; ch < 3; ch++) { const sh = 16 - ch * 8, ca = (a >> sh) & 255, cb = (b >> sh) & 255; o[k * 3 + ch] = Math.round(ca + (cb - ca) * u); }
  }
  return o;
})();
/** Powder Toy prepare_alpha: Deckkraft des weichen Lichtflecks (12 × 12 px) um eine 4 × 4-Feuerzelle, Summe von exp(−0,1·d²) über die Zellpixel */
const FCELL = 4;
const FIRE_T = (() => {
  const t = new Float32Array(144);
  for (let x = 0; x < FCELL; x++) for (let y = 0; y < FCELL; y++) for (let i = -FCELL; i < FCELL; i++) for (let j = -FCELL; j < FCELL; j++) t[(y + FCELL + j) * 12 + x + FCELL + i] += Math.exp(-0.1 * (i * i + j * j));
  return t;
})();
/** fireIntensity wie prepare_alpha(CELL, intensity); TPT 1,0 – bei uns kleiner, weil das Bild stark vergrößert und mit Bloom gezeigt wird */
const FIRE_ALPHA = new Uint16Array(144); let fireAlphaFor = -1;
const fireAlpha = (k: number) => { if (k !== fireAlphaFor) { fireAlphaFor = k; for (let q = 0; q < 144; q++) FIRE_ALPHA[q] = (255 * k * FIRE_T[q] / (FCELL * FCELL)) | 0; } return FIRE_ALPHA; };

export const renderMethods = {
  /**
   * Feuer wie im Powder Toy: Flammenpixel werden nicht selbst gezeichnet (PMODE_NONE), sondern tragen ihre Farbe nach Lebensdauer
   * in einen groben Feuerpuffer ein (FIRE_ADD: +31/256 der Farbe je Pixel). Jede Zelle legt einen weichen Lichtfleck additiv aufs Bild
   * (render_fire), danach wird der Puffer mit den Nachbarn verwischt und um 4 abgeschwächt – so entsteht das Nachglühen und die
   * weichen, flackernden Flammenzungen.
   */
  updateFireLight(this: Sim, out32: Uint32Array) {
    const { w, h, type, life } = this, fw = Math.ceil(w / FCELL), fh = Math.ceil(h / FCELL);
    if (this.fireBuf.length !== fw * fh * 3) { this.fireBuf = new Uint8Array(fw * fh * 3); this.fireOn = false; }
    const F = this.fireBuf, FIRE = ID.FIRE;
    let any = this.fireOn;
    for (let y = 0, i = 0; y < h; y++) {
      const row = ((y / FCELL) | 0) * fw;
      for (let x = 0; x < w; x++, i++) {
        if (type[i] !== FIRE) continue;
        const l = life[i] < 0 ? 0 : life[i] > 199 ? 199 : life[i] | 0, c = (row + ((x / FCELL) | 0)) * 3, k = l * 3;
        const r = F[c] + ((31 * FLAME[k]) >> 8), g = F[c + 1] + ((31 * FLAME[k + 1]) >> 8), b = F[c + 2] + ((31 * FLAME[k + 2]) >> 8);
        // Abweichung: TPT kappt jeden Kanal einzeln → dichte Flammen werden weiß; wir kappen farberhaltend (bleibt gelb-orange)
        if (r > 255 || g > 255 || b > 255) { const m = 255 / Math.max(r, g, b); F[c] = r * m; F[c + 1] = g * m; F[c + 2] = b * m; } else { F[c] = r; F[c + 1] = g; F[c + 2] = b; }
        any = true;
      }
    }
    if (!any) return;
    any = false;
    const FIRE_ALPHA = fireAlpha(fireCfg.light);
    for (let j = 0; j < fh; j++) for (let i = 0; i < fw; i++) {
      const c = (j * fw + i) * 3;
      let r = F[c], g = F[c + 1], b = F[c + 2];
      if (r < 3 && g < 3 && b < 3) continue; // fast dunkle Zellen tragen höchstens 1 Helligkeitsstufe bei
      r *= 257; g *= 257; b *= 257; // (a·r)/255 ≈ (a·r·257) >> 16
      const x0 = i * FCELL - FCELL < 0 ? -i * FCELL : -FCELL, x1 = i * FCELL + 2 * FCELL > w ? w - i * FCELL : 2 * FCELL;
      for (let y = -FCELL; y < 2 * FCELL; y++) {
        const py = j * FCELL + y; if (py < 0 || py >= h) continue;
        const ar = (y + FCELL) * 12 + FCELL, rowO = py * w + i * FCELL;
        for (let x = x0; x < x1; x++) {
          const a = FIRE_ALPHA[ar + x], o = rowO + x, p = out32[o];
          const pr = (p & 255) + ((a * r) >> 16), pg = ((p >> 8) & 255) + ((a * g) >> 16), pb = ((p >> 16) & 255) + ((a * b) >> 16);
          if (pr > 255 || pg > 255 || pb > 255) { const m = 255 / Math.max(pr, pg, pb); out32[o] = 0xff000000 | ((pb * m) << 16) | ((pg * m) << 8) | (pr * m); }
          else out32[o] = 0xff000000 | (pb << 16) | (pg << 8) | pr;
        }
      }
    }
    // Verwischen und Abklingen, im Puffer selbst wie im Original (bereits bearbeitete Nachbarn fließen mit ein)
    for (let j = 0; j < fh; j++) for (let i = 0; i < fw; i++) {
      const c = (j * fw + i) * 3;
      let r = F[c] * 8, g = F[c + 1] * 8, b = F[c + 2] * 8, s = r | g | b;
      for (let y = -1; y < 2; y++) for (let x = -1; x < 2; x++) {
        if ((!x && !y) || i + x < 0 || j + y < 0 || i + x >= fw || j + y >= fh) continue;
        const n = ((j + y) * fw + i + x) * 3; r += F[n]; g += F[n + 1]; b += F[n + 2]; s |= F[n] | F[n + 1] | F[n + 2];
      }
      if (!s) continue;
      r = (r / 16) | 0; g = (g / 16) | 0; b = (b / 16) | 0;
      F[c] = r > 4 ? r - 4 : 0; F[c + 1] = g > 4 ? g - 4 : 0; F[c + 2] = b > 4 ? b - 4 : 0;
      if (F[c] | F[c + 1] | F[c + 2]) any = true;
    }
    this.fireOn = any;
  },


  color(this: Sim, i: number, t: number): [number, number, number] {
    if (t === FRZN || t === MELT || t === VAPR || t === PWDR || t === DSTG) {
      const c = variant(this.ctype[i], this.shade[i]);
      if (t === PWDR) return [c[0] * 0.85 + 15, c[1] * 0.85 + 15, c[2] * 0.85 + 15];
      if (t === FRZN) return [c[0] * 0.6 + 100, c[1] * 0.6 + 100, c[2] * 0.6 + 110];
      return [c[0], c[1], c[2]];
    }
    return variant(t, this.shade[i]);
  },

  /**
   * Glühen und Gasschwaden in einem Durchlauf (ersetzt updateGlow + updateGas, gleiche Ergebnisse): nur ein Lauf über alle Pixel
   * mit einer Tabelle der beteiligten Stoffe, und die Weichzeichner laufen nur, wenn es etwas zu glätten gibt
   * (ohne Flammen und Gase blieb früher jedes Bild bei zwei vollen Läufen plus vier Weichzeichnern über Nullen).
   */
  updateHaze(this: Sim) {
    const { gw, gh, glow, glowTmp, gasTmp, type, w, h, life } = this;
    let hzt = this.hazeT;
    if (!hzt) { hzt = this.hazeT = new Uint8Array(E.length); for (let t = 1; t < E.length; t++) hzt[t] = STATE[t] === S_GAS ? 1 : t === ID.NEON ? 2 : t === ID.LAVA || t === MELT ? 3 : 0; }
    const blur3 = (src: Float32Array, dst: Float32Array, k: number) => { // 3 Kanäle, Rand geklemmt (wie bisher)
      let sum = 0;
      for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
        let r = 0, g = 0, b = 0, q = 0;
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++, q++) {
          const xx = Math.min(gw - 1, Math.max(0, gx + i)), yy = Math.min(gh - 1, Math.max(0, gy + j));
          const o = (yy * gw + xx) * 3, f = KERNEL[q];
          r += src[o] * f; g += src[o + 1] * f; b += src[o + 2] * f;
        }
        const o = (gy * gw + gx) * 3;
        dst[o] = r * k; dst[o + 1] = g * k; dst[o + 2] = b * k; sum += r + g + b;
      }
      return sum;
    };
    if (this.glowLive) blur3(glow, glowTmp, GLOW_DECAY); else if (this.glowDirty) { glowTmp.fill(0); this.glowDirty = false; }
    gasTmp.fill(0);
    let glowAny = this.en > 0, gasAny = false;
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
      const t = type[i];
      if (!t) continue;
      const kind = hzt[t];
      if (!kind) continue;
      const gc = ((y / GLOW) | 0) * gw + ((x / GLOW) | 0);
      if (kind === 2) { const o = gc * 3, f = (life[i] > 0 ? 1 : 0.18) * GLOW_GAIN; glowTmp[o] += 60 * f; glowTmp[o + 1] += 12 * f; glowTmp[o + 2] += 8 * f; glowAny = true; continue; }
      if (kind === 3) { if (this.temp[i] > 900) { const o = gc * 3, bb = blackbody(this.temp[i]), f = Math.min(1, (this.temp[i] - 900) / 1200) * 0.05 * GLOW_GAIN; glowTmp[o] += bb[0] * f; glowTmp[o + 1] += bb[1] * f; glowTmp[o + 2] += bb[2] * f; glowAny = true; } continue; }
      // Gas: Schwaden; Flammen zusätzlich Glühen
      if (t === ID.FIRE && fireCfg.tpt) continue; // Powder-Toy-Feuer leuchtet über updateFireLight, nicht über Glühen und Schwaden
      const o4 = gc * 4; gasAny = true;
      if (t === ID.FIRE) {
        const fc = fireCol(this.temp[i]), o = gc * 3, f = Math.min(1, (this.temp[i] - 300) / 1200 + 0.15) * 0.3 * GLOW_GAIN;
        glowTmp[o] += fc[0] * f; glowTmp[o + 1] += fc[1] * f; glowTmp[o + 2] += fc[2] * f; glowAny = true;
        gasTmp[o4] += fc[0] * 2; gasTmp[o4 + 1] += fc[1] * 2; gasTmp[o4 + 2] += fc[2] * 2; gasTmp[o4 + 3] += 2; continue;
      }
      const c = this.color(i, t);
      gasTmp[o4] += c[0]; gasTmp[o4 + 1] += c[1]; gasTmp[o4 + 2] += c[2]; gasTmp[o4 + 3] += 1;
    }
    for (let k = 0; k < this.en; k++) {
      const c = E[this.et[k]].color, o = ((((this.ey[k] / GLOW) | 0) * gw) + ((this.ex[k] / GLOW) | 0)) * 3;
      if (o >= 0 && o < glowTmp.length) { const gf = 0.15 * GLOW_GAIN; glowTmp[o] += c[0] * gf; glowTmp[o + 1] += c[1] * gf; glowTmp[o + 2] += c[2] * gf; }
    }
    if (this.glowLive || glowAny) { this.glowLive = blur3(glowTmp, glow, 1) > 0.05; this.glowDirty = true; }
    else if (this.glowDirty) { glow.fill(0); glowTmp.fill(0); this.glowDirty = false; }
    if (gasAny) {
      const gas = this.gas;
      for (let pass = 0; pass < 2; pass++) {
        const src = pass ? gas : gasTmp, dst = pass ? gasTmp : gas;
        for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
          let r = 0, g = 0, b = 0, a = 0, q = 0;
          for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++, q++) {
            const xx = gx + i, yy = gy + j;
            if (xx < 0 || yy < 0 || xx >= gw || yy >= gh) continue;
            const o = (yy * gw + xx) * 4, f = KERNEL[q];
            r += src[o] * f; g += src[o + 1] * f; b += src[o + 2] * f; a += src[o + 3] * f;
          }
          const o = (gy * gw + gx) * 4;
          dst[o] = r; dst[o + 1] = g; dst[o + 2] = b; dst[o + 3] = a;
        }
      }
      this.gas = gasTmp; this.gasTmp = gas; this.gasLive = true;
    } else if (this.gasLive) { this.gas.fill(0); this.gasLive = false; }
  },

  /** Je Puffer-Zelle vermerken, ob in ihrer 3×3-Umgebung überhaupt Glow bzw. Gasschleier liegt – nur dort wird pro Pixel abgetastet */
  updateRenderFlags(this: Sim) {
    const { gw, gh, glow, gas } = this, nc = gw * gh;
    if (this.glowD.length !== nc) { this.glowD = new Uint8Array(nc); this.gasD = new Uint8Array(nc); this.glowF = new Uint8Array(nc); this.gasF = new Uint8Array(nc); }
    const gl = this.glowF, ga = this.gasF; // feste Hilfspuffer statt zwei neuer Arrays je Aufruf (weniger Speicherbereinigung)
    for (let c = 0; c < nc; c++) { gl[c] = glow[c * 3] + glow[c * 3 + 1] + glow[c * 3 + 2] > 0.3 ? 1 : 0; ga[c] = gas[c * 4 + 3] > 0.004 ? 1 : 0; }
    const { glowD, gasD } = this;
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
      let a = 0, b = 0;
      for (let j = Math.max(0, y - 1); j <= Math.min(gh - 1, y + 1); j++) for (let i = Math.max(0, x - 1); i <= Math.min(gw - 1, x + 1); i++) { a |= gl[j * gw + i]; b |= ga[j * gw + i]; }
      glowD[y * gw + x] = a; gasD[y * gw + x] = b;
    }
  },

  gasAt(this: Sim, x: number, y: number, out: number[]) {
    const { gw, gh, gas } = this;
    const fx = Math.min(gw - 1.001, Math.max(0, (x + 0.5) / GLOW - 0.5)), fy = Math.min(gh - 1.001, Math.max(0, (y + 0.5) / GLOW - 0.5));
    const ix = fx | 0, iy = fy | 0, tx = fx - ix, ty = fy - iy;
    const a = (iy * gw + ix) * 4, b = ix + 1 < gw ? a + 4 : a, d = iy + 1 < gh ? a + gw * 4 : a, e = d + (b - a);
    for (let c = 0; c < 4; c++) out[c] = (gas[a + c] * (1 - tx) + gas[b + c] * tx) * (1 - ty) + (gas[d + c] * (1 - tx) + gas[e + c] * tx) * ty;
  },

  /** Glow bilinear abtasten */
  glowAt(this: Sim, x: number, y: number, out: number[]) {
    const { gw, gh, glow } = this;
    const fx = Math.min(gw - 1.001, Math.max(0, (x + 0.5) / GLOW - 0.5)), fy = Math.min(gh - 1.001, Math.max(0, (y + 0.5) / GLOW - 0.5));
    const ix = fx | 0, iy = fy | 0, tx = fx - ix, ty = fy - iy;
    const a = (iy * gw + ix) * 3, b = ix + 1 < gw ? a + 3 : a, d = iy + 1 < gh ? a + gw * 3 : a, e = d + (b - a);
    for (let c = 0; c < 3; c++) out[c] = (glow[a + c] * (1 - tx) + glow[b + c] * tx) * (1 - ty) + (glow[d + c] * (1 - tx) + glow[e + c] * tx) * ty;
  },

  /** Schneller Pfad mit Zusätzen: Grundfarbe `base` (gepackt) plus Strom/Logik-Tönung, Risse, Nässe, Glut – gleiche Formeln wie der allgemeine Pfad, ohne Arrays und Gleitkomma-Umwege je Pixel */
  modPx(this: Sim, i: number, t: number, x: number, y: number, base: number): number {
    let r = base & 255, g = (base >> 8) & 255, b = (base >> 16) & 255;
    const lf = this.life[i] > 0;
    if (t === SPRK) { r = r * 0.3 + 178.5; g = g * 0.3 + 157.5; b = b * 0.3 + 98; }
    else if (t === ID.NEON && lf) { r = 255; g = 80; b = 60; }
    else if (this.pwr[i] && CONDT[t]) { r = r * 0.3 + 178.5; g = g * 0.3 + 157.5; b = b * 0.3 + 98; }
    else if (t === ID.SWCH) { if (this.ctype[i] === 1) { r = 150; g = 230; b = 90; } }
    else if (t === ID.CLNE) { const c = this.ctype[i]; if (c) { const cc = E[c].color; r = r * 0.75 + cc[0] * 0.25; g = g * 0.75 + cc[1] * 0.25; b = b * 0.75 + cc[2] * 0.25; } }
    else if (SENST[t] && lf) { r += 50; g += 50; b += 30; }
    else if (LOGIC[t] && lf) { r = r * 0.35 + 165.75; g = g * 0.35 + 165.75; b = b * 0.35 + 143; }
    else if (t === ID.LAMP && lf) { r = 255; g = 240; b = 200; }
    else if (POWERED[t] && lf) { r += 45; g += 45; b += 45; }
    const st = STATE[t], d = this.dmg[i];
    if (d && st === S_SOLID) { let k = 1 - 0.0022 * Math.max(0, d - 40); if (d >= 128 && ((x * 5 + y * 3) & 7) < 2) k *= 0.45; r *= k; g *= k; b *= k; }
    if (this.wet[i] && st === S_POWDER) { const k = 1 - 0.42 * (this.wet[i] / 255); r *= k; g *= k; b *= k; }
    const tt = this.temp[i];
    if (tt > 450) {
      const f = Math.min(1, (tt - 450) / 1100);
      r += (255 - r) * f; g += (110 + f * 80 - g) * f; b += (30 - b) * f;
      if (tt > 1550) { const g2 = Math.min(1, (tt - 1550) / 600); g += (250 - g) * g2; b += (235 - b) * g2; }
    }
    const q = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : (v + 0.5) | 0);
    return (0xff000000 | (q(b) << 16) | (q(g) << 8) | q(r)) >>> 0;
  },

  render(this: Sim, data: Uint8ClampedArray, view: View) {
    const { type, temp, shade, life, w } = this;
    const n = type.length;
    const hz = this.gpuHaze && view === 'normal';
    if (view === 'normal' && (this.renderN++ & 1) === 0) { this.updateHaze(); if (hz) this.hazeVer++; else this.updateRenderFlags(); }
    else if (hz && this.hazeVer === 0) this.hazeVer = 1;
    const gc = [0, 0, 0], gs = [0, 0, 0, 0], fs = [0, 0, 0, 0];
    const PL = Math.log1p(MAX_P);
    if (!this.out32 || this.out32Buf !== data.buffer || this.out32.length !== n) { this.out32 = new Uint32Array(data.buffer, data.byteOffset, n); this.out32Buf = data.buffer; }
    if (this.ldep.length !== n) this.ldep = new Uint8Array(n);
    const ldep = this.ldep;
    const out32 = this.out32, ew = this.ew, wet = this.wet, glowD = this.glowD, gasD = this.gasD, gwid = this.gw, normal = view === 'normal', gfOn = this.gf.active;
    const q8 = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : (v + 0.5) | 0);
    const tptFire = normal && fireCfg.tpt, FIRE = ID.FIRE;
    for (let y = 0, i = 0; y < this.h; y++) for (let x = 0; x < w; x++, i++) {
      const t = tptFire && type[i] === FIRE ? 0 : type[i]; // Powder-Toy-Feuer: die Flamme selbst ist unsichtbar, sichtbar ist nur ihr Licht
      // Flüssigkeitstiefe = Zahl zusammenhängender Flüssigkeitspixel darüber (eine Rechnung je Pixel, Zeile für Zeile von oben)
      let ld = 0;
      if (STATE[t] === S_LIQUID) {
        // über der Flüssigkeit: Flüssigkeit → Tiefe zählt weiter · Block/Pulver (abgedeckt) → sofort dunkel wie in der Tiefe · Luft/Gas → freie Oberfläche (hell)
        const ua = i >= w ? STATE[type[i - w]] : S_NONE;
        ld = ua === S_LIQUID ? ldep[i - w] + 1 : ua === S_SOLID || ua === S_POWDER ? LCOVER : 0;
        ldep[i] = ld > 255 ? 255 : ld;
      }
      if (normal && !ew[i]) {
        // Schnellpfade: leere Pixel und schlichte Feststoffe/Pulver/Flüssigkeiten ohne Rechnen in Gleitkomma-Arrays
        const gci = ((y / GLOW) | 0) * gwid + ((x / GLOW) | 0);
        if (!t) {
          let r = 13, g = 14, b = 18;
          if (hz) { if (gfOn) { this.gf.shadeAt(x, y, fs, this.frame); if (fs[3] > 0.004) { r += (fs[0] - r) * fs[3]; g += (fs[1] - g) * fs[3]; b += (fs[2] - b) * fs[3]; } } out32[i] = 0xff000000 | (q8(b) << 16) | (q8(g) << 8) | q8(r); continue; } // Schleier und Glühen mischt die Grafikkarte
          if (gasD[gci]) { this.gasAt(x, y, gs); if (gs[3] > 0.01) { const a = Math.min(0.95, (gs[3] / (GLOW * GLOW)) * 1.4); r += (gs[0] / gs[3] - r) * a; g += (gs[1] / gs[3] - g) * a; b += (gs[2] / gs[3] - b) * a; } }
          if (gfOn) { this.gf.shadeAt(x, y, fs, this.frame); if (fs[3] > 0.004) { r += (fs[0] - r) * fs[3]; g += (fs[1] - g) * fs[3]; b += (fs[2] - b) * fs[3]; } }
          if (glowD[gci]) { this.glowAt(x, y, gc); r += gc[0]; g += gc[1]; b += gc[2]; }
          out32[i] = 0xff000000 | (q8(b) << 16) | (q8(g) << 8) | q8(r);
          continue;
        }
        const tt = temp[i];
        let p = 0;
        if (FASTCOL[t]) {
          // Feststoff/Pulver/Flüssigkeit: Grundfarbe aus der Tabelle; Zusätze (Glut, Risse, Strom, Logik, nass) wirken auf die gepackte Farbe
          const base = STATE[t] === S_LIQUID ? (LTAB[t * LD + (ld < LD ? ld : LD - 1)] || lfill(t, ld < LD ? ld : LD - 1)) : (VTAB[t * 256 + shade[i]] || vfill(t, shade[i]));
          p = tt <= 450 && !this.dmg[i] && !this.pwr[i] && !ALWAYSMOD[t] && !(LIFECOL[t] && life[i] > 0) && !(wet[i] && STATE[t] === S_POWDER) ? base : this.modPx(i, t, x, y, base);
        } else if (t === ID.LAVA || t === MELT) {
          // Lava/Schmelze: Farbe nur von Temperatur und Schattierung abhängig → Tabelle (2 °C × 32 Schattierungsstufen)
          const ti = tt < 0 ? 0 : tt > 4094 ? 2047 : (tt * 0.5) | 0, sb = shade[i] >> 3;
          p = LAVAT[ti * 32 + sb] || lavafill(ti, sb);
        } else if (t === ID.PIPE && tt <= 450 && !this.dmg[i]) p = this.pipePx(i);
        if (p) {
          if (hz || !glowD[gci]) { out32[i] = p; continue; }
          this.glowAt(x, y, gc);
          out32[i] = 0xff000000 | (q8(((p >> 16) & 255) + gc[2]) << 16) | (q8(((p >> 8) & 255) + gc[1]) << 8) | q8((p & 255) + gc[0]);
          continue;
        }
      }
      let r = 13, g = 14, b = 18;
      const softGas = view === 'normal' && t && STATE[t] === S_GAS;
      if (view === 'heat') {
        if (t) [r, g, b] = heatColor(temp[i]);
        else { const hc = heatColor(this.hv[this.cell(x, y)]); r = hc[0] * 0.35; g = hc[1] * 0.35; b = hc[2] * 0.35; }
      } else if (t && !softGas) {
        const st = STATE[t];
        const base = this.color(i, t);
        const v = (shade[i] - 128) / 128;
        let cr = base[0], cg = base[1], cb = base[2];
        if (t === ID.FIRE) {
          const bb = blackbody(temp[i]);
          const fc = fireCol(temp[i]); cr = fc[0]; cg = Math.min(255, fc[1] + v * 15); cb = fc[2]; void bb; // deutlich heller: Flammen leuchten gelb-orange
        } else if (t === SPRK) { cr = cr * 0.3 + 255 * 0.7; cg = cg * 0.3 + 225 * 0.7; cb = cb * 0.3 + 140 * 0.7; } // Funke = Leiter unter Strom: gleiches leichtes Warmleuchten wie das Netz, kein gelber Fremdkörper mehr
        else if (st === S_ENERGY) { cr = base[0]; cg = base[1]; cb = base[2]; }
        else if (t === ID.NEON && life[i] > 0) { cr = 255; cg = 80; cb = 60; }
        else if (this.pwr[i] && E[t].conductor) { cr = cr * 0.3 + 255 * 0.7; cg = cg * 0.3 + 225 * 0.7; cb = cb * 0.3 + 140 * 0.7; } // jeder stromführende Leiter verschiebt seine Farbe leicht ins Warme
        else if (t === SWCH && this.ctype[i] === 1) { cr = 150; cg = 230; cb = 90; }
        else if (t === PIPE) { // Rohr wie in TPT: graues Rohr, Kanalfarbe, Inhalt in Teilchenfarbe, Flussspur verblasst, offene Enden markiert
          const k = this.pprev[i];
          cr = 60 + (k === 1 ? 110 : 0); cg = 62 + (k === 2 ? 110 : 0); cb = 66 + (k === 3 ? 110 : 0);
          if (k) { cr *= k === 1 ? 1 : 0.55; cg *= k === 2 ? 1 : 0.55; cb *= k === 3 ? 1 : 0.55; }
          if (!k && this.pvis[i]) { const sc = STRIPE[this.pdist[i] % 3]; cr = sc[0]; cg = sc[1]; cb = sc[2]; } // wachsende bunte Streifen: Reihenfolge rot→grün→blau zeigt die Flussrichtung
          const tr = this.ptr[i] / 255;
          if (this.pc[i]) { const pt = this.pc[i], g2 = pt === FRZN || pt === MELT || pt === VAPR || pt === PWDR || pt === DSTG; const pcol = variant(g2 ? this.pcc[i] : pt, shade[i]); cr = pcol[0] * 0.92 + 12; cg = pcol[1] * 0.92 + 12; cb = pcol[2] * 0.92 + 12; }
          else if (tr > 0) { cr += tr * 55; cg += tr * 55; cb += tr * 60; }
        }
        else if (t === CLNE && this.ctype[i]) { const cc = E[this.ctype[i]].color; cr = cr * 0.75 + cc[0] * 0.25; cg = cg * 0.75 + cc[1] * 0.25; cb = cb * 0.75 + cc[2] * 0.25; }
        else if ((t === TSNS || t === PSNS || t === LSNS) && life[i] > 0) { cr += 50; cg += 50; cb += 30; }
        else if (LOGIC[t] && life[i] > 0) { cr = cr * 0.35 + 255 * 0.65; cg = cg * 0.35 + 255 * 0.65; cb = cb * 0.35 + 220 * 0.65; }
        else if (t === LAMP && life[i] > 0) { cr = 255; cg = 240; cb = 200; }
        else if (POWERED[t] && life[i] > 0) { cr += 45; cg += 45; cb += 45; }
        if (this.dmg[i] && st === S_SOLID) { const d = this.dmg[i]; let k = 1 - 0.0022 * Math.max(0, d - 40); if (d >= 128 && ((x * 5 + y * 3) & 7) < 2) k *= 0.45; cr *= k; cg *= k; cb *= k; } // Risse: Schaden dunkelt, ab 50 % Rissmuster
        if (this.wet[i] && st === S_POWDER) { const k = 1 - 0.42 * (this.wet[i] / 255); cr *= k; cg *= k; cb *= k; } // nasses Pulver ist dunkler
        const tt = temp[i];
        if (t === ID.LAVA || t === MELT) {
          // Lava: Farbe und Helligkeit folgen der Temperatur (Schwarzkörper), erkaltend dunkelrot mit Kruste
          const bb = blackbody(tt), k2 = Math.max(0, Math.min(1, (tt - 700) / 900));
          cr = bb[0] * (0.45 + 0.55 * k2) + v * 12; cg = bb[1] * (0.35 + 0.65 * k2) + v * 8; cb = bb[2] * k2;
        } else if (tt > 450 && st !== S_GAS) {
          // Glühfarbe (Schwarzkörper): dunkelrot → orange → gelb → weiß
          const f = Math.min(1, (tt - 450) / 1100);
          cr += (255 - cr) * f; cg += (110 + f * 80 - cg) * f; cb += (30 - cb) * f;
          if (tt > 1550) { const g2 = Math.min(1, (tt - 1550) / 600); cg += (250 - cg) * g2; cb += (235 - cb) * g2; }
        }
        if (st === S_GAS && view === 'normal') {
          // Flammen halbtransparent – das Leuchten kommt aus dem Glow-Puffer
          // Flamme: heißer Kern (gelb-weiß) deckt stark, kühle Ränder und Spitzen werden dunkelrot und durchsichtig
          const a = t === ID.FIRE ? Math.max(0.6, Math.min(1, 0.6 + (tt - 400) / 1200 * 0.5 + v * 0.1)) : 0.35;
          
          r += (cr - r) * a; g += (cg - g) * a; b += (cb - b) * a;
        } else { r = cr; g = cg; b = cb; }
      }
      if (view === 'normal') {
        if (!t || softGas) {
          // weiche Gasschwaden aus geglätteter Konzentration (bei hz auf der Grafikkarte)
          if (!hz) this.gasAt(x, y, gs); else gs[3] = 0;
          if (gs[3] > 0.01) {
            const a = Math.min(0.95, (gs[3] / (GLOW * GLOW)) * 1.4);
            r += (gs[0] / gs[3] - r) * a; g += (gs[1] / gs[3] - g) * a; b += (gs[2] / gs[3] - b) * a;
          }
          // Konzentrationsfeld: Rauch (verschiedene Dichten) und CO₂
          this.gf.shadeAt(x, y, fs, this.frame);
          if (fs[3] > 0.004) { r += (fs[0] - r) * fs[3]; g += (fs[1] - g) * fs[3]; b += (fs[2] - b) * fs[3]; }
        }
        if (!hz) { this.glowAt(x, y, gc); r += gc[0]; g += gc[1]; b += gc[2]; }
      } else if (view === 'pressure') {
        const p = this.sample(this.pres, x, y);
        const lp = Math.log1p(Math.abs(p));
        const pc = presColor(Math.sign(p) * lp / PL);
        const k = Math.min(1, lp / 1.2); // kleiner Druck → dunkel
        r = r * 0.35 * (1 - k) + pc[0] * k; g = g * 0.35 * (1 - k) + pc[1] * k; b = b * 0.35 * (1 - k) + pc[2] * k;
      }
      if (this.ew[i] && view !== 'heat') {
        const a = this.ewOpen[i] > 0 ? 0.18 : ((x + y) % 4 === 0 ? 0.95 : 0.8);
        r += (120 - r) * a; g += (130 - g) * a; b += (165 - b) * a;
      }
      out32[i] = 0xff000000 | (q8(b) << 16) | (q8(g) << 8) | q8(r);
    }
    if (tptFire) this.updateFireLight(out32);
    else if (this.fireOn) { this.fireBuf.fill(0); this.fireOn = false; }
    // Strahlungsteilchen über allem zeichnen (fliegen sichtbar durch Materie)
    if (view !== 'heat') for (let k = 0; k < this.en; k++) {
      const x = this.ex[k] | 0, y = this.ey[k] | 0;
      if (x < 0 || y < 0 || x >= w || y >= this.h) continue;
      const o = (y * w + x) * 4, c = E[this.et[k]].color;
      data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2];
    }
  },
};
