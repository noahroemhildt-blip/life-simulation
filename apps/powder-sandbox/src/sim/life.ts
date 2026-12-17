/**
 * Leben (Neufassung): Bäume aus Bauplänen (fünf Arten), Gras mit Blumen, Weizen und Dorfbewohner mit einfacher Zufalls-KI.
 *
 * Bäume: Ein Baumsamen (TREE) auf Erdboden erzeugt einen Bauplan (Liste von Zellen mit Reihenfolge) und wächst Zelle für Zelle von unten nach oben:
 * Stamm mit Verjüngung und Wurzelanlauf, Äste mit Dicke, Krone aus Laub (LEAF). Arten: Eiche (dick, breite Krone), Kiefer (Kegel mit Quirl-Ästen),
 * Birke (schlank, helle Rinde), Zypresse (schmal), Strauch (kein Stamm). Trockenheit macht Bäume kleiner. Laub stirbt, wenn kein Holz mehr in der Nähe ist
 * (gefällte Bäume), ein Stamm ohne Bodenkontakt bricht beim Fällen zusammen.
 *
 * Dorfbewohner: kein Pfadfinden. Jeder Bewohner ist ein kleiner Agent (3 Pixel hoch, Füße/Körper/Kopf), der alle 4 Schritte einmal handelt:
 * fallen, zufällig laufen (Richtung selten wechseln, bis 2 Pixel Stufen steigen, sonst umdrehen), in Reichweite Holz abbauen (1 Holz = 6 Blöcke),
 * Weizen ernten und neu säen, auf nassem Pulver Weizensamen setzen, Wasser aufnehmen und auf trockenem Sand ausleeren, selten in ein leeres Bett legen
 * (20–60 s), und mit genug Blöcken ein Haus bauen (Plattform, Wände mit Türen auf beiden Seiten, Dach, Bett). Wasser, Weizen, Türen, Betten und andere Bewohner
 * sind passierbar; im Wasser gehen sie nur einen Pixel tief. Bewohner sind Pixel vom Typ VILG, die jeden Zyklus gelöscht und neu gesetzt werden
 * (nur auf leeren Zellen), so verdrängen sie nichts. Gespeichert werden nur die Pixel; beim Laden entstehen Agenten wieder (ohne Inventar).
 */
import type { Sim } from './engine';
import { STATE, S_GAS, S_LIQUID, S_POWDER, S_SOLID, rnd } from './engine';
import { ID } from './elements';

// ───────────────────────────── Bäume ─────────────────────────────
export interface TreeJob { cells: number[]; kinds: Uint8Array; shades: Uint8Array; pos: number; temp: number }
const K_WOOD = 0, K_LEAF = 1, K_BIRCH = 2;
export const MAX_TREES = 20;
const R = (a: number, b: number) => a + rnd() * (b - a);

/** Kleiner Zeichner: sammelt Zellen eines Baums (Holz überschreibt Laub), Reihenfolge `o` bestimmt die Wachstumsfolge */
class Plan {
  m = new Map<number, { x: number; y: number; k: number; o: number; s: number }>();
  constructor(readonly w: number, readonly h: number) {}
  put(x: number, y: number, k: number, o: number, s = 0) {
    x = Math.round(x); y = Math.round(y);
    if (x < 1 || y < 1 || x >= this.w - 1 || y >= this.h - 1) return;
    const key = y * this.w + x, e = this.m.get(key);
    if (e) { if (e.k !== K_LEAF) return; if (k === K_LEAF) { e.o = Math.min(e.o, o); return; } }
    this.m.set(key, { x, y, k, o, s });
  }
  /** Laub in einer unregelmäßigen Ellipse */
  blob(cx: number, cy: number, rx: number, ry: number, o: number, dens: number, shade: [number, number]) {
    for (let dy = -Math.ceil(ry); dy <= Math.ceil(ry); dy++) for (let dx = -Math.ceil(rx); dx <= Math.ceil(rx); dx++) {
      const d = (dx * dx) / (rx * rx + 0.01) + (dy * dy) / (ry * ry + 0.01);
      if (d > 1 + (rnd() - 0.5) * 0.35 || rnd() > dens) continue;
      this.put(cx + dx, cy + dy, K_LEAF, o + Math.abs(dy) * 0.4 + rnd() * 3, shade[0] + rnd() * (shade[1] - shade[0]));
    }
  }
  /** Ast von (sx, sy) mit Winkel (rad, 0 = waagerecht nach rechts, positiv = aufwärts), Länge, Dicke; Laub am Ende und entlang */
  branch(sx: number, sy: number, ang: number, len: number, th: number, o0: number, kind: number, curve: number, leafR: number, shade: [number, number], leafDens: number) {
    let x = sx, y = sy, a = ang;
    for (let i = 0; i <= len; i++) {
      x += Math.cos(a); y -= Math.sin(a); a += curve;
      const t = th * (1 - (i / len) * 0.7), o = o0 + i * 0.7;
      this.put(x, y, kind, o);
      if (t > 1.5) this.put(x, y + 1, kind, o);
      if (t > 2.5) this.put(x + (Math.cos(a) > 0 ? -1 : 1), y, kind, o);
      if (leafR > 0 && i > len * 0.35 && i % 3 === 0) this.blob(x, y, leafR * 0.55, leafR * 0.45, o + 4, leafDens, shade);
    }
    if (leafR > 0) this.blob(x, y, leafR, leafR * 0.8, o0 + len * 0.7 + 4, leafDens, shade);
  }
  /** Stammzeile: Breite wv, Mitte cx */
  row(cx: number, y: number, wv: number, kind: number, o: number) {
    const x0 = cx - Math.floor((wv - 1) / 2);
    for (let k = 0; k < wv; k++) this.put(x0 + k, y, kind, o);
  }
}

export type Species = 'oak' | 'pine' | 'birch' | 'cypress' | 'shrub';

function chooseSpecies(moist: boolean): Species {
  const r = rnd();
  if (moist) return r < 0.4 ? 'oak' : r < 0.7 ? 'birch' : r < 0.85 ? 'pine' : r < 0.9 ? 'cypress' : 'shrub';
  return r < 0.3 ? 'pine' : r < 0.5 ? 'oak' : r < 0.6 ? 'birch' : r < 0.8 ? 'cypress' : 'shrub';
}

/** Bauplan für einen Baum, dessen Fuß in Zelle (bx, by) steht (by = unterste Stammzeile). `dry`: trocken → kleiner */
export function planTree(w: number, h: number, bx: number, by: number, sp: Species, dry: boolean): { cells: number[]; kinds: Uint8Array; shades: Uint8Array } {
  const P = new Plan(w, h), sc = dry ? 0.75 : 1;
  const trunk = (H: number, wb: number, wtop: number, lean: number, kind: number, upto: number, flare = true) => {
    const ph = rnd() * 6.28;
    for (let t = 0; t <= H * upto; t++) {
      const f = t / H, wv = Math.max(wtop, Math.round(wb - (wb - wtop) * Math.min(1, f / Math.max(0.2, upto)))) + (flare && wb >= 3 && t < 2 ? 2 - t : 0);
      const ox = lean * Math.pow(f, 1.6) + Math.sin(f * 5 + ph) * 0.8;
      P.row(bx + ox, by - t, wv, kind, t);
    }
    return (t: number) => bx + lean * Math.pow(t / H, 1.6) + Math.sin((t / H) * 5 + ph) * 0.8;
  };
  if (sp === 'oak') {
    const H = Math.round(R(22, 36) * sc), wb = 3 + Math.floor(H / 9), lean = R(-2, 2), cx = trunk(H, wb, 2, lean, K_WOOD, 0.8);
    const n = 3 + ((rnd() * 3) | 0), cr = H * 0.34;
    for (let k = 0; k < n; k++) {
      const t = H * R(0.36, 0.7), side = k % 2 ? 1 : -1, ang = side > 0 ? R(0.35, 0.95) : Math.PI - R(0.35, 0.95), len = H * R(0.3, 0.5);
      P.branch(cx(t), by - t, ang, len, wb >= 5 ? 3 : 2, t, K_WOOD, side * -R(0, 0.03), cr * 0.55, [100, 175], 0.85);
    }
    P.blob(cx(H * 0.78), by - H * 0.8, cr * 1.25, cr * 0.85, H * 0.5, 0.9, [105, 185]);
    P.blob(cx(H * 0.6), by - H * 0.62, cr, cr * 0.6, H * 0.4, 0.8, [90, 170]);
  } else if (sp === 'pine') {
    const H = Math.round(R(26, 44) * sc), wb = H > 38 ? 4 : 3, cx = trunk(H, wb, 1, R(-1, 1), K_WOOD, 0.97), Lmax = H * 0.26, t0 = H * 0.18;
    for (let t = t0; t <= H; t += 2) {
      const len = Math.max(1, Math.round(Lmax * (1 - (t - t0) / (H - t0 + 1))));
      for (const side of [-1, 1]) for (let i = 1; i <= len; i++) {
        const x = cx(t) + side * i, y = by - t + Math.round(i * 0.35);
        if (i < 2) P.put(x, y, K_WOOD, t + i * 0.5); else { P.put(x, y, K_LEAF, t + i * 0.5 + 3, R(30, 85)); P.put(x, y + 1, K_LEAF, t + i * 0.5 + 4, R(30, 85)); if (i > 2 && rnd() < 0.5) P.put(x, y - 1, K_LEAF, t + i * 0.5 + 4, R(30, 85)); }
      }
    }
    P.blob(cx(H), by - H - 1, 1.2, 2.4, H + 3, 1, [30, 80]);
  } else if (sp === 'birch') {
    const H = Math.round(R(18, 30) * sc), lean = R(-3, 3), cx = trunk(H, 2, 1, lean, K_BIRCH, 0.92, false), n = 5 + ((rnd() * 3) | 0);
    for (let k = 0; k < n; k++) {
      const t = H * R(0.4, 0.88), side = k % 2 ? 1 : -1, ang = side > 0 ? R(0.7, 1.15) : Math.PI - R(0.7, 1.15);
      P.branch(cx(t), by - t, ang, H * R(0.16, 0.3), 1, t, K_BIRCH, 0, 3.4, [150, 235], 0.7);
    }
    P.blob(cx(H * 0.85), by - H * 0.88, H * 0.22, H * 0.3, H * 0.6, 0.55, [150, 235]);
  } else if (sp === 'cypress') {
    const H = Math.round(R(22, 34) * sc), cx = trunk(H, 3, 1, R(-1, 1), K_WOOD, 0.4);
    P.blob(cx(H * 0.4), by - H * 0.62, H * 0.14 + 1, H * 0.46, H * 0.3, 0.9, [35, 95]);
  } else {
    const H = Math.round(R(5, 9) * sc);
    P.put(bx, by, K_WOOD, 0); P.put(bx, by - 1, K_WOOD, 1);
    P.blob(bx, by - H * 0.45, H * 0.75, H * 0.5, 3, 0.85, [95, 160]);
  }
  const list = [...P.m.entries()].sort((a, b) => a[1].o - b[1].o);
  return { cells: list.map((e) => e[0]), kinds: Uint8Array.from(list.map((e) => e[1].k)), shades: Uint8Array.from(list.map((e) => e[1].s)) };
}

const isGroundType = (t: number) => t !== 0 && ((STATE[t] === S_POWDER && t !== ID.TREE && t !== ID.WSED) || t === ID.STNE);

/** Wasser oder nasses Pulver in der Nähe (Radius r) */
function moistNear(sim: Sim, x: number, y: number, r: number) {
  const { w, h, type, wet } = sim;
  for (let dy = -r; dy <= r; dy++) { const yy = y + dy; if (yy < 0 || yy >= h) continue; for (let dx = -r; dx <= r; dx++) { const xx = x + dx; if (xx < 0 || xx >= w) continue; const j = yy * w + xx, tj = type[j]; if (tj === ID.WATR || tj === ID.SLTW || wet[j] > 20) return true; } }
  return false;
}
/** Wurzeln erreichen Wasser oder nassen Boden bis 14 Pixel tief */
function rootsReach(sim: Sim, x: number, y: number) {
  const { w, h, type, wet } = sim;
  for (let k = 1; k <= 14; k++) {
    const yy = y + k; if (yy >= h) return false;
    const j = yy * w + x, tj = type[j];
    if (tj === ID.WATR || tj === ID.SLTW || wet[j] > 20) return true;
    if (!(tj && (STATE[tj] === S_POWDER || tj === ID.STNE || tj === ID.GRAS || tj === ID.WHET))) return false;
  }
  return false;
}

const WOODY = (t: number) => t === ID.WOOD || t === ID.BWOD || t === ID.TBUD;
const KIND_ID = [() => ID.WOOD, () => ID.LEAF, () => ID.BWOD];

/** Wachstum aller Bäume: je Aufruf einige Zellen; Zellen, die belegt sind, werden übersprungen */
export function growTrees(sim: Sim) {
  const jobs = sim.trees;
  if (!jobs.length || (sim.frame & 1)) return;
  const { type } = sim;
  for (let n = jobs.length - 1; n >= 0; n--) {
    const J = jobs[n];
    for (let k = 0; k < 3 && J.pos < J.cells.length; k++, J.pos++) {
      const c = J.cells[J.pos], t = type[c];
      if (t !== 0 && STATE[t] !== S_GAS) continue;
      const id = KIND_ID[J.kinds[J.pos]]();
      sim.place(c, id, J.temp); sim.moved[c] = sim.frame;
      if (id === ID.LEAF) sim.shade[c] = J.shades[J.pos];
    }
    if (J.pos >= J.cells.length) jobs.splice(n, 1);
  }
}

/** Samen keimt: Platz nach oben prüfen, Art wählen, Plan anlegen */
function sprout(sim: Sim, i: number, x: number, y: number) {
  const { w, h, type } = sim;
  if (sim.trees.length >= MAX_TREES || y < 12) return;
  for (let k = 1; k <= 8; k++) if (type[i - k * w] && STATE[type[i - k * w]] !== S_GAS) return;
  const moist = moistNear(sim, x, y, 6), sp = chooseSpecies(moist);
  const plan = planTree(w, h, x, y, sp, !moist);
  if (plan.cells.length < 3) return;
  type[i] = 0; sim.chg[sim.chk(i)] = 1;
  sim.trees.push({ ...plan, pos: 0, temp: sim.temp[i] });
}

const COLLAPSE = false;
/** Gelbe Vorstufe des Weizens: ca. 30 s bei 60 Schritten/s */
export const YEL_FRAMES = 1800;
/** Zusammenbruch: nach dem Fällen prüfen, ob das Holz/Laub über (start) noch Bodenkontakt hat; sonst fällt es als Pflanzenschutt */
export function collapseIfUnsupported(sim: Sim, start: number) {
  if (!COLLAPSE) return; // Bäume fallen nicht zusammen (nichts im Lebenssystem zerfällt)
  const { w, h, type } = sim, seen = new Set<number>(), stack = [start];
  const woodish = (t: number) => WOODY(t) || t === ID.LEAF;
  if (!woodish(type[start])) return;
  seen.add(start);
  while (stack.length) {
    const c = stack.pop()!, x = c % w, y = (c / w) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx, tj = type[j];
      if (woodish(tj)) { if (!seen.has(j)) { seen.add(j); if (seen.size > 2500) return; stack.push(j); } }
      else if (dy === 1 && dx === 0 && tj && STATE[tj] !== S_GAS && STATE[tj] !== S_LIQUID && tj !== ID.GRAS) return; // steht auf Boden/Bauwerk
    }
  }
  for (const c of seen) { if (type[c] === ID.LEAF) { type[c] = 0; sim.chg[sim.chk(c)] = 1; } else { sim.place(c, ID.DUST, sim.temp[c]); sim.moved[c] = sim.frame; } } // kein Biogas-Pfad: Laub verschwindet, Holz fällt als Staub
}

// ───────────────────────────── Gras, Weizen, Laub ─────────────────────────────
/** Abgestorbenes Leben verschwindet einfach (verrottet nicht über die Biogas-Kette) */
function vanish(_sim: Sim, _i: number) { /* nichts im Lebenssystem stirbt oder verrottet von selbst */ }

export function lifeStep2(sim: Sim, i: number, x: number, y: number, t: number) {
  const { w, h, type } = sim;
  if (t === ID.TREE) {
    if (rnd() > 0.02 || y + 1 >= h || !isGroundType(type[i + w])) return;
    sprout(sim, i, x, y); return;
  }
  if (t === ID.LEAF) {
    return;
    for (let dy = -8; dy <= 8; dy += 2) for (let dx = -8; dx <= 8; dx += 2) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < w && yy < h && WOODY(type[yy * w + xx])) return; }
    if (rnd() < 0.3) vanish(sim, i);
    return;
  }
  if (t === ID.GRAS) {
    if (rnd() > 0.012) return;
    const below = y + 1 < h ? type[i + w] : 0;
    if (!(isGroundType(below) || below === ID.GRAS)) { if (rnd() < 0.2) vanish(sim, i); return; }
    if (!(moistNear(sim, x, y, 4) || rootsReach(sim, x, y))) { if (rnd() < 0.08) vanish(sim, i); return; }
    const dx = ((rnd() * 3) | 0) - 1, dy = rnd() < 0.3 ? -1 : 0, nx = x + dx, ny = y + dy;
    if ((!dx && !dy) || nx < 1 || ny < 1 || nx >= w - 1 || ny + 1 >= h) return;
    const j = ny * w + nx;
    if (type[j]) return;
    if (isGroundType(type[j + w])) { sim.place(j, ID.GRAS, sim.temp[i]); sim.ctype[j] = 1 + ((rnd() * 3) | 0); }
    else if (type[j + w] === ID.GRAS && sim.ctype[j + w] > 1) { sim.place(j, ID.GRAS, sim.temp[i]); sim.ctype[j] = sim.ctype[j + w] - 1; }
    else return;
    sim.moved[j] = sim.frame;
    return;
  }
  if (t === ID.WSED) {
    if (rnd() > 0.004) return;
    if (y + 1 >= h || !isGroundType(type[i + w]) || !(sim.wet[i + w] > 20 || moistNear(sim, x, y, 2))) return;
    sim.place(i, ID.WHET, sim.temp[i]); sim.ctype[i] = 3 + ((rnd() * 5) | 0); sim.moved[i] = sim.frame;
    return;
  }
  if (t === ID.WHET) {
    if (rnd() > 0.006) return;
    if (!(rootsReach(sim, x, y) || moistNear(sim, x, y, 3))) { if (rnd() < 0.08) vanish(sim, i); return; }
    const up = y > 0 ? type[i - w] : 1;
    if (sim.ctype[i] > 0 && up === 0) { const j = i - w; sim.place(j, ID.WHET, sim.temp[i]); sim.ctype[j] = sim.ctype[i] - 1; sim.ctype[i] = 0; sim.moved[j] = sim.frame; return; }
    if (up === ID.WRIP || up === ID.WYEL) { sim.change(i, 'WYEL'); sim.ctype[i] = YEL_FRAMES; return; }
    if (sim.ctype[i] === 0 && up !== ID.WHET && rnd() < 0.03) { sim.change(i, 'WYEL'); sim.ctype[i] = YEL_FRAMES; }
    return;
  }
  if (t === ID.WYEL) { if (--sim.ctype[i] <= 0) sim.change(i, 'WRIP'); return; } // gelbe Vorstufe, danach erntbar
  if (t === ID.WRIP) {
    if (rnd() > 0.02) return;
    if (y + 1 < h) { const b = type[i + w]; if (!(isGroundType(b) || b === ID.WHET || b === ID.WRIP || b === ID.GRAS)) vanish(sim, i); }
  }
}

// ───────────────────────────── Dorfbewohner ─────────────────────────────
export interface Villager {
  x: number; y: number; dir: number; inv: number; water: boolean; sleep: number; bed: number;
  plan: { cx: number; blocks: { c: number; id: number }[]; i: number } | null; drawn: number[]; idle: number; ticks: number;
}
export const MAX_VILLAGERS = 30, WOOD_BLOCKS = 6, VTICK = 4;
const HOUSE_ID = () => [ID.PLNK, ID.HWAL, ID.HROF, ID.HBED, ID.HDOR];

export function spawnVillager(sim: Sim, i: number) {
  const x = i % sim.w, y = (i / sim.w) | 0;
  if (sim.villagers.length >= MAX_VILLAGERS || x < 2 || x >= sim.w - 2 || y < 4) return;
  for (const v of sim.villagers) if (Math.abs(v.x - x) < 3 && Math.abs(v.y - y) < 4) return;
  sim.villagers.push({ x, y, dir: rnd() < 0.5 ? -1 : 1, inv: 0, water: false, sleep: 0, bed: -1, plan: null, drawn: [], idle: 0, ticks: 0 });
}
/** Nach dem Laden: aus den gespeicherten VILG-Pixeln (Fußpixel ctype 0) wieder Agenten machen, Pixel löschen (werden neu gezeichnet) */
export function rebuildVillagers(sim: Sim) {
  sim.villagers = []; sim.trees = []; sim.vstack = [];
  const { type, ctype } = sim;
  for (let i = 0; i < type.length; i++) if (type[i] === ID.VILG) { if (ctype[i] === 0) spawnVillager(sim, i); type[i] = 0; }
}

const passable = (t: number) => t === 0 || (STATE[t] === S_GAS && t !== ID.FIRE) || t === ID.WATR || t === ID.SLTW || t === ID.WHET || t === ID.WYEL || t === ID.WRIP || t === ID.HDOR || t === ID.HBED || t === ID.VILG;
const supports = (t: number) => t !== 0 && (STATE[t] === S_SOLID || STATE[t] === S_POWDER || t === ID.LAVA || STATE[t] === S_LIQUID) && !passable(t) || t === ID.GRAS;
const isWater = (t: number) => t === ID.WATR || t === ID.SLTW;

export function villagerStep(sim: Sim) {
  const vs = sim.villagers;
  if (!vs.length || sim.frame % VTICK) return;
  const { w, h, type } = sim;
  // 1) eigene Pixel löschen
  const stack = sim.vstack;
  while (stack.length) { const e = stack.pop()!; if (type[e.c] !== ID.VILG) continue; type[e.c] = e.t; sim.ctype[e.c] = e.ct; sim.life[e.c] = e.l; sim.shade[e.c] = e.s; sim.wet[e.c] = e.wt; sim.temp[e.c] = e.tp; sim.chg[sim.chk(e.c)] = 1; }
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? ID.WALL : type[y * w + x]);
  const free = (x: number, y: number) => passable(at(x, y));
  const canStand = (x: number, y: number) => free(x, y) && free(x, y - 1) && free(x, y - 2);
  const supported = (x: number, y: number) => {
    const b = at(x, y + 1), f = at(x, y);
    if (supports(b)) return true;
    return isWater(f) && !isWater(at(x, y - 1)); // höchstens 1 Pixel im Wasser
  };
  for (let n = vs.length - 1; n >= 0; n--) {
    const v = vs[n];
    v.ticks++;
    // Tod: Feuer/Lava in der Nähe, zu heiß/kalt, eingemauert
    let dead = false;
    for (let dy = -2; dy <= 1 && !dead; dy++) for (let dx = -1; dx <= 1; dx++) { const t = at(v.x + dx, v.y + dy); if (t === ID.FIRE || t === ID.LAVA) { dead = true; break; } }
    if (!dead) { const tc = (v.y - 1) * w + v.x; if (tc >= 0 && tc < type.length && (sim.temp[tc] > 90 || sim.temp[tc] < -40)) dead = true; }
    if (!dead && v.sleep <= 0 && !canStand(v.x, v.y)) { // verschüttet: nach oben ausweichen, sonst sterben
      let ok = false; for (let k = 1; k <= 3 && !ok; k++) if (canStand(v.x, v.y - k)) { v.y -= k; ok = true; }
      if (!ok) dead = true;
    }
    if (dead) { if (v.bed >= 0 && type[v.bed] === ID.HBED) sim.ctype[v.bed] = 0; vs.splice(n, 1); continue; }
    if (v.sleep > 0) { // schlafen
      if (--v.sleep <= 0) { if (v.bed >= 0 && type[v.bed] === ID.HBED) sim.ctype[v.bed] = 0; v.bed = -1; }
      continue;
    }
    // Schwerkraft
    if (!supported(v.x, v.y)) { if (canStand(v.x, v.y + 1)) v.y++; continue; }
    // Wasser ausleeren / Weizen / Holz / Wasser aufnehmen / Bett (Fenster dx −4..4, dy −4..1)
    let acted = false;
    const reachScan = (pred: (t: number, c: number) => boolean, dx0 = -4, dx1 = 4, dy0 = -4, dy1 = 1) => {
      let best = -1, bd = 1e9;
      for (let dy = dy0; dy <= dy1; dy++) for (let dx = dx0; dx <= dx1; dx++) {
        const xx = v.x + dx, yy = v.y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const c = yy * w + xx; if (pred(type[c], c)) { const d = Math.abs(dx) + Math.abs(dy); if (d < bd) { bd = d; best = c; } }
      }
      return best;
    };
    const ownCol = (c: number) => c % w === v.x && ((c / w) | 0) >= v.y - 2 && ((c / w) | 0) <= v.y; // eigene Zellen nie bebauen
    if (v.water) {
      const c = reachScan((t, c) => t === ID.SAND && sim.wet[c] <= 5 && c - w >= 0 && type[c - w] === 0 && !ownCol(c - w));
      if (c >= 0 && rnd() < 0.6) { sim.place(c - w, ID.WATR, 22); sim.moved[c - w] = sim.frame; v.water = false; acted = true; }
    }
    if (!acted && !v.plan) {
      const rip = reachScan((t) => t === ID.WRIP);
      if (rip >= 0 && rnd() < 0.5) {
        const below = rip + w < type.length ? type[rip + w] : 0;
        type[rip] = 0; sim.chg[sim.chk(rip)] = 1;
        if (isGroundType(below) && rnd() < 0.8) sim.place(rip, ID.WSED, 22); // neu säen
        acted = true;
      }
    }
    if (!acted && !v.plan && v.inv < 120) {
      const wd = reachScan((t) => t === ID.WOOD || t === ID.BWOD || t === ID.LEAF);
      if (wd >= 0 && rnd() < 0.5) {
        const leaf = type[wd] === ID.LEAF; type[wd] = 0; sim.chg[sim.chk(wd)] = 1;
        if (leaf) v.inv += 1; // Laub gibt 1 Block, Holz 6
        else { v.inv += WOOD_BLOCKS; collapseIfUnsupported(sim, wd - w); for (const o of [wd - 1, wd + 1]) collapseIfUnsupported(sim, o); }
        acted = true;
      }
    }
    if (!acted && !v.plan && rnd() < 0.15) { // Weizen säen auf nassem Pulver
      const crowd = reachScan((t) => t === ID.WSED || t === ID.WHET || t === ID.WYEL || t === ID.WRIP, -3, 3, -4, 0);
      if (crowd < 0) {
        const g = reachScan((t, c) => isGroundType(t) && STATE[t] === S_POWDER && sim.wet[c] > 20 && c - w >= 0 && type[c - w] === 0 && !ownCol(c - w), -4, 4, -1, 2);
        if (g >= 0) { sim.place(g - w, ID.WSED, 22); sim.moved[g - w] = sim.frame; acted = true; }
      }
    }
    if (!acted && !v.water && !v.plan && rnd() < 0.05) { // Wasser aufnehmen
      const wc = reachScan((t) => isWater(t), -1, 1, -2, 1);
      if (wc >= 0) { type[wc] = 0; sim.chg[sim.chk(wc)] = 1; v.water = true; acted = true; }
    }
    if (!acted && !v.plan && rnd() < 0.03) { // leeres Bett
      const bc = reachScan((t, c) => t === ID.HBED && sim.ctype[c] === 0, -2, 2, -1, 1);
      if (bc >= 0) {
        // linkes Bettpixel wählen
        let c0 = bc; if (type[c0 - 1] === ID.HBED) c0--;
        v.bed = c0; sim.ctype[c0] = 1; v.sleep = Math.round((20 + rnd() * 40) * 60 / VTICK); v.x = c0 % w; v.y = (c0 / w) | 0; continue;
      }
    }
    // Bauen
    if (v.plan) {
      const P = v.plan;
      if (Math.abs(v.x - P.cx) > 2) { walk(v, P.cx > v.x ? 1 : -1, canStand, supported, at, true); continue; }
      const b = P.blocks[P.i];
      if (!b) { v.plan = null; continue; }
      const tt = type[b.c], bx = b.c % w, by = (b.c / w) | 0, own = bx === v.x && by >= v.y - 2 && by <= v.y, soft = b.id === ID.HDOR || b.id === ID.HBED;
      if (Math.abs(bx - v.x) > 9 || by < v.y - 10 || by > v.y + 3) { walk(v, bx > v.x ? 1 : -1, canStand, supported, at, true); continue; }
      if (tt === 0 || (STATE[tt] === S_GAS && tt !== ID.FIRE)) { if (own && !soft) { // Bewohner steht in der Zelle: Block ans Ende zurückstellen
          P.blocks.push(P.blocks.splice(P.i, 1)[0]); if (rnd() < 0.5) walk(v, v.dir, canStand, supported, at, false); continue; }
        sim.place(b.c, b.id, 22); sim.moved[b.c] = sim.frame; v.inv--; P.i++; }
      else P.i++; // belegt: überspringen
      if (P.i >= P.blocks.length) v.plan = null;
      continue;
    }
    // Neues Haus planen
    if (v.inv >= houseCost() && rnd() < 0.08) { const p = planHouse(sim, v); if (p) { v.plan = p; continue; } }
    // Richtung: manchmal zu Holz in 16 Pixeln Umkreis, sonst Zufall
    if (rnd() < 0.012) v.dir = -v.dir; // lange Strecken in eine Richtung (~80 Schritte)
    else if (rnd() < 0.1 && v.inv < 120) {
      let wx = 0;
      for (let dy = -6; dy <= 1 && !wx; dy++) for (let dx = -16; dx <= 16; dx++) { const t = at(v.x + dx, v.y + dy); if (t === ID.WOOD || t === ID.BWOD) { wx = dx || 0; break; } }
      if (wx) v.dir = wx > 0 ? 1 : -1;
    }
    if (rnd() < 0.15) continue; // kurz stehenbleiben
    walk(v, v.dir, canStand, supported, at, false);
  }
  // Zeichnen: immer sichtbar, auch über Wasser, Weizen, Türen, Betten
  for (const v of vs) {
    const cells: number[][] = v.sleep > 0 && v.bed >= 0 ? [[v.x, v.y - 1, 0], [v.x + 1, v.y - 1, 2]] : [[v.x, v.y, 0], [v.x, v.y - 1, 1], [v.x, v.y - 2, 2]];
    for (const [x, y, part] of cells) {
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const c = y * w + x; if (!passable(type[c])) continue;
      stack.push({ c, t: type[c], ct: sim.ctype[c], l: sim.life[c], s: sim.shade[c], wt: sim.wet[c], tp: sim.temp[c] }); // darunterliegendes merken, beim Löschen wiederherstellen
      sim.vdraw = true; sim.place(c, ID.VILG, 36); sim.vdraw = false; sim.ctype[c] = part; sim.shade[c] = part === 2 ? 250 : part === 1 ? 130 : 60; sim.moved[c] = sim.frame;
      v.drawn.push(c);
    }
  }
}

/** Ein Schritt: ebenerdig, Stufe bis 2 Pixel hoch, sonst umdrehen. Beim Bauen kein Zufall beim Hindernis (versucht zu klettern) */
function walk(v: Villager, d: number, canStand: (x: number, y: number) => boolean, supported: (x: number, y: number) => boolean, at: (x: number, y: number) => number, direct: boolean) {
  const nx = v.x + d;
  for (const up of [0, -1, -2]) {
    if (up < 0 && !(passable(at(v.x, v.y - 3)) && (up === -1 || passable(at(v.x, v.y - 4))))) break; // Kopffreiheit beim Steigen
    if (canStand(nx, v.y + up)) { v.x = nx; v.y += up; v.dir = d; return; }
  }
  if (!direct) v.dir = -d;
}

export const houseCost = () => 42;
/** Hausplan an zufälliger Stelle ±40 Pixel: ebener, leerer Grund ohne Wasser, Holz, Weizen, Bauwerke oder Bewohner */
function planHouse(sim: Sim, v: Villager): Villager['plan'] {
  const { w, h, type } = sim;
  for (let tries = 0; tries < 6; tries++) {
    const cx = Math.round(v.x + R(-40, 40));
    if (cx < 8 || cx > w - 9) continue;
    let ok = true, top = 1e9, bot = -1;
    for (let dx = -4; dx <= 4 && ok; dx++) {
      let gy = -1;
      for (let y = Math.max(10, v.y - 14); y < Math.min(h - 2, v.y + 16); y++) { const t = type[y * w + cx + dx]; if (t !== 0 && STATE[t] !== S_GAS) { gy = y; break; } }
      if (gy < 0) { ok = false; break; }
      const g = type[gy * w + cx + dx];
      if (!isGroundType(g) && g !== ID.STNE) { ok = false; break; } // kein Wasser, Holz, Weizen, Bauwerk
      top = Math.min(top, gy); bot = Math.max(bot, gy);
    }
    if (!ok || bot - top > 2) continue;
    const y0 = top - 1;
    if (y0 < 10) continue;
    for (let y = y0 - 9; y <= y0 && ok; y++) for (let x = cx - 6; x <= cx + 6; x++) { const t = type[y * w + x]; if (t !== 0 && !(STATE[t] === S_GAS && t !== ID.FIRE)) { ok = false; break; } }
    if (!ok) continue;
    for (const o of sim.villagers) { if (o !== v && o.plan && Math.abs(o.plan.cx - cx) < 16) { ok = false; break; } if (o !== v && Math.abs(o.x - cx) < 7 && o.y > y0 - 10 && o.y < y0 + 3) { ok = false; break; } }
    if (!ok) continue;
    const [PL, WA, RO, BE, DO] = HOUSE_ID(), x0 = cx - 4, bl: { c: number; id: number }[] = [], put = (x: number, y: number, id: number) => bl.push({ c: y * w + x, id });
    // Boden unter der Plattform und Rampen auf beiden Seiten (Stufen von höchstens 1 Pixel, bis zum Gelände hinunter)
    const fillDown = (x: number, y: number) => { put(x, y, PL); for (let yy = y + 1; yy <= y + 4; yy++) { const t = type[yy * w + x]; if (t === 0 || STATE[t] === S_GAS) put(x, yy, PL); else break; } };
    for (let x = x0; x <= x0 + 8; x++) fillDown(x, y0);
    for (const sgn of [-1, 1]) { const xe = sgn < 0 ? x0 : x0 + 8; fillDown(xe + sgn, y0); const t1 = type[(y0 + 1) * w + xe + 2 * sgn]; if (t1 === 0 || STATE[t1] === S_GAS) fillDown(xe + 2 * sgn, y0 + 1); }
    for (let r = 1; r <= 5; r++) for (const x of [x0, x0 + 8]) put(x, y0 - r, r <= 3 ? DO : WA);
    for (let x = x0 - 1; x <= x0 + 9; x++) put(x, y0 - 6, RO);
    for (let x = x0 + 1; x <= x0 + 7; x++) put(x, y0 - 7, RO);
    for (let x = x0 + 3; x <= x0 + 5; x++) put(x, y0 - 8, RO);
    put(x0 + 5, y0 - 1, BE); put(x0 + 6, y0 - 1, BE);
    return { cx, blocks: bl, i: 0 };
  }
  return null;
}
