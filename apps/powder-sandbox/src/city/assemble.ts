/**
 * City Destroy – Gebäude aus Typ-Rezept und Bauteilmodellen zusammensetzen (Seitenschnitt, 1 px = 1 m).
 * Reine Funktion von (Rezept, Seed): gleicher Seed gleiches Gebäude. Ergebnis ist ein Zeichenraster plus Lage der Geländeoberfläche.
 */
import { ALL_PARTS, Part, ROOMS, STAIRS, VEHICLES, roofFlat, roofGable, roofHall, ROOF_EXTRAS, BALCONIES, SHOPFRONTS } from './parts';
import { Recipe } from './types';

export function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export interface Building { rows: string[]; w: number; h: number; ground: number; recipe: string; storeys: number }
const MARGIN = 3; // Platz für Balkone links und rechts

export function assemble(r: Recipe, seed: number): Building {
  const R = rng(seed * 7919 + r.id), ri = (a: number, b: number) => a + Math.floor(R() * (b - a + 1));
  const w = ri(r.width[0], r.width[1]), n = ri(r.storeys[0], r.storeys[1]);
  const heights = Array.from({ length: n }, (_, s) => (s === 0 ? r.groundH : r.storeyH));
  const roofPart = r.roof === 'gable' ? roofGable(w) : r.roof === 'flat' ? roofFlat(w, r.tank) : r.roof === 'hall' ? roofHall(w) : null;
  const above = (roofPart ? roofPart.h : 0) + (r.plant ? 3 : 0) + (r.antenna ? 6 : 0) + 1;
  const bsmt = r.basement, bH = 4;
  const totalH = above + heights.reduce((a, b) => a + b, 0) + 1 + bsmt * bH + 2; // + Bodenplatte unten
  const W = w + MARGIN * 2, c: string[][] = Array.from({ length: totalH }, () => Array.from({ length: W }, () => '.'));
  const put = (x: number, y: number, ch: string) => { if (y >= 0 && y < totalH && x >= 0 && x < W) c[y][x] = ch; };
  const stamp = (p: Part, x0: number, y0: number, mirror = false) => { for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const ch = p.rows[y][mirror ? p.w - 1 - x : x]; if (ch !== '.') put(x0 + x, y0 + y, ch); } };
  const x0 = MARGIN, xr = MARGIN + w - 1;
  // Zeilen: floorY[s] = Zeile des Bodens von Geschoss s (die Decke darunter); Decke von s = floorY[s] - heights[s]
  const ground = above + heights.reduce((a, b) => a + b, 0); // Zeile der Erdgeschossdecke-Unterseite = Bodenplatte EG
  const floorY: number[] = []; let y = ground; for (let s = 0; s < n; s++) { floorY.push(y); y -= heights[s]; }
  const topSlab = y; // oberste Decke
  // Decken
  for (let s = 0; s <= n; s++) { const yy = s < n ? floorY[s] : topSlab; for (let x = x0; x <= xr; x++) put(x, yy, r.slab); }
  // Außenwände mit Fenstern
  for (let s = 0; s < n; s++) {
    const top = floorY[s] - heights[s] + 1, bot = floorY[s] - 1;
    for (const x of [x0, xr]) {
      for (let yy = top; yy <= bot; yy++) {
        let ch = r.wall;
        if (r.openFacade) ch = yy === bot ? 'A' : '.';
        else if (r.wall === 'C') ch = 'C';
        else if (s === 0 && r.shopGround) ch = SHOPFRONTS[0].rows[Math.min(3, yy - top + 1 > 3 ? 3 : yy - top + 1)] === '#' ? r.wall : 'G';
        else if (yy < bot && yy >= top + 1) ch = 'G'; // Fenster 2 px, Sturz oben, Brüstung unten
        put(x, yy, ch);
      }
    }
  }
  // Fundament und Keller
  const baseY = ground + 0;
  for (let b = 1; b <= bsmt; b++) {
    const fy = baseY + b * bH;
    for (let x = x0; x <= xr; x++) put(x, fy, '#');
    for (let yy = baseY + (b - 1) * bH + 1; yy < fy; yy++) { put(x0, yy, '#'); put(xr, yy, '#'); }
  }
  for (let x = x0; x <= xr; x++) put(x, baseY + bsmt * bH + 1, '#'); // Bodenplatte
  // Kern: Treppenhaus (6 breit) + Aufzug (4) + Schacht (4) in der Mitte
  let coreL = -1, coreR = -1;
  if (r.core) { const cw = 14, cl = x0 + ((w - cw) >> 1); coreL = cl; coreR = cl + cw - 1; }
  const stairP = STAIRS.find((p) => p.id === (r.stair === 'wood' ? 'stair_r_wood' : 'stair_r_conc'))!;
  // Stützen und Trennwände je Geschoss
  const splits: number[] = [];
  if (r.grid) for (let x = x0 + r.grid; x < xr - 2; x += r.grid) splits.push(x);
  else { let x = x0; while (true) { x += ri(5, 8); if (x >= xr - 4) break; splits.push(x); } }
  const wallCh = r.bearing ?? 'y';
  for (let s = 0; s < n; s++) {
    const top = floorY[s] - heights[s] + 1, bot = floorY[s] - 1;
    for (const x of splits) {
      if (coreL >= 0 && x > coreL && x < coreR) continue;
      if (r.grid && !r.bearing) { // Skelett: Stütze über volle Höhe, dazwischen leichte Wand mit Tür nur in Büros
        for (let yy = top; yy <= bot; yy++) put(x, yy, r.column);
      } else {
        const doorW = R() < 0.9;
        for (let yy = top; yy <= bot; yy++) put(x, yy, doorW && yy >= bot - 1 ? '.' : wallCh);
      }
    }
    if (coreL >= 0) { // Kernwände 1 px, Tür zum Flur, Treppe 6 breit + Aufzug 4
      for (const x of [coreL, coreR]) for (let yy = top; yy <= bot; yy++) put(x, yy, '#');
      for (let yy = top; yy <= bot; yy++) put(coreL + 7, yy, '#');
      if (s < n - 1) { for (let k = 0; k < 4 && k < heights[s + 1 < n ? s : s]; k++) { /* Läufe beim Zeichnen unten */ } }
      for (let yy = top; yy <= bot; yy++) put(coreL + 11, yy, '#');
      put(coreL + 11, bot, 'd'); put(coreL + 11, bot - 1, 'd'); // Aufzugstür
      put(coreL, bot, '.'); put(coreL, bot - 1, '.');
      // Treppenlauf (45°) im Geschoss, 4 Zeilen von Boden bis zur Decke darüber
      for (let k = 0; k < 4; k++) put(coreL + 1 + k, bot - k, '#');
      // Öffnung in der Decke über dem Treppenkopf und im Aufzugsschacht
      if (s > 0 || true) { const ceil = top - 1; if (ceil >= 0) { put(coreL + 5, ceil, '.'); put(coreL + 6, ceil, '.'); put(coreL + 8, ceil, '.'); put(coreL + 9, ceil, '.'); put(coreL + 10, ceil, '.'); } }
    } else if (!r.openFacade && n > 1 && r.id !== 5) { // einfaches Treppenhaus am Rand: Lauf im ersten Raum
      for (let k = 0; k < 4; k++) put(x0 + 2 + k, bot - k, r.stair === 'wood' ? 'T' : '#');
      const ceil = top - 1; put(x0 + 5, ceil, '.'); put(x0 + 6, ceil, '.');
    }
    if (r.outrigger && s > 0 && s % r.outrigger === 0) for (let x = x0 + 1; x < xr; x++) put(x, top, 'S');
  }
  // Räume füllen
  for (let s = 0; s < n; s++) {
    const bot = floorY[s] - 1, use = r.use(s, n), h = heights[s];
    const edges = [x0, ...splits.filter((x) => !(coreL >= 0 && x > coreL && x < coreR)), xr];
    for (let e = 0; e + 1 < edges.length; e++) {
      let a = edges[e] + 1, b = edges[e + 1] - 1;
      if (coreL >= 0) { if (a > coreL && b < coreR) continue; if (a <= coreR && b >= coreL) { if (a < coreL) b = coreL - 1; else a = coreR + 1; } }
      const iw = b - a + 1; if (iw < 4) continue;
      if (use === 'park') { for (let x = a + 1; ; ) { const vid = R() < 0.3 ? 'van' : 'car', cp = VEHICLES.find((p) => p.id === vid)!; if (x + cp.w > b + 1) break; if (R() < 0.8) stamp(cp, x, bot - cp.h + 1, R() < 0.5); x += cp.w + 2; } continue; }
      const options = ROOMS.filter((p) => p.use === use && p.w <= iw);
      const t = options.length ? options[Math.floor(R() * options.length)] : null; if (!t) continue;
      const stackN = h > 5 ? Math.floor((h - 1) / t.h) : 1; // hohe Hallen/Läden: Regale stapeln
      const sx = a + (R() < 0.5 ? 0 : iw - t.w), mir = R() < 0.5; // Stapel: gleiche Spalte und Spiegelung, sonst schweben die oberen Regale
      for (let k = 0; k < Math.max(1, Math.min(stackN, use === 'store' ? 3 : 1)); k++) stamp(t, sx, bot - t.h + 1 - k * t.h, mir);
    }
  }
  // Atrium im Kaufhaus: 8 px breite Deckenöffnung in der Mitte
  if (r.id === 7) for (let s = 1; s <= n; s++) { const yy = s < n ? floorY[s] : topSlab; const m = x0 + (w >> 1) - 4; for (let x = m; x < m + 8; x++) put(x, yy - 0, s === n ? 'G' : '.'); }
  // Balkone
  if (r.balconies) for (let s = 1; s < n; s += 2) { const yy = floorY[s] - 0 - 1; put(x0 - 1, yy, '#'); put(x0 - 2, yy, '#'); put(x0 - 3, yy - 1, 'J'); put(x0 - 3, yy, '#'); put(xr + 1, yy, '#'); put(xr + 2, yy, '#'); put(xr + 3, yy - 1, 'J'); put(xr + 3, yy, '#'); }
  // Dach
  const roofY = topSlab - 1;
  if (roofPart) stamp(roofPart, x0, roofY - roofPart.h + 1);
  const ry = r.roof === 'flat' ? roofY - 1 : roofY - (roofPart ? roofPart.h : 0); // Flachdach: Aufbauten stehen direkt auf der Dachhaut
  if (r.plant) stamp(ROOF_EXTRAS.find((p) => p.id === 'plant_box')!, x0 + 2, ry - 2);
  if (r.antenna) stamp(ROOF_EXTRAS.find((p) => p.id === 'antenna')!, x0 + (w >> 1), ry - 5);
  if (r.roof === 'gable' && w > 12) stamp(ROOF_EXTRAS.find((p) => p.id === 'chimney')!, x0 + (w >> 2), (roofPart ? roofY - roofPart.h : roofY) - 5);
  let rows = c.map((row) => row.join(''));
  while (rows.length > 1 && /^\.*$/.test(rows[rows.length - 1])) rows = rows.slice(0, -1); // leere Zeilen unter dem Fundament abschneiden
  return { rows, w: W, h: rows.length, ground: baseY, recipe: r.key, storeys: n };
}
export { ALL_PARTS, BALCONIES };
