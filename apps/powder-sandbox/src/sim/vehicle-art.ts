import { BASE, CHARRED, TEAM, blit, type Art } from './pixel';

/** Gepixelte Fahrzeuge, Fluggeräte und Stellungen; aus Flächen aufgebaut, Umriss automatisch. Blickrichtung rechts. */
export type Vehicle = 'tank' | 'artillery' | 'bunker' | 'drone' | 'helicopter' | 'jet' | 'bomber' | 'jeep';

/** Bildgröße, Körpermitte und Grundlinie (dort liegt die Einheit auf) */
export const VEHICLE_SIZE: Record<Vehicle, { w: number; h: number; mid: number; base: number }> = {
  tank: { w: 76, h: 32, mid: 28, base: 32 },
  artillery: { w: 62, h: 34, mid: 22, base: 34 },
  bunker: { w: 62, h: 36, mid: 24, base: 36 },
  drone: { w: 32, h: 18, mid: 16, base: 18 },
  helicopter: { w: 76, h: 30, mid: 40, base: 29 },
  jet: { w: 74, h: 22, mid: 40, base: 21 },
  bomber: { w: 72, h: 30, mid: 36, base: 26 },
  jeep: { w: 52, h: 32, mid: 24, base: 32 },
};

type Grid = string[][];
type Pt = [number, number];
const set = (g: Grid, x: number, y: number, c: string) => { x = Math.round(x); y = Math.round(y); if (g[y]?.[x] !== undefined) g[y][x] = c; };
const rect = (g: Grid, x: number, y: number, w: number, h: number, c: string) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) set(g, x + i, y + j, c); };
const line = (g: Grid, a: Pt, b: Pt, c: string, thick = 1) => {
  const n = Math.max(1, Math.round(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]))));
  for (let i = 0; i <= n; i++) rect(g, Math.round(a[0] + (b[0] - a[0]) * i / n), Math.round(a[1] + (b[1] - a[1]) * i / n), 1, thick, c);
};
const disc = (g: Grid, cx: number, cy: number, r: number, c: string) => {
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r + r * 0.6) set(g, cx + x, cy + y, c);
};
const poly = (g: Grid, pts: Pt[], c: string) => {
  const ys = pts.map((p) => p[1]);
  for (let y = Math.min(...ys); y <= Math.max(...ys); y++) {
    const xs: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % pts.length];
      if (y0 === y1) { if (y0 === y) rect(g, Math.min(x0, x1), y, Math.abs(x1 - x0) + 1, 1, c); continue; }
      if (y >= Math.min(y0, y1) && y < Math.max(y0, y1)) xs.push(x0 + (x1 - x0) * (y - y0) / (y1 - y0));
    }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) rect(g, Math.round(xs[i]), y, Math.round(xs[i + 1]) - Math.round(xs[i]) + 1, 1, c);
  }
};
/** Licht oben, Schatten unten, dann ein dunkler Umriss */
function finish(g: Grid) {
  const src = g.map((r) => r.slice()), empty = (x: number, y: number) => (src[y]?.[x] ?? '.') === '.';
  src.forEach((row, y) => row.forEach((c, x) => {
    if (c === 'U') g[y][x] = empty(x, y - 1) ? 'L' : empty(x, y + 1) ? 'u' : 'U';
    else if (c === 'c') g[y][x] = empty(x, y - 1) ? 'C' : empty(x + 1, y) ? 'n' : 'c';
    else if (c === '.' && (!empty(x - 1, y) || !empty(x + 1, y) || !empty(x, y - 1) || !empty(x, y + 1))) g[y][x] = 'k';
  }));
}
const flash = (g: Grid, x: number, y: number, f: number) => {
  if (f === 0) {
    poly(g, [[x, y - 2], [x + 4, y - 5], [x + 5, y - 2], [x + 10, y], [x + 5, y + 2], [x + 4, y + 5], [x, y + 2]], 'o');
    poly(g, [[x, y - 1], [x + 3, y - 2], [x + 7, y], [x + 3, y + 2], [x, y + 1]], 'y');
    rect(g, x, y - 1, 3, 3, 'W');
  } else {
    disc(g, x + 2, y, 2, 'o'); disc(g, x + 2, y, 1, 'y');
    set(g, x + 6, y - 3, 'G'); set(g, x + 8, y + 2, 'G'); set(g, x + 7, y, 'M');
  }
};

/** fire: -1 = ruhig, sonst Bild des Schusses. phase: Kette/Rotor/Fahne. bay: Bombenschacht offen. */
export interface VehiclePose { phase: number; fire: number; up: boolean; bay: boolean; wreck: boolean; tilt: number; noTrack?: boolean; droop?: boolean }
export const IDLE: VehiclePose = { phase: 0, fire: -1, up: false, bay: false, wreck: false, tilt: 0 };

const BUILD: Record<Vehicle, (g: Grid, p: VehiclePose) => void> = {
  tank(g, p) {
    const ph = p.wreck ? 0 : p.phase % 4, kick = p.fire === 0 ? 4 : p.fire === 1 ? 2 : 0;
    const tx = p.wreck ? -3 : 0, ty = p.wreck ? 1 : 0; // abgesprengter Turm sitzt schief
    poly(g, [[8, 20], [48, 20], [54, 24], [53, 28], [49, 31], [7, 31], [3, 28], [2, 24]], 'd');
    poly(g, [[12, 14], [43, 14], [55, 20], [52, 22], [4, 22], [3, 18]], 'U');
    rect(g, 4, 15, 4, 3, 'd');
    poly(g, [[18 + tx, 7 + ty], [34 + tx, 7 + ty], [41 + tx, 10 + ty], [40 + tx, 14 + ty], [15 + tx, 14 + ty], [14 + tx, 11 + ty]], 'U');
    rect(g, 20 + tx, 5 + ty, 8, 2, 'U');
    const slope = p.wreck || p.droop ? -0.22 : p.up ? 0.33 : 0, x0 = 40 + tx - kick, y0 = 10 + ty;
    for (let i = 0; i < 21; i++) { const y = y0 - Math.round(i * slope); set(g, x0 + i, y, 'M'); set(g, x0 + i, y + 1, 'm'); }
    const tipY = y0 - Math.round(20 * slope);
    rect(g, x0 + 19, tipY - 1, 4, 4, 'm');
    finish(g);
    for (let x = 6; x < 51; x++) { if ((x + 40 - ph) % 4 < 2) set(g, x, 22, 'm'); if ((x + ph) % 4 < 2) set(g, x, 30, 'm'); }
    for (const cx of [9, 19, 28, 37, 46]) {
      disc(g, cx, 26, 3, 'm'); disc(g, cx, 26, 1, 'g');
      const [ox, oy] = [[2, 0], [0, 2], [-2, 0], [0, -2]][(ph + cx) % 4];
      set(g, cx + ox, 26 + oy, 'M'); set(g, cx, 26, 'M');
    }
    if (p.noTrack) { rect(g, 40, 30, 16, 2, '.'); for (let x = 50; x < 70; x += 3) { rect(g, x, 30, 2, 2, 'm'); set(g, x, 30, 'k'); } } // Kette gerissen
    for (let x = 10; x < 46; x += 6) set(g, x, 19, 'L');
    rect(g, 24 + tx, 9 + ty, 4, 4, 'T'); set(g, 25 + tx, 10 + ty, 'W');
    rect(g, 34 + tx, 9 + ty, 3, 1, 'w');
    if (!p.wreck) line(g, [17, 7], [14, 0], 'G');
    if (p.fire >= 0) flash(g, x0 + 23, tipY, p.fire);
  },
  jeep(g, p) {
    const kick = p.fire === 0 ? 2 : p.fire === 1 ? 1 : 0;
    // Aufbau: Heck, Wanne, Motorhaube
    poly(g, [[4, 18], [20, 18], [24, 21], [30, 21], [32, 17], [43, 18], [46, 21], [46, 27], [4, 27]], 'U');
    line(g, [31, 17], [28, 10], 'G', 2); // Windschutzscheibe
    line(g, [8, 18], [10, 9], 'm'); line(g, [10, 9], [16, 9], 'm'); // Überrollbügel
    // MG-Schütze und Lafette
    rect(g, 15, 9, 6, 9, 'U'); rect(g, 15, 4, 6, 5, 'S'); rect(g, 14, 3, 8, 3, 'u'); set(g, 19, 7, 'k');
    rect(g, 21, 11, 2, 8, 'm');
    const slope = p.droop || p.wreck ? -0.25 : p.up ? 0.3 : 0;
    for (let i = 0; i < 20; i++) { const y = 8 - Math.round(i * slope); set(g, 20 - kick + i, y, 'M'); set(g, 20 - kick + i, y + 1, 'g'); }
    rect(g, 20 - kick, 7, 7, 5, 'd');
    rect(g, 3, 16, 3, 7, 'B'); // Kanister
    finish(g);
    for (const cx of [11, 39]) {
      disc(g, cx, 26, 6, 'd'); disc(g, cx, 26, 3, 'm');
      const a = (p.phase % 4) * 0.8;
      line(g, [cx - Math.cos(a) * 2, 26 - Math.sin(a) * 2], [cx + Math.cos(a) * 2, 26 + Math.sin(a) * 2], 'M');
    }
    rect(g, 24, 23, 5, 3, 'T'); set(g, 44, 21, 'y'); set(g, 45, 21, 'W');
  },
  artillery(g, p) {
    const kick = p.fire === 0 ? 6 : p.fire === 1 ? 4 : p.fire === 2 ? 2 : 0;
    line(g, [18, 24], [3, 31], 'U', 3); rect(g, 1, 29, 4, 5, 'm');
    poly(g, [[13, 18], [25, 13], [31, 19], [19, 24]], 'U');
    const at = (d: number): Pt => [24 + (d - kick) * 0.86, 18 - (d - kick) * 0.5];
    line(g, at(0), at(28), 'M', 2); line(g, [at(0)[0], at(0)[1] + 2], [at(28)[0], at(28)[1] + 2], 'm');
    line(g, at(26), at(30), 'm', 4);
    poly(g, [[27, 10], [30, 9], [32, 25], [28, 26]], 'U');
    finish(g);
    disc(g, 20, 26, 7, 'd'); disc(g, 20, 26, 5, 'm'); disc(g, 20, 26, 4, 'g');
    for (let a = 0; a < 6; a++) line(g, [20, 26], [20 + Math.cos(a * 1.05 + p.phase * 0.5) * 4, 26 + Math.sin(a * 1.05 + p.phase * 0.5) * 4], 'm');
    disc(g, 20, 26, 1, 'M');
    for (let i = 0; i < 3; i++) { rect(g, 36 + i * 4, 28, 3, 6, 'k'); rect(g, 37 + i * 4, 30, 1, 4, 'B'); set(g, 37 + i * 4, 29, 'y'); }
    rect(g, 28, 14, 2, 4, 'T');
    if (p.fire >= 0 && p.fire < 2) flash(g, Math.round(at(31)[0]), Math.round(at(31)[1]) - 1, p.fire);
  },
  bunker(g, p) {
    const kick = p.fire === 0 ? 2 : 0;
    poly(g, [[4, 36], [5, 24], [11, 17], [36, 16], [43, 23], [44, 36]], 'c');
    finish(g);
    rect(g, 27, 22, 17, 6, 'k'); rect(g, 29, 23, 15, 4, 'd');
    line(g, [36 - kick, 24], [52 - kick, 24], 'G'); line(g, [36 - kick, 25], [50 - kick, 25], 'm'); rect(g, 40 - kick, 23, 4, 4, 'g');
    for (const [sx, sy] of [[30, 32], [38, 32], [46, 32], [34, 28], [42, 28], [0, 32], [8, 32]] as Pt[]) {
      rect(g, sx, sy, 9, 4, 'k'); rect(g, sx + 1, sy + 1, 7, 2, 'a'); rect(g, sx + 2, sy + 2, 6, 1, 'A');
    }
    for (const [x, y] of [[9, 24], [16, 20], [22, 29], [14, 28]] as Pt[]) { set(g, x, y, 'n'); set(g, x + 1, y, 'n'); }
    line(g, [14, 1], [14, 16], 'G'); set(g, 14, 0, 'y');
    if (!p.wreck) for (let i = 0; i < 13; i++) {
      const off = Math.round(Math.sin((i - p.phase * 1.6) / 1.9) * Math.min(1.4, i / 4));
      rect(g, 15 + i, 2 + off, 1, 7, 'T'); set(g, 15 + i, 1 + off, 'k'); set(g, 15 + i, 9 + off, 'k');
      if (i > 3 && i < 8) set(g, 15 + i, 5 + off, 'W');
    }
    if (p.fire >= 0 && p.fire < 2) flash(g, 53 - kick, 24, p.fire);
  },
  drone(g, p) {
    rect(g, 4, 8, 24, 2, 'm');
    rect(g, 4, 5, 3, 4, 'd'); rect(g, 25, 5, 3, 4, 'd');
    poly(g, [[11, 6], [21, 6], [23, 10], [20, 13], [12, 13], [9, 10]], 'U');
    line(g, [11, 13], [8, 17], 'm'); line(g, [21, 13], [24, 17], 'm');
    finish(g);
    disc(g, 14, 14, 2, 'd'); set(g, 15, 14, 'w');
    rect(g, 17, 13, 9, 1, 'G'); rect(g, 17, 14, 4, 1, 'm');
    rect(g, 14, 9, 4, 2, 'T');
    set(g, 16, 5, p.phase % 6 < 3 ? 'r' : 'W');
    for (const cx of [5, 26]) {
      const ph = p.wreck ? 2 : (p.phase + (cx > 10 ? 1 : 0)) % 3, len = [6, 4, 1][ph];
      rect(g, cx - len, 3, len * 2 + 2, 1, 'M');
      if (!p.wreck) { set(g, cx - 6, 3, 'G'); set(g, cx + 7, 3, 'G'); if (ph !== 0) { set(g, cx - 3, 2, 'G'); set(g, cx + 4, 4, 'G'); } }
    }
    if (p.fire >= 0 && p.fire < 2) flash(g, 26, 13, 1);
  },
  helicopter(g, p) {
    poly(g, [[5, 11], [32, 12], [32, 18], [5, 14]], 'U');
    poly(g, [[2, 5], [8, 5], [12, 13], [4, 13]], 'U');
    poly(g, [[29, 9], [47, 8], [57, 11], [63, 17], [61, 21], [52, 23], [33, 23], [28, 18]], 'U');
    rect(g, 33, 6, 14, 3, 'U');
    rect(g, 39, 3, 3, 4, 'd');
    finish(g);
    poly(g, [[48, 10], [56, 12], [61, 17], [49, 17]], 'w'); line(g, [53, 11], [53, 17], 'm'); set(g, 57, 14, 'W'); set(g, 56, 13, 'W');
    line(g, [30, 28], [60, 28], 'M'); line(g, [60, 28], [63, 26], 'M'); line(g, [37, 23], [35, 28], 'm'); line(g, [51, 23], [53, 28], 'm');
    rect(g, 36, 20, 11, 4, 'd'); rect(g, 47, 21, 2, 2, 'r'); line(g, [37, 21], [45, 21], 'm');
    line(g, [58, 22], [67, 22], 'G'); rect(g, 56, 21, 4, 3, 'g');
    rect(g, 34, 13, 4, 4, 'T'); set(g, 35, 14, 'W');
    for (let x = 30; x < 47; x += 5) set(g, x, 19, 'L');
    const ph = p.wreck ? 1 : p.phase % 4;
    const [from, to] = [[5, 75], [14, 66], [27, 53], [14, 66]][ph];
    rect(g, from, 2, to - from + 1, 1, 'M'); rect(g, from, 2, 4, 1, 'G'); rect(g, to - 3, 2, 4, 1, 'G'); rect(g, 38, 1, 5, 2, 'm');
    const a = ph * Math.PI / 4;
    line(g, [5 - Math.cos(a) * 5, 9 - Math.sin(a) * 5], [5 + Math.cos(a) * 5, 9 + Math.sin(a) * 5], 'M'); set(g, 5, 9, 'd');
    if (p.fire >= 0 && p.fire < 2) flash(g, 68, 22, p.fire);
  },
  jet(g, p) {
    poly(g, [[12, 10], [34, 8], [52, 9], [72, 13], [54, 15], [16, 15], [12, 14]], 'U');
    poly(g, [[12, 2], [19, 2], [30, 10], [15, 10]], 'U');
    poly(g, [[26, 14], [47, 14], [30, 19], [21, 19]], 'u');
    poly(g, [[10, 14], [23, 14], [15, 17], [8, 17]], 'u');
    finish(g);
    poly(g, [[44, 8], [52, 7], [59, 11], [46, 11]], 'w'); set(g, 54, 9, 'W'); line(g, [50, 8], [51, 10], 'm');
    rect(g, 40, 13, 7, 3, 'd'); line(g, [18, 12], [38, 12], 'L');
    rect(g, 28, 19, 13, 2, 'M'); set(g, 41, 19, 'r'); set(g, 41, 20, 'r'); rect(g, 28, 18, 2, 4, 'm');
    rect(g, 15, 4, 4, 2, 'T'); rect(g, 30, 12, 3, 2, 'T');
    rect(g, 10, 11, 3, 3, 'd');
    if (!p.wreck) {
      const len = 7 + (p.phase % 3) * 2;
      poly(g, [[9, 11], [9, 13], [9 - len, 12]], 'o'); rect(g, 9 - Math.round(len * 0.6), 12, Math.round(len * 0.6) + 1, 1, 'y'); rect(g, 8, 11, 2, 3, 'W');
    }
    if (p.fire >= 0 && p.fire < 2) flash(g, 43, 19, 1);
  },
  bomber(g, p) {
    poly(g, [[5, 3], [11, 3], [21, 13], [6, 13]], 'U');
    poly(g, [[4, 12], [20, 11], [50, 10], [60, 11], [66, 14], [69, 16], [64, 19], [52, 21], [26, 21], [10, 17], [4, 14]], 'U');
    finish(g);
    poly(g, [[2, 14], [15, 14], [15, 16], [3, 16]], 'u');
    poly(g, [[59, 12], [65, 14], [67, 16], [60, 16]], 'w'); line(g, [63, 13], [63, 16], 'm');
    for (let x = 47; x < 57; x += 3) rect(g, x, 11, 2, 2, 'w');
    disc(g, 34, 9, 2, 'w'); line(g, [36, 9], [41, 8], 'd');
    poly(g, [[29, 15], [47, 15], [40, 20], [23, 20]], 'u'); line(g, [29, 15], [46, 15], 'L');
    for (const [nx, ny, len, c] of [[25, 19, 9, 'd'], [37, 18, 11, 'm']] as [number, number, number, string][]) {
      rect(g, nx, ny, len, 5, 'k'); rect(g, nx + 1, ny + 1, len - 2, 3, c); set(g, nx + len, ny + 2, 'M');
      const px = nx + len + 1, ph = p.wreck ? 1 : (p.phase + nx) % 3, r = [6, 3, 5][ph];
      for (let dy = -r; dy <= r; dy++) if (ph !== 2 || dy % 2 === 0) set(g, px, ny + 2 + dy, 'M');
    }
    disc(g, 19, 15, 2, 'T'); set(g, 19, 15, 'W');
    rect(g, 7, 6, 3, 3, 'T');
    if (p.bay) {
      rect(g, 30, 21, 17, 2, 'd');
      line(g, [30, 22], [28, 26], 'M'); line(g, [46, 22], [48, 26], 'M');
      rect(g, 34, 23, 9, 3, 'd'); set(g, 43, 24, 'r'); rect(g, 33, 23, 1, 3, 'm');
    }
  },
};

const cache = new Map<string, Art>();
export function vehicleFrame(kind: Vehicle, p: VehiclePose): Art {
  const key = `${kind}:${p.phase % 12}:${p.fire}:${+p.up}${+p.bay}${+p.wreck}${+!!p.noTrack}${+!!p.droop}:${p.tilt}`;
  let art = cache.get(key);
  if (!art) {
    const { w, h, mid } = VEHICLE_SIZE[kind];
    const g: Grid = Array.from({ length: h }, () => Array<string>(w).fill('.'));
    BUILD[kind](g, { ...p, phase: p.phase % 12 });
    art = g.map((row) => row.join(''));
    if (p.tilt) art = tilted(art, mid, p.tilt);
    cache.set(key, art);
  }
  return art;
}
/** Nase nach unten: Spalten versetzen (tilt 1..3); oben und unten wird Platz angefügt */
function tilted(art: Art, mid: number, tilt: number): Art {
  const w = art[0].length, pad = Math.ceil(w * 0.14 * tilt), slope = 0.13 * tilt;
  return Array.from({ length: art.length + pad * 2 }, (_, j) =>
    Array.from({ length: w }, (_, i) => art[j - pad - Math.round((i - mid) * slope)]?.[i] ?? '.').join(''));
}

/** Fahrzeug mit der Grundlinie bei y (Weltpixel) zeichnen */
export function drawVehicle(ctx: CanvasRenderingContext2D, kind: Vehicle, team: 1 | 2, pose: VehiclePose, x: number, y: number, dir: 1 | -1) {
  const art = vehicleFrame(kind, pose), { mid, base, h } = VEHICLE_SIZE[kind], pad = (art.length - h) / 2;
  const left = Math.round((x - (dir > 0 ? mid : art[0].length - mid) / 2) * 2) / 2, top = Math.round((y - (base + pad) / 2) * 2) / 2;
  const pal: Record<string, string> = pose.wreck ? { ...BASE, ...TEAM[team], ...CHARRED } : { ...BASE, ...TEAM[team] };
  blit(ctx, art, pal, left, top, dir < 0);
}

/** Fallschirm über einem Soldaten (y = seine Füße) */
export function drawChute(ctx: CanvasRenderingContext2D, team: 1 | 2, frame: number, x: number, y: number) {
  const sway = [-1, 0, 1, 0][frame % 4], key = `chute:${sway}`;
  let art = cache.get(key);
  if (!art) {
    const g: Grid = Array.from({ length: 26 }, () => Array<string>(40).fill('.'));
    const o = 2 + sway * 2;
    poly(g, [[o + 1, 12], [o + 4, 5], [o + 11, 1], [o + 25, 1], [o + 32, 5], [o + 35, 12]], 'U');
    finish(g);
    for (let i = 0; i < 35; i++) if (Math.floor(i / 6) % 2) for (let j = 2; j < 12; j++) if (g[j][o + i] === 'U') g[j][o + i] = 'L';
    for (let i = 4; i < 34; i += 7) { rect(g, o + i, 12, 3, 2, '.'); set(g, o + i + 1, 11, 'u'); }
    for (const sx of [1, 11, 25, 35]) line(g, [o + sx, 13], [20, 25], 'M');
    cache.set(key, (art = g.map((row) => row.join(''))));
  }
  blit(ctx, art, { ...BASE, ...TEAM[team] }, Math.round((x - 10) * 2) / 2, Math.round((y - 22) * 2) / 2, false);
}
