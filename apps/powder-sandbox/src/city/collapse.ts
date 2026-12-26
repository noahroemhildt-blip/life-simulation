/**
 * City Destroy – Einsturz. Zwei Regeln, alle paar Simulationsschritte geprüft:
 * 1. Verbindung: Feststoffe ohne Verbindung (8er-Nachbarschaft) zum Untergrund oder zu aufliegendem Schutt werden zu fallendem Schutt.
 * 2. Überlast: Bleiben in einer Gebäudezeile weniger als 40 % der ursprünglichen Tragglieder und liegt noch mehr als die halbe
 *    ursprüngliche Last darüber, versagen die restlichen Tragglieder dieser Zeile (die Geschosse darüber stürzen dann nach Regel 1).
 * Ein Teil des Schutts wird als Staubwolke freigesetzt.
 */
import { ELEMENTS as E, ID } from '../sim/elements';
import { PWDR } from '../sim/engine';
import type { Sim } from '../sim/engine';

export interface Block { x0: number; x1: number; top: number }
export interface CityState { ground: number; blocks: (Block & { sup: Int32Array; load: Int32Array })[]; limit: Uint16Array; dist: Uint16Array }

/** so viele zusätzliche Schritte seitwärts/hängend (gegenüber dem Aufbau) hält eine Konstruktion aus */
export const SPAN = 8;
const FREE = 65535;
const BEARING = () => [ID.CNCR, ID.BRCK, ID.STEL, ID.WOOD, ID.ALUM];
const isSolid = (t: number) => t !== 0 && E[t].state === 'solid';

/**
 * Stützweg je Feststoff: 0-1-Suche von den Ankern (Weltwand, Untergrund, der auf etwas aufliegt). Nach oben weitergereichte Last kostet nichts,
 * seitwärts oder hängend 1. Aufliegender Schutt über der Straße trägt NICHT (sonst hielte jeder Haufen ganze Häuser).
 */
function flood(sim: Sim, st: CityState) {
  const { w, h, type } = sim, dist = st.dist;
  dist.fill(FREE);
  let cur: number[] = [], next: number[] = [];
  // nur um den sichtbaren Ausschnitt (mit Rand breiter als jedes Gebäude)
  const lo = Math.max(0, (sim.win?.x0 ?? 0) - 128), hi = Math.min(w, (sim.win?.x1 ?? w) + 128);
  for (let yy = 0; yy < h; yy++) for (let xx = lo, i = yy * w + lo; xx < hi; xx++, i++) {
    const t = type[i]; if (!isSolid(t)) continue;
    const y = (i / w) | 0, b = y + 1 < h ? type[i + w] : ID.WALL;
    if (t === ID.WALL || (y >= st.ground && b !== 0 && E[b].state !== 'gas')) { dist[i] = 0; cur.push(i); }
  }
  for (let d = 0; cur.length; d++) {
    while (cur.length) {
      const i = cur.pop()!; if (dist[i] !== d) continue;
      const x = i % w, y = (i / w) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx, Y = y + dy; if (X < lo || Y < 0 || X >= hi || Y >= h) continue;
        const j = Y * w + X; if (!isSolid(type[j])) continue;
        const nd = dy < 0 ? d : d + 1; // nach oben: die Last steht auf der Stütze
        if (nd >= dist[j]) continue;
        dist[j] = nd; (nd === d ? cur : next).push(j);
      }
    }
    cur = next; next = [];
  }
}
/** Tragglieder je Zeile und Last darüber für ein Gebäude */
function profile(sim: Sim, st: CityState, b: Block, sup: Int32Array, load: Int32Array) {
  const { w, type } = sim, bearing = new Set(BEARING());
  let above = 0;
  for (let y = b.top; y < st.ground; y++) {
    let s = 0, all = 0;
    for (let x = b.x0; x < b.x1; x++) { const t = type[y * w + x]; if (!isSolid(t)) continue; all++; if (bearing.has(t)) s++; }
    sup[y - b.top] = s; load[y - b.top] = above; above += all;
  }
}
export function initCity(sim: Sim, ground: number, blocks: Block[]): CityState {
  const n = sim.w * sim.h;
  const st: CityState = { ground, blocks: [], limit: new Uint16Array(n), dist: new Uint16Array(n) };
  flood(sim, st);
  // schon beim Aufbau frei (z. B. Seilspitzen): bleibt; sonst Grenze = Stützweg beim Aufbau + SPAN
  for (let i = 0; i < n; i++) st.limit[i] = st.dist[i] === FREE ? FREE : Math.min(FREE - 1, st.dist[i] + SPAN);
  // breite Gebäude in Abschnitte teilen: fehlen nur links die Stützen, stürzt nur die linke Seite
  const parts = blocks.flatMap((b) => { const n = Math.max(1, Math.round((b.x1 - b.x0) / 14)); return Array.from({ length: n }, (_, k) => ({ ...b, x0: b.x0 + Math.round(((b.x1 - b.x0) * k) / n), x1: b.x0 + Math.round(((b.x1 - b.x0) * (k + 1)) / n) })); });
  for (const b of parts) {
    const sup = new Int32Array(ground - b.top), load = new Int32Array(ground - b.top);
    profile(sim, st, b, sup, load); st.blocks.push({ ...b, sup, load });
  }
  return st;
}
/** Zerbricht ein Pixel zu fallendem Schutt, teils als Staub */
function crumble(sim: Sim, i: number) {
  const t = sim.type[i], sid = sim.sub(i), br = E[t].breaks, T = sim.temp[i];
  if (br && E[ID[br.to]]?.state === 'powder') sim.change(i, br.to);
  else { sim.place(i, PWDR, T); sim.ctype[i] = sid; }
  sim.moved[i] = sim.frame; sim.chg[sim.chk(i)] = 1;
}
/** Ein Prüflauf (nur der sichtbare Ausschnitt stürzt); liefert die Zahl der eingestürzten Pixel */
export function collapseStep(sim: Sim, st: CityState): number {
  const { w, type } = sim, x0 = sim.win?.x0 ?? 0, x1 = sim.win?.x1 ?? w;
  let fallen = 0;
  for (const b of st.blocks) {
    if (b.x1 <= x0 || b.x0 >= x1) continue;
    const sup = new Int32Array(st.ground - b.top), load = new Int32Array(st.ground - b.top);
    profile(sim, st, b, sup, load);
    for (let r = sup.length - 1; r >= 0; r--) {
      if (b.sup[r] < 2 || sup[r] >= b.sup[r] * 0.55 || load[r] < b.load[r] * 0.35 || b.load[r] < 20) continue;
      const y = r + b.top;
      for (let x = Math.max(b.x0, x0); x < Math.min(b.x1, x1); x++) { const t = type[y * w + x]; if (isSolid(t) && t !== ID.WALL) { crumble(sim, y * w + x); fallen++; } }
    }
  }
  flood(sim, st);
  for (let i = 0; i < type.length; i++) {
    const x = i % w;
    if (x < x0 || x >= x1 || !isSolid(type[i]) || type[i] === ID.WALL) continue;
    if (st.dist[i] > st.limit[i] || (st.dist[i] === FREE && st.limit[i] !== FREE)) { crumble(sim, i); fallen++; }
  }
  if (fallen) sim.wakeAll();
  return fallen;
}
