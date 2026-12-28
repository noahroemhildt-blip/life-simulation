/**
 * City Destroy – Stadtgenerator: baut aus Rezepten, Bauteilen und Seed eine lange Stadt in die Welt (Seitenschnitt, 1 px = 1 m).
 * Schichten von unten: Weltboden (WALL) · Grundgestein (STNE) · Erde (CLAY) · Schotter · Straßenoberfläche (Asphalt/Pflaster).
 * Reihenfolge von links nach rechts: Gebäude mit Gehweg-Lücken, Querstraßen (Auto, Laterne), Park, Fluss mit Brücke, Tankstelle, Kirche,
 * Wasserturm, Schornstein, U-Bahn unter einer Querstraße. Gleicher Seed → gleiche Stadt.
 */
import { ELEMENTS as E, ID } from '../sim/elements';
import type { Sim } from '../sim/engine';
import { LEGEND } from './legend';
import { backdrop, interiors, palette, tintOf } from './look';
import { house } from './houses';
import { SPRITES } from './furniture';
import { RECIPES } from './types';
import { assemble, MARGIN, rng, type Prop } from './assemble';
import type { Block } from './collapse';
import { Part, PARK, STREETS, VEHICLES, GAS_STATION, CHURCH, CHIMNEY, WATER_TOWER, bridgeGirder, bridgeCable } from './parts';

export interface CityOptions { /** Gebäude je Typ gewichtet (Standard siehe WEIGHTS) */ weights?: Record<string, number>; river?: boolean; special?: boolean }
const WEIGHTS: Record<string, number> = { altbau: 14, platte: 12, office: 12, glass: 7, warehouse: 9, parking: 8, mall: 8, mixed: 10 };
/** Zeilen von oben: Himmel bis Gelände; unter der Oberfläche: Erdschicht 26 + Fels 6 + Weltboden 3 */
export const LAYER = { wall: 3, rock: 6, soil: 26 };
/** Weltgröße des Stadtmodus (1 px = 1 m) */
export const CITY_W = 1600, CITY_H = 320;
export const cityGround = (H: number) => H - (LAYER.wall + LAYER.rock + LAYER.soil) - 2; // Zeile der Gehweg-Oberfläche

/** Schichtfolge je Zeile: Auffüllung, Sand, Kies, Lehm, Schlacke, Löss, Ton …; darunter Fels */
const SOIL = ['GRVL', 'SAND', 'SAND', 'ASH', 'CLAY', 'CLAY', 'DUST', 'SAND', 'GRVL', 'CLAY', 'CLAY', 'CLAY', 'STNE', 'SAND', 'SAND', 'GRVL', 'CLAY', 'DUST', 'DUST', 'SAND', 'CLAY', 'CLAY', 'ASH', 'GRVL', 'GRVL', 'CLAY'] as const;
const ROCK = ['STNE', 'STNE', 'BASL', 'STNE', 'GRNT', 'GRNT'] as const;
const idOf = (ch: string): number => { const m = LEGEND[ch]; return m && m.fallback ? (ID[m.fallback] ?? 0) : 0; };

export function generateCity(sim: Sim, seed: number = Math.floor(Math.random() * 999999) + 1, opts: CityOptions = {}): { seed: number; ground: number; buildings: number; width: number; blocks: Block[]; props: Prop[] } {
  const { w: W, h: H } = sim;
  sim.clearAll();
  sim.enableCity();
  sim.sandboxCity = false;
  const R = rng(seed * 2654435761), ri = (a: number, b: number) => a + Math.floor(R() * (b - a + 1)), pick = <T,>(a: T[]) => a[Math.floor(R() * a.length)];
  const G = cityGround(H);
  const put = (x: number, y: number, ch: string) => { if (x < 0 || x >= W || y < 0 || y >= H || ch === '.') return; const t = idOf(ch); if (t) { sim.place(y * W + x, t); sim.tint[y * W + x] = tintOf(ch, x, y); } };
  const clear = (x: number, y: number) => { if (x >= 0 && x < W && y >= 0 && y < H) sim.place(y * W + x, 0); };
  const stamp = (p: Part, x0: number, y0: number, mirror = false) => { for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) put(x0 + x, y0 + y, p.rows[y][mirror ? p.w - 1 - x : x]); };

  // Schichten
  for (let x = 0; x < W; x++) {
    for (let y = H - LAYER.wall; y < H; y++) put(x, y, '#'), sim.place(y * W + x, ID.WALL);
    // dünne Schichten; die Grenzen wellen leicht, die Dicken bleiben
    const wave = Math.round(Math.sin(x * 0.021) * 1.2 + Math.sin(x * 0.057 + 2) * 0.8);
    for (let y = G + 2; y < H - LAYER.wall; y++) {
      const rock = y >= H - LAYER.wall - LAYER.rock;
      const list = rock ? ROCK : SOIL, d = rock ? y - (H - LAYER.wall - LAYER.rock) : y - G - 2 + wave + 2;
      sim.place(y * W + x, ID[list[((d % list.length) + list.length) % list.length]]);
    }
    put(x, G + 1, 'R'); put(x, G, 'P');
  }
  // Seitenränder: je 3 px Weltwand über die ganze Höhe
  for (let y = 0; y < H; y++) for (const x of [0, 1, 2, W - 3, W - 2, W - 1]) sim.place(y * W + x, ID.WALL);

  let x = 6, n = 0, sinceStreet = 0, nextStreet = ri(2, 4), count = 0;
  const lo = 6, hi = W - 6;
  const weights = { ...WEIGHTS, ...(opts.weights ?? {}) };
  const pickRecipe = () => { const tot = RECIPES.reduce((a, r) => a + (weights[r.key] ?? 1), 0); let v = R() * tot; for (const r of RECIPES) { v -= weights[r.key] ?? 1; if (v <= 0) return r; } return RECIPES[0]; };
  const blocks: Block[] = [];
  const props: Prop[] = [];
  /** kleines Haus mit Gartenzaun */
  const smallHouse = () => {
    const p = house(R), x0 = x + 2, y0 = G - p.h + 1;
    if (x0 + p.w + 4 > W - 6) return;
    stamp(p, x0, y0);
    for (const q of p.props ?? []) props.push({ name: q.name, x: x0 + q.x, y: y0 + q.y, mirror: false });
    for (const fx of [x, x0 + p.w + 1]) for (let y = G - 2; y < G; y++) put(fx, y, 'j');
    blocks.push({ x0: x0 + 1, x1: x0 + p.w - 1, top: y0 });
    x += p.w + 4; placed++;
  };
  /** Werbetafel auf zwei Masten */
  const billboard = () => {
    const col = pick(['Y', '2', '3', '6']);
    for (let y = G - 14; y < G; y++) { put(x + 2, y, 'J'); put(x + 11, y, 'J'); }
    for (let yy = 0; yy < 7; yy++) for (let xx = 0; xx < 14; xx++) put(x + xx, G - 20 + yy, yy === 0 || yy === 6 || xx === 0 || xx === 13 ? '=' : (xx + yy * 2) % 9 < 4 ? col : '0');
    x += 14;
  };
  /** Dachaufbauten: Antennen, Lüftungsgeräte, Solarmodule – nur auf Flachdächern */
  const rooftop = (x0: number, x1: number, y0: number) => {
    const roofY = (k: number) => { for (let y = y0; y < G; y++) if (sim.type[y * W + k]) return y; return -1; };
    for (let k = x0 + 2; k < x1 - 6; k += ri(6, 11)) {
      const y = roofY(k); if (y < 12 || [1, 2, 3, 4].some((d) => roofY(k + d) !== y)) continue;
      const kind = ri(0, 2);
      if (kind === 0) { const n = ri(4, 9); for (let d = 1; d <= n; d++) put(k, y - d, 'J'); put(k - 1, y - n + 1, '9'); put(k + 1, y - n + 1, '9'); }
      else if (kind === 1) for (let yy = 1; yy <= 2; yy++) for (let d = 0; d < 4; d++) put(k + d, y - yy, yy === 2 && d % 2 ? '=' : 'H');
      else for (let d = 0; d < 4; d++) { put(k + d, y - 1 - (d >> 1), 'v'); if (d === 3) put(k + d, y - 1, '9'); }
    }
  };
  const gap = (w: number) => { // Gehweg-Lücke mit Laterne oder Baum
    if (w >= 5 && R() < 0.6) stamp(PARK.find((p) => p.id === 'tree_s')!, x + (w >> 1) - 1, G - 4);
    else if (w >= 3) stamp(PARK.find((p) => p.id === 'lamp')!, x + (w >> 1), G - 5);
    x += w;
  };
  /** U-Bahn-Kasten unter der Querstraße: Betonhülle, Bahnsteig, Zug mit Fenstern */
  const subway = (x0: number, w: number) => {
    const top = G + 4, h = 10;
    for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) { clear(x0 + xx, top + yy); const edge = yy === 0 || yy === h - 1 || xx === 0 || xx === w - 1; if (edge) put(x0 + xx, top + yy, 'X'); }
    for (let xx = 1; xx < w - 1; xx++) { put(x0 + xx, top + h - 2, 'P'); put(x0 + xx, top + h - 3, 'P'); }
    for (let xx = 3; xx < w - 3; xx++) { put(x0 + xx, top + h - 4, 'V'); put(x0 + xx, top + h - 5, xx % 3 === 0 ? 'V' : 'G'); put(x0 + xx, top + h - 6, 'V'); }
    for (const xx of [w >> 2, w - 1 - (w >> 2)]) for (let yy = 1; yy < h - 1; yy++) put(x0 + xx, top + yy, '#');
  };
  const crossStreet = (withSubway = false) => {
    const st = STREETS[0]; // Fahrbahn 8 px + Bordsteine; Zeile 0 = Gehwegniveau
    for (let k = 0; k < st.w; k++) for (let y = 0; y < 3; y++) clear(x + k, G + y);
    stamp(st, x, G);
    if (R() < 0.7) { const cp = pick(VEHICLES.slice(0, 2)); stamp(cp, x + 4 + ri(0, 1), G - cp.h + 1, R() < 0.5); }
    stamp(PARK.find((p) => p.id === 'lamp')!, x + 1, G - 5);
    if (withSubway) subway(x, st.w);
    x += st.w;
  };

  let placed = 0;
  const special = opts.special !== false;
  const todo: string[] = special ? ['river', 'gas', 'church', 'tower', 'park', 'subway'] : ['park'];
  // Sonderbauten gleichmäßig über die Stadtlänge verteilen
  const marks = todo.map((k, i) => ({ k, at: Math.floor(((i + 0.5 + (R() - 0.5) * 0.5) / todo.length) * (hi - lo)) + lo }));
  while (x < hi - 30) {
    const m = marks.find((q) => q.at <= x);
    if (m) {
      marks.splice(marks.indexOf(m), 1);
      if (m.k === 'park') { // Park: Wiese, Bäume, Bank, Laternen, Teich
        const pw = ri(34, 56); if (x + pw > hi) continue;
        for (let k = 0; k < pw; k++) { sim.place(G * W + x + k, ID.GRAS); }
        const tpl = PARK.filter((p) => p.id.startsWith('tree'));
        for (let k = 3; k < pw - 8; ) { const t = pick(tpl); stamp(t, x + k, G - t.h, R() < 0.5); k += t.w + ri(2, 6); }
        stamp(PARK.find((p) => p.id === 'bench')!, x + (pw >> 1), G - 2); stamp(PARK.find((p) => p.id === 'lamp')!, x + 2, G - 5);
        const pd = PARK.find((p) => p.id === 'pond')!, px = x + pw - pd.w - 3; // Teich: Mulde ausheben, mit Erde auskleiden, Wasser füllen
        for (let yy = 0; yy < 4; yy++) for (let xx = 0; xx < pd.w; xx++) clear(px + xx, G + yy);
        for (let yy = 1; yy < 4; yy++) for (let xx = 0; xx < pd.w; xx++) put(px + xx, G + yy, 'w');
        for (let yy = 1; yy < 5; yy++) for (let xx = -1; xx <= pd.w; xx++) if (!sim.type[(G + yy) * W + px + xx] || E[sim.type[(G + yy) * W + px + xx]].state === 'powder') put(px + xx, G + yy, 'L'); // Wanne gegen Versickern
        x += pw; gap(4); count++; continue;
      }
      if (m.k === 'river') { // Fluss mit Brücke: Mulde über die Spannweite, Wasser unten, Widerlager; die Fahrbahn liegt auf Straßenhöhe (G+1)
        const span = pick([24, 36, 48]), cable = span >= 48, depth = 12, g = bridgeGirder(span, depth), br = cable ? bridgeCable(span, depth) : g, off = br.h - g.h;
        if (x + br.w + 20 > hi) continue;
        const bx = x + 6;
        for (let k = 0; k < br.w + 12; k++) { for (let y = 0; y < 3; y++) clear(x + k, G + y); if (k < 6 || k >= br.w + 6) put(x + k, G + 1, 'a'); }
        for (let yy = 2; yy < g.h; yy++) for (let xx = 3; xx < br.w - 3; xx++) clear(bx + xx, G + yy);
        stamp(br, bx, G - off);
        for (let xx = 0; xx < br.w; xx++) put(bx + xx, G + g.h, 'X'); // Flussbett
        x = bx + br.w + 6; count++; continue;
      }
      const sp = m.k === 'gas' ? GAS_STATION : m.k === 'church' ? CHURCH : m.k === 'tower' ? WATER_TOWER : null;
      if (sp) {
        if (x + sp.w + 12 > hi) continue;
        const gr = sp.ground ?? sp.h - 1, sx = x + 2, sy = G - gr;
        for (let yy = gr + 1; yy < sp.h; yy++) for (let xx = 0; xx < sp.w; xx++) clear(sx + xx, sy + yy); // unterirdische Teile (Tanks) ausheben
        stamp(sp, sx, sy); x += sp.w + 6; gap(4); count++; continue;
      }
      if (m.k === 'subway') { crossStreet(true); sinceStreet = 0; continue; }
    }
    // kleine Häuser in Gruppen, ab und zu eine Werbetafel
    if (R() < 0.3 && x + 70 < hi) { for (let k = ri(2, 3); k > 0; k--) smallHouse(); if (R() < 0.4) billboard(); gap(ri(3, 6)); continue; }
    // Gebäude
    const r = pickRecipe(), b = assemble(r, seed * 131 + n++);
    if (x + b.w > hi) break;
    const y0 = G - b.ground;
    if (y0 < 2) continue;
    // Keller ausheben (Erde im Gebäudegrundriss unter der Straße entfernen), danach Gebäude setzen
    for (let yy = 0; yy < b.h; yy++) for (let xx = 0; xx < b.w; xx++) {
      const ch = b.rows[yy][xx], Y = y0 + yy, X = x + xx;
      if (Y > G && xx >= MARGIN && xx < b.w - MARGIN && Y < H - LAYER.wall - LAYER.rock - 1) clear(X, Y);
      if (ch !== '.') put(X, Y, ch);
    }
    rooftop(x, x + b.w, y0);
    placed++; count++;
    for (const p of b.props) props.push({ name: p.name, x: x + p.x, y: y0 + p.y, mirror: p.mirror });
    blocks.push({ x0: x + MARGIN, x1: x + b.w - MARGIN, top: y0 });
    x += b.w; sinceStreet++;
    if (r.key === 'warehouse' && R() < 0.4 && x + CHIMNEY.w + 20 < hi) { stamp(CHIMNEY, x + 1, G - (CHIMNEY.ground ?? CHIMNEY.h - 1)); x += CHIMNEY.w + 2; }
    if (sinceStreet >= nextStreet) { sinceStreet = 0; nextStreet = ri(2, 4); gap(ri(2, 4)); crossStreet(); gap(ri(2, 4)); }
    else gap(ri(2, 7));
  }
  // brennbar sind nur die Möbel
  for (let i = 0; i < sim.tint.length; i++) sim.tint[i] &= ~0x2000;
  for (const p of props) SPRITES[p.name]?.forEach((row, dy) => [...row].forEach((_, dx) => {
    const i = (p.y + dy) * W + p.x + dx; if (row[dx] !== '.' && sim.type[i]) sim.tint[i] |= 0x2000;
  }));
  sim.pal = palette();
  sim.backdrop = backdrop(sim, G, seed);
  sim.interior = interiors(sim, G, blocks, seed);
  sim.wakeAll();
  return { seed, ground: G, buildings: placed, width: x, blocks, props };
}
