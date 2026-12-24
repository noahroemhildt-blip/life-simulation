/**
 * City Destroy – hochaufgelöste Möbel-Darstellung. Die Simulation bleibt bei 1 px = 1 m; Möbel werden zusätzlich
 * mit HI × HI Unterpixeln je Weltpixel gezeichnet (reine Darstellung, 25 cm Detail). Zerstört/verbrannt wird je Weltpixel.
 * Entweder von Hand gezeichnet (HI_SPRITES) oder aus dem Weltpixel-Sprite hochgerechnet (Textur je Material, Kantenschatten).
 */
import { LEGEND } from './legend';
import { SPRITES } from './furniture';
export const HI = 4;
type G = string[][];
const grid = (w: number, h: number): G => Array.from({ length: h }, () => Array.from({ length: w }, () => '.'));
const rect = (g: G, x: number, y: number, w: number, h: number, ch: string) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (g[j] && i >= 0 && i < g[0].length) g[j][i] = ch; };
const rrect = (g: G, x: number, y: number, w: number, h: number, ch: string) => { rect(g, x, y, w, h, ch); for (const [i, j] of [[x, y], [x + w - 1, y], [x, y + h - 1], [x + w - 1, y + h - 1]]) if (w > 2 && h > 2) g[j][i] = '.'; };
const rngS = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const out = (g: G) => g.map((r) => r.join(''));

const sofaHi = (W: number): string[] => {
  const g = grid(W, 12), two = W >= 24, iw = W - 10, cw = two ? (iw - 2) >> 1 : iw;
  rrect(g, 3, 0, W - 6, 7, '1'); // Rückenlehne
  rrect(g, 0, 4, 5, 7, '1'); rrect(g, W - 5, 4, 5, 7, '1'); // Armlehnen
  rect(g, 5, 10, W - 10, 1, '1'); // Sockel
  for (let k = 0; k < (two ? 2 : 1); k++) { const x = 5 + k * (cw + 2); rect(g, x, 1, cw, 5, '2'); rrect(g, x, 6, cw, 4, '2'); } // Rücken- und Sitzkissen
  if (two) rrect(g, 6, 3, 5, 4, '3'); // Zierkissen
  rect(g, 1, 11, 2, 1, '9'); rect(g, W - 3, 11, 2, 1, '9'); // Füße
  return out(g);
};
const shelfHi = (W: number, cols: string, boards = '5', side = '4'): string[] => {
  const g = grid(W, 16), R = rngS(W * 31 + cols.length);
  rect(g, 0, 0, W, 1, side); rect(g, 0, 14, W, 2, side); rect(g, 0, 0, 2, 16, side); rect(g, W - 2, 0, 2, 16, side);
  for (const y of [5, 10]) rect(g, 2, y, W - 4, 1, boards);
  for (const [y0, y1] of [[1, 4], [6, 9], [11, 13]]) {
    let x = 2; while (x < W - 3) {
      if (R() < 0.12) { x++; continue; }
      const bw = 1 + Math.floor(R() * 3), bh = (y1 - y0 + 1) - (R() < 0.4 ? 1 : 0), ch = cols[Math.floor(R() * cols.length)];
      if (x + bw > W - 2) break;
      rect(g, x, y1 - bh + 1, bw, bh, ch); x += bw;
    }
  }
  return out(g);
};
const deskHi = (): string[] => { const g = grid(20, 8); rect(g, 0, 0, 20, 2, '4'); rect(g, 1, 2, 6, 5, '4'); rect(g, 3, 4, 2, 1, '9'); rect(g, 17, 2, 2, 6, '9'); rect(g, 1, 7, 6, 1, '9'); return out(g); };
const monitorHi = (): string[] => { const g = grid(12, 8); rrect(g, 0, 0, 12, 6, '='); rect(g, 1, 1, 10, 4, 'v'); rect(g, 2, 2, 4, 1, '0'); rect(g, 2, 3, 2, 1, '0'); rect(g, 5, 6, 2, 1, '9'); rect(g, 3, 7, 6, 1, '9'); return out(g); };
const chairHi = (): string[] => { const g = grid(12, 16); rrect(g, 2, 0, 8, 6, '3'); rrect(g, 1, 7, 10, 3, '3'); rect(g, 5, 10, 2, 3, '9'); rect(g, 1, 13, 10, 1, '9'); rect(g, 1, 14, 2, 2, '='); rect(g, 5, 14, 2, 2, '='); rect(g, 9, 14, 2, 2, '='); return out(g); };
const bedHi = (): string[] => { const g = grid(32, 16); rrect(g, 0, 0, 3, 13, '4'); rect(g, 3, 8, 29, 4, 'm'); rrect(g, 4, 5, 8, 4, '0'); rrect(g, 13, 6, 19, 6, '1'); rect(g, 13, 6, 19, 1, '2'); rect(g, 3, 12, 29, 2, '4'); rect(g, 30, 8, 2, 6, '4'); rect(g, 1, 14, 2, 2, '9'); rect(g, 29, 14, 2, 2, '9'); return out(g); };
const plantHi = (): string[] => { const g = grid(12, 16); rect(g, 5, 6, 2, 6, 'N'); rrect(g, 1, 0, 10, 5, 'n'); rrect(g, 0, 4, 12, 4, 'n'); rect(g, 2, 8, 3, 1, 'n'); rect(g, 7, 8, 3, 1, 'n'); rect(g, 2, 12, 8, 1, '*'); rect(g, 3, 13, 6, 3, '*'); return out(g); };
const tvHi = (): string[] => { const g = grid(20, 8); rrect(g, 0, 0, 20, 7, '='); rect(g, 1, 1, 18, 5, 'v'); rect(g, 2, 2, 6, 1, '0'); rect(g, 8, 7, 4, 1, '9'); return out(g); };
const wardrobeHi = (): string[] => { const g = grid(12, 16); rect(g, 0, 0, 12, 16, '4'); rect(g, 1, 1, 4, 14, '5'); rect(g, 7, 1, 4, 14, '5'); rect(g, 4, 6, 1, 4, '9'); rect(g, 7, 6, 1, 4, '9'); return out(g); };
const fridgeHi = (): string[] => { const g = grid(8, 16); rrect(g, 0, 0, 8, 16, 'k'); rect(g, 0, 5, 8, 1, '9'); rect(g, 6, 2, 1, 2, '9'); rect(g, 6, 8, 1, 5, '9'); return out(g); };
/** Von Hand gezeichnete Hochauflösungs-Sprites (Maße = HI × Weltpixel-Sprite) */
export const HI_SPRITES: Record<string, string[]> = {
  sofa7: sofaHi(28), sofa5: sofaHi(20), armchair4: sofaHi(16),
  bookshelf5: shelfHi(20, '6788bbp'), bookshelf3: shelfHi(12, '6788bbp'), files5: shelfHi(20, 'ppbbp'), shelf5: shelfHi(20, 'Y1s3Yx'),
  desk5: deskHi(), monitor3: monitorHi(), chair3: chairHi(), bed8: bedHi(), plant3: plantHi(), tv5: tvHi(), wardrobe3: wardrobeHi(), fridge2: fridgeHi(),
};

const SOFT = new Set(['1', '2', '3', 's', 'm', '0', 'n', 'I', 'k', '=']);
/** Weltpixel-Sprite auf HI × HI hochrechnen: Weichteile bekommen runde Ecken */
export const upscale = (rows: string[]): string[] => {
  const h = rows.length, w = rows[0].length, g = grid(w * HI, h * HI);
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? '.' : rows[y][x]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const ch = at(x, y); if (ch === '.') continue;
    rect(g, x * HI, y * HI, HI, HI, ch);
    if (SOFT.has(ch)) {
      const L = at(x - 1, y) === '.', Rr = at(x + 1, y) === '.', U = at(x, y - 1) === '.', D = at(x, y + 1) === '.';
      if (L && U) g[y * HI][x * HI] = '.'; if (Rr && U) g[y * HI][x * HI + HI - 1] = '.';
      if (L && D) g[y * HI + HI - 1][x * HI] = '.'; if (Rr && D) g[y * HI + HI - 1][x * HI + HI - 1] = '.';
    }
  }
  return out(g);
};
export const hiRows = (name: string): string[] => HI_SPRITES[name] ?? upscale(SPRITES[name]);
export const mirrorRows = (rows: string[]) => rows.map((r) => [...r].reverse().join(''));

const hash = (x: number, y: number) => { let h = (x * 374761393 + y * 668265263) >>> 0; h = ((h ^ (h >>> 13)) * 1274126177) >>> 0; return (h ^ (h >>> 16)) / 4294967296; };
const WOOD = new Set(['4', '5', 'T', 'F', 'l', 'x']), FABRIC = new Set(['1', '2', '3', 's', 'm', '0', 'c']), METAL = new Set(['9', 'A', 'S', 'k', 'H']), GLASSY = new Set(['G', 'v', 'C']);
/** Rastert Zeichen in RGBA: Textur je Material (Holzmaserung, Gewebe, gebürsteter Stahl, Glasreflex), dunkle Außenkontur, Licht oben, Schatten unten/rechts */
export const renderRGBA = (rows: string[]): { w: number; h: number; data: Uint8ClampedArray } => {
  const h = rows.length, w = rows[0].length, data = new Uint8ClampedArray(w * h * 4);
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? '.' : rows[y][x]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const ch = rows[y][x]; if (ch === '.') continue; const m = LEGEND[ch]; if (!m) continue;
    let f = 1;
    if (WOOD.has(ch)) f += (y % 3 === 0 ? 0.07 : y % 3 === 1 ? -0.05 : 0) + (hash(x >> 2, y) - 0.5) * 0.12;
    else if (FABRIC.has(ch)) f += ((x + y) % 2 ? 0.05 : -0.05);
    else if (METAL.has(ch)) f += (x % 4 === 0 ? 0.08 : x % 4 === 2 ? -0.06 : 0);
    else if (GLASSY.has(ch)) f += ((x + y) % 7 === 0 ? 0.25 : 0);
    else f += (hash(x, y) - 0.5) * 0.14;
    if (at(x, y - 1) === '.') f *= 1.22; // Lichtkante oben
    if (at(x - 1, y) === '.' || at(x + 1, y) === '.' || at(x, y + 1) === '.') f *= 0.62; // dunkle Außenkontur
    else if (at(x + 1, y) !== ch || at(x, y + 1) !== ch) f *= 0.84; // Trennkante zwischen Materialien
    const o = (y * w + x) * 4;
    data[o] = m.color[0] * f; data[o + 1] = m.color[1] * f; data[o + 2] = m.color[2] * f; data[o + 3] = 255;
  }
  return { w, h, data };
};
