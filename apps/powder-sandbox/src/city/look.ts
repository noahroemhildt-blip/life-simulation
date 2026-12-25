/** City Destroy – Aussehen: Stadtfarben mit Materialstruktur (Mauerfugen, Dachziegel, Glasreflexe) und Abendhimmel mit ferner Skyline. */
import type { Sim } from '../sim/engine';
import { LEGEND } from './legend';
import { rng } from './assemble';

const CHARS = Object.keys(LEGEND).filter((c) => c !== '.');
const BEARING = new Set(['#', 'X', 'B', 'T', 'S', 'h']);
const abgr = (r: number, g: number, b: number) => (0xff000000 | (Math.min(255, b) << 16) | (Math.min(255, g) << 8) | Math.min(255, r)) >>> 0;
/** Helligkeit 0–15 → Faktor 0,58–1,33 */
const LEVEL = (l: number) => 0.58 + l * 0.05;

export function palette(): Uint32Array {
  const pal = new Uint32Array((CHARS.length + 1) * 16);
  CHARS.forEach((ch, k) => { const [r, g, b] = LEGEND[ch].color; for (let l = 0; l < 16; l++) { const f = LEVEL(l); pal[(k + 1) * 16 + l] = abgr(r * f, g * f, b * f); } });
  return pal;
}

/** Stadtpixel-Kennung für Zeichen ch an (x, y) */
export function tintOf(ch: string, x: number, y: number): number {
  const k = CHARS.indexOf(ch); if (k < 0) return 0;
  const h = (((x * 73856093) ^ (y * 19349663)) >>> 3) & 3;
  let l = 7 + (h % 3);
  if (ch === 'B') l = (x + (y & 1) * 2) % 4 === 0 ? 4 : 8 + h; // Fugen im Verband
  else if (ch === 'z') l = (x + y) & 1 ? 6 : 11; // Ziegelreihen
  else if (ch === 'G' || ch === 'C') l = (x + y) % 6 < 2 ? 13 : 6 + (y % 2); // schräger Reflex
  else if (ch === '#' || ch === 'X') l = x % 7 === 0 ? 5 : 8 + (h & 1);
  else if (ch === 'T' || ch === 'l' || ch === 'D') l = 7 + ((x >> 1) % 3);
  const fuel = LEGEND[ch].burn === 'high' || LEGEND[ch].burn === 'mid' || LEGEND[ch].burn === 'low';
  return (k + 1) | (l << 8) | (BEARING.has(ch) ? 0x1000 : 0) | (fuel ? 0x2000 : 0);
}

/** Tapeten/Putz je Gebäude, je Geschoss leicht abgesetzt, mit Fußleiste */
export function interiors(sim: Sim, ground: number, blocks: { x0: number; x1: number; top: number }[], seed: number): Uint32Array {
  const { w } = sim, out = new Uint32Array(w * sim.h), R = rng(seed + 7);
  const WALLS = [[112, 92, 80], [92, 100, 108], [118, 108, 84], [96, 84, 100], [84, 104, 92], [128, 112, 100]];
  for (const b of blocks) {
    const [r, g, bl] = WALLS[(R() * WALLS.length) | 0];
    for (let y = b.top + 1; y < ground + 12 && y < sim.h; y++) {
      if (y === ground) continue;
      let first = -1, last = -1;
      for (let x = b.x0; x < b.x1; x++) if (sim.type[y * w + x]) { if (first < 0) first = x; last = x; }
      for (let x = first + 1; x < last; x++) {
        const f = sim.type[(y + 1) * w + x] ? 0.72 : ((x >> 3) & 1 ? 0.96 : 1.04);
        out[y * w + x] = abgr(r * f, g * f, bl * f);
      }
    }
  }
  return out;
}

export function backdrop(sim: Sim, ground: number, seed: number): Uint32Array {
  const { w, h } = sim, out = new Uint32Array(w * h), R = rng(seed + 99);
  for (let y = 0; y < h; y++) {
    const f = Math.min(1, y / ground);
    const c = y > ground ? abgr(24, 20, 20) : abgr(28 + 120 * f * f, 36 + 62 * f * f, 66 + 40 * f);
    out.fill(c, y * w, (y + 1) * w);
  }
  for (let i = 0; i < 260; i++) out[((R() * ground * 0.45) | 0) * w + ((R() * w) | 0)] = abgr(190, 195, 215); // Sterne
  // zwei Ebenen ferner Häuser mit einzelnen erleuchteten Fenstern
  for (const [col, lo, hi] of [[abgr(62, 56, 88), 50, 130], [abgr(44, 42, 68), 25, 80]] as const) {
    for (let x = 0; x < w; ) {
      const bw = 8 + ((R() * 22) | 0), bh = lo + ((R() * (hi - lo)) | 0);
      for (let y = ground - bh; y <= ground; y++) for (let k = x; k < Math.min(w, x + bw); k++)
        out[y * w + k] = (y - ground + bh) % 5 === 3 && (k - x) % 4 === 2 && R() < 0.3 ? abgr(200, 170, 105) : col;
      x += bw + ((R() * 4) | 0);
    }
  }
  return out;
}
