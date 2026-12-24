/**
 * City Destroy – Gebäude aus Typ-Rezept und Bauteilmodellen zusammensetzen (Seitenschnitt, 1 px = 1 m).
 * Reine Funktion von (Rezept, Seed): gleicher Seed gleiches Gebäude. Ergebnis ist ein Zeichenraster plus Lage der Geländeoberfläche.
 */
import { ALL_PARTS, Part, ROOMS, VEHICLES, stairCell, roofFlat, roofGable, roofHall, ROOF_EXTRAS, BALCONIES, SHOPFRONTS } from './parts';
import { Recipe } from './types';

export function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export interface Prop { name: string; x: number; y: number; mirror: boolean }
export interface Building { rows: string[]; w: number; h: number; ground: number; recipe: string; storeys: number; /** Möbel für die hochaufgelöste Darstellung (Weltpixel-Koordinaten) */ props: Prop[] }
export const MARGIN = 3; // Platz für Balkone links und rechts

export function assemble(r: Recipe, seed: number): Building {
  const R = rng(seed * 7919 + r.id), ri = (a: number, b: number) => a + Math.floor(R() * (b - a + 1));
  const w = ri(r.width[0], r.width[1]), n = ri(r.storeys[0], r.storeys[1]);
  const heights = Array.from({ length: n }, (_, s) => (s === 0 ? r.groundH : r.storeyH));
  const roofPart = r.roof === 'gable' ? roofGable(w) : r.roof === 'flat' ? roofFlat(w, r.tank) : r.roof === 'hall' ? roofHall(w) : null;
  const above = (roofPart ? roofPart.h : 0) + (r.plant ? 3 : 0) + (r.antenna ? 6 : 0) + 1;
  const bsmt = r.basement, bH = 5;
  const totalH = above + heights.reduce((a, b) => a + b, 0) + 1 + bsmt * bH + 2; // + Bodenplatte unten
  const W = w + MARGIN * 2, c: string[][] = Array.from({ length: totalH }, () => Array.from({ length: W }, () => '.'));
  const props: Prop[] = [];
  const put = (x: number, y: number, ch: string) => { if (y >= 0 && y < totalH && x >= 0 && x < W) c[y][x] = ch; };
  const stamp = (p: Part, x0: number, y0: number, mirror = false) => { for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const ch = p.rows[y][mirror ? p.w - 1 - x : x]; if (ch !== '.') put(x0 + x, y0 + y, ch); } };
  const x0 = MARGIN, xr = MARGIN + w - 1;
  // Zeilen: floorY[s] = Zeile des Bodens von Geschoss s (die Decke darunter); Decke von s = floorY[s] - heights[s]
  const ground = above + heights.reduce((a, b) => a + b, 0); // Zeile der Erdgeschossdecke-Unterseite = Bodenplatte EG
  const floorY: number[] = []; let y = ground; for (let s = 0; s < n; s++) { floorY.push(y); y -= heights[s]; }
  const topSlab = y; // oberste Decke
  // Ebenen: oberirdische Geschosse (idx 0 = EG) und Untergeschosse (idx −1, −2 …); Boden = Zeile der Decke darunter, Decke = Zeile darüber
  interface Level { floor: number; ceil: number; use: string; idx: number; under: boolean }
  const levels: Level[] = [];
  for (let s = 0; s < n; s++) levels.push({ floor: floorY[s], ceil: floorY[s] - heights[s], use: r.use(s, n), idx: s, under: false });
  for (let b = 1; b <= bsmt; b++) levels.push({ floor: ground + b * bH, ceil: ground + (b - 1) * bH, use: [3, 4, 8].includes(r.id) ? (b === 1 ? 'park' : 'tech') : 'store', idx: -b, under: true });
  const tops = (l: Level) => l.ceil + 1, bots = (l: Level) => l.floor - 1;
  // Decken und Böden
  for (const l of levels) for (const yy of [l.ceil, l.floor]) for (let x = x0; x <= xr; x++) if (c[yy][x] === '.') put(x, yy, l.under ? '#' : r.slab);
  // Außenwände mit Fenstern (oberirdisch: Sturz, 2 px Fenster, Brüstung), Eingang im EG
  for (const l of levels) {
    const top = tops(l), bot = bots(l);
    for (const x of [x0, xr]) {
      for (let yy = top; yy <= bot; yy++) {
        let ch = r.wall;
        if (l.under) ch = '#';
        else if (r.openFacade) ch = yy === bot ? 'A' : '.';
        else if (r.wall === 'C') ch = 'C';
        else if (l.idx === 0 && r.shopGround) ch = yy === top ? r.wall : 'G';
        else if (yy > top && yy < bot) ch = 'G';
        put(x, yy, ch);
      }
      if (l.idx === 0 && !r.openFacade && (x === x0 || r.shopGround)) { put(x, bot, '.'); put(x, bot - 1, '.'); } // Eingang: Tür 2 px
    }
  }
  // Fundament
  for (let x = x0; x <= xr; x++) put(x, ground + bsmt * bH + 1, '#'); // Bodenplatte
  // Kerne (Treppenhaus 8 breit, Aufzug 5 breit) mit 1 px Wänden
  interface Core { l: number; r: number; kind: 'stair' | 'full' }
  const cores: Core[] = [];
  for (const cc of r.cores) {
    const cw = cc.kind === 'stair' ? 8 : 12; let l = Math.round(x0 + cc.at * w - cw / 2); l = Math.max(x0 + 2, Math.min(xr - cw - 1, l));
    if (cores.some((o) => l <= o.r + 3 && l + cw - 1 >= o.l - 3)) continue;
    cores.push({ l, r: l + cw - 1, kind: cc.kind });
  }
  cores.sort((p, q) => p.l - q.l);
  const segs: [number, number][] = []; { let a = x0 + 1; for (const k of cores) { segs.push([a, k.l - 1]); a = k.r + 1; } segs.push([a, xr - 1]); }
  const noWalls = r.id === 5 || r.id === 7 || !!r.openFacade;
  const WEIGHT: Record<string, number> = { office_open16: 4, office_open10: 3, office_boss16: 3, meeting14: 2, reception10: 1, breakroom11: 1, copy8: 1, nook6: 0.6, archive10: 0.7, wc11: 1, lobby14: 2, corridor8: 1 };
  const pickRoom = (opts: Part[]): Part => { const tot = opts.reduce((q, p) => q + (WEIGHT[p.id] ?? 1), 0); let v = R() * tot; for (const p of opts) { v -= WEIGHT[p.id] ?? 1; if (v <= 0) return p; } return opts[0]; };
  const wallCh = r.bearing ?? 'y';
  const wallH = new Set<number>(); // Spalten tragender/trennender Wände (für Stützen-Überspringen)
  for (const l of levels) {
    const top = tops(l), bot = bots(l), use = l.use;
    for (const [a, b] of segs) {
      if (b - a + 1 < 4) continue;
      if (use === 'park') { // Garage: Fahrzeuge in Parkbuchten
        for (let x = a + 1; ; ) { const vid = R() < 0.3 ? 'van' : 'car', cp = VEHICLES.find((p) => p.id === vid)!; if (x + cp.w > b + 1) break; if (R() < 0.8) stamp(cp, x, bot - cp.h + 1, R() < 0.5); x += cp.w + 2; }
        continue;
      }
      // Räume nebeneinander aus Vorlagen wählen (nie dieselbe zweimal hintereinander), Rest gleichmäßig verteilen
      const opts = ROOMS.filter((p) => p.use === use); if (!opts.length) continue;
      const list: { t: Part; W: number }[] = []; let rest = b - a + 1, last = '';
      for (;;) {
        const fit = opts.filter((p) => p.w <= rest); if (!fit.length) break;
        const alt = fit.filter((p) => p.id !== last); const t = pickRoom(alt.length ? alt : fit);
        list.push({ t, W: t.w }); last = t.id; rest -= t.w + 1;
      }
      if (!list.length) continue;
      let extra = rest + 1; for (let i = 0; extra > 0; i = (i + 1) % list.length, extra--) list[i].W++;
      let x = a;
      list.forEach((rm, i) => {
        const slack = rm.W - rm.t.w, off = slack > 0 ? Math.floor(R() * (slack + 1)) : 0;
        const stackN = Math.floor((bot - top + 1) / rm.t.h), mir = R() < 0.5;
        for (let k = 0; k < Math.max(1, Math.min(stackN, use === 'store' ? 3 : 1)); k++) {
          const ty = bot - rm.t.h + 1 - k * rm.t.h; stamp(rm.t, x + off, ty, mir);
          for (const p of rm.t.props ?? []) props.push({ name: p.name, x: mir ? x + off + rm.t.w - p.x - p.rows[0].length : x + off + p.x, y: ty + p.y, mirror: mir });
        }
        x += rm.W;
        if (i < list.length - 1 && !noWalls) { // Trennwand 1 px mit Tür (2 px)
          const door = R() < 0.9;
          for (let yy = top; yy <= bot; yy++) put(x, yy, door && yy >= bot - 1 ? '.' : wallCh);
          wallH.add(x);
        }
        x += 1;
      });
    }
    // Stützen im Raster (Skelettbau)
    if (r.grid) for (let x = x0 + r.grid; x < xr - 1; x += r.grid) { if (cores.some((k) => x >= k.l - 1 && x <= k.r + 1)) continue; for (let yy = top; yy <= bot; yy++) put(x, yy, l.under ? '#' : r.column); }
    // Kerne zeichnen
    for (const k of cores) {
      const lastStorey = !l.under && l.idx === n - 1;
      for (let yy = top; yy <= bot; yy++) { put(k.l, yy, '#'); put(k.l + 7, yy, '#'); if (k.kind === 'full') put(k.l + 11, yy, '#'); for (let x = k.l + 1; x < (k.kind === 'full' ? k.l + 11 : k.l + 7); x++) if (x !== k.l + 7) put(x, yy, '.'); }
      // Treppe: Lauf steigt rechts bzw. links (jedes Geschoss gespiegelt), Öffnung in der Decke über dem Lauf, Podest am Kopf
      const rise = ((l.idx % 2) + 2) % 2 === 0 ? 'r' : 'l', cell = stairCell(rise, r.stair === 'wood' ? 'T' : '#');
      stamp(cell, k.l, l.ceil); // Zeile 0 = Deckenzeile (Öffnung wird gleich ausgeschnitten)
      if (!lastStorey) for (let u = rise === 'r' ? 1 : 3; u <= (rise === 'r' ? 4 : 6); u++) put(k.l + u, l.ceil, '.');
      else for (let u = 1; u <= 6; u++) put(k.l + u, l.ceil, r.slab);
      put(k.l, bot, 'd'); put(k.l, bot - 1, 'd'); // Brandschutztür zum Geschoss
      if (k.kind === 'full') { // Aufzugsschacht k.l+8..k.l+10 mit Seil, Stahltür, Kabine im EG
        for (let yy = top; yy <= bot; yy++) put(k.l + 9, yy, 'Z');
        if (!lastStorey) { for (let x = k.l + 8; x <= k.l + 10; x++) put(x, l.ceil, x === k.l + 9 ? 'Z' : '.'); }
        put(k.l + 11, bot, 'd'); put(k.l + 11, bot - 1, 'd');
        if (l.idx === 0) { for (let x = k.l + 8; x <= k.l + 10; x++) put(x, bot - 1, 'A'); put(k.l + 8, bot, 'A'); put(k.l + 10, bot, 'A'); }
      }
    }
    if (r.outrigger && !l.under && l.idx > 0 && l.idx % r.outrigger === 0) for (let x = x0 + 1; x < xr; x++) put(x, top, 'S');
  }
  // Atrium im Kaufhaus: 8 px breite Deckenöffnung in der Mitte
  if (r.id === 7) for (let s = 1; s <= n; s++) { const yy = s < n ? floorY[s] : topSlab; const m = x0 + (w >> 1) - 4; for (let x = m; x < m + 8; x++) put(x, yy - 0, s === n ? 'G' : '.'); }
  // Balkone
  if (r.balconies) for (let s = 1; s < n; s += 2) { const yy = floorY[s] - 0 - 1; put(x0 - 1, yy, '#'); put(x0 - 2, yy, '#'); put(x0 - 3, yy - 1, 'J'); put(x0 - 3, yy, '#'); put(xr + 1, yy, '#'); put(xr + 2, yy, '#'); put(xr + 3, yy - 1, 'J'); put(xr + 3, yy, '#'); }
  // Dach
  const roofY = topSlab - 1;
  if (roofPart) stamp(roofPart, x0, roofY - roofPart.h + 1);
  const ry = r.roof === 'flat' ? roofY - 1 : roofY - (roofPart ? roofPart.h : 0); // Flachdach: Aufbauten stehen direkt auf der Dachhaut
  if (r.plant) stamp(ROOF_EXTRAS.find((p) => p.id === 'plant_box')!, x0 + (r.tank ? 10 : 2), ry - 2);
  if (r.antenna) stamp(ROOF_EXTRAS.find((p) => p.id === 'antenna')!, x0 + (w >> 1), ry - 5);
  if (r.roof === 'gable' && w > 12) stamp(ROOF_EXTRAS.find((p) => p.id === 'chimney')!, x0 + (w >> 2), (roofPart ? roofY - roofPart.h : roofY) - 5);
  let rows = c.map((row) => row.join(''));
  while (rows.length > 1 && /^\.*$/.test(rows[rows.length - 1])) rows = rows.slice(0, -1); // leere Zeilen unter dem Fundament abschneiden
  return { rows, w: W, h: rows.length, ground, recipe: r.key, storeys: n, props };
}
export { ALL_PARTS, BALCONIES };
