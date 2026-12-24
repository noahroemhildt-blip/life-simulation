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
export interface CityState { ground: number; blocks: (Block & { sup: Int32Array; load: Int32Array })[]; exempt: Uint8Array; seen: Uint8Array; stack: Int32Array }

const BEARING = () => [ID.CNCR, ID.BRCK, ID.STEL, ID.WOOD, ID.ALUM];
const isSolid = (t: number) => t !== 0 && E[t].state === 'solid';

/** Markiert in st.seen alle verankerten Feststoffe */
function flood(sim: Sim, st: CityState) {
  const { w, h, type } = sim, { seen, stack } = st;
  seen.fill(0); let n = 0;
  for (let i = 0; i < w * h; i++) {
    const t = type[i]; if (!isSolid(t)) continue;
    const y = (i / w) | 0;
    const b = y + 1 < h ? type[i + w] : 0;
    if (t === ID.WALL || y > st.ground || (b && E[b].state === 'powder')) { seen[i] = 1; stack[n++] = i; }
  }
  while (n) {
    const i = stack[--n], x = i % w, y = (i / w) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
      const j = Y * w + X; if (seen[j] || !isSolid(type[j])) continue;
      seen[j] = 1; stack[n++] = j;
    }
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
  const st: CityState = { ground, blocks: [], exempt: new Uint8Array(n), seen: new Uint8Array(n), stack: new Int32Array(n) };
  flood(sim, st);
  for (let i = 0; i < n; i++) if (isSolid(sim.type[i]) && !st.seen[i]) st.exempt[i] = 1; // schon beim Aufbau frei (z. B. Seilspitzen): bleibt
  for (const b of blocks) {
    const sup = new Int32Array(ground - b.top), load = new Int32Array(ground - b.top);
    profile(sim, st, b, sup, load); st.blocks.push({ ...b, sup, load });
  }
  return st;
}
/** Zerbricht ein Pixel zu Schutt, gelegentlich mit Staub */
function crumble(sim: Sim, i: number) {
  const t = sim.type[i], sid = sim.sub(i), br = E[t].breaks, T = sim.temp[i];
  if (Math.random() < 0.04) { sim.place(i, ID.DSTG, T); sim.ctype[i] = sid; }
  else if (br) sim.change(i, br.to);
  else { sim.place(i, PWDR, T); sim.ctype[i] = sid; }
  sim.moved[i] = sim.frame; sim.chg[sim.chk(i)] = 1;
}
/** Ein Prüflauf; liefert die Zahl der eingestürzten Pixel */
export function collapseStep(sim: Sim, st: CityState): number {
  const { w, type } = sim, bearing = new Set(BEARING());
  let fallen = 0;
  for (const b of st.blocks) {
    const sup = new Int32Array(st.ground - b.top), load = new Int32Array(st.ground - b.top);
    profile(sim, st, b, sup, load);
    for (let r = sup.length - 1; r >= 0; r--) {
      if (b.sup[r] < 2 || sup[r] === 0 || sup[r] >= b.sup[r] * 0.4 || load[r] < b.load[r] * 0.5 || b.load[r] < 40) continue;
      const y = r + b.top;
      for (let x = b.x0; x < b.x1; x++) if (bearing.has(type[y * w + x])) { crumble(sim, y * w + x); fallen++; }
    }
  }
  flood(sim, st);
  for (let i = 0; i < type.length; i++) if (!st.seen[i] && !st.exempt[i] && isSolid(type[i])) { crumble(sim, i); fallen++; }
  if (fallen) sim.wakeAll();
  return fallen;
}
