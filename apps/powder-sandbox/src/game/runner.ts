/** Aufgaben prüfen: Messwerte der Welt (Zählung je Stoff, heißestes Pixel, Dorfbewohner) gegen die Bedingungen */
import type { Sim } from '../sim/engine';
import { ELEMENTS, ID } from '../sim/elements';
import { Cond, GameEvent, MISSIONS, Mission } from './missions';
import { Progress, availableMissions, neededEvents } from './progress';

export interface Stats { counts: Uint32Array; villagers: number; maxTemp: number }

/** Einmal über die Welt: Pixel je Stoff und das heißeste Pixel (billig: ein Durchlauf) */
export function worldStats(sim: Sim): Stats {
  const counts = new Uint32Array(ELEMENTS.length), { type, temp } = sim;
  let maxTemp = -273;
  for (let i = 0; i < type.length; i++) { const t = type[i]; if (t) { counts[t]++; if (temp[i] > maxTemp) maxTemp = temp[i]; } }
  return { counts, villagers: sim.villagers.length, maxTemp };
}

export interface CondInfo { done: boolean; label: string; cur: number; goal: number }
/** Fortschritt einer Bedingung für die Anzeige (Balken und Text); bei 'all' die Teile einzeln */
export function condParts(c: Cond, st: Stats, ev: ReadonlySet<GameEvent>): CondInfo[] {
  switch (c.t) {
    case 'have': { const cur = st.counts[ID[c.key]] ?? 0, name = ELEMENTS[ID[c.key]]?.name ?? c.key; return [{ done: cur >= c.n, label: name, cur: Math.min(cur, c.n), goal: c.n }]; }
    case 'villagers': return [{ done: st.villagers >= c.n, label: 'Villagers', cur: Math.min(st.villagers, c.n), goal: c.n }];
    case 'temp': return [{ done: st.maxTemp >= c.n, label: 'Hottest pixel °C', cur: Math.max(0, Math.min(Math.round(st.maxTemp), c.n)), goal: c.n }];
    case 'event': return [{ done: ev.has(c.name), label: c.label, cur: ev.has(c.name) ? 1 : 0, goal: 1 }];
    case 'all': return c.of.flatMap((x) => condParts(x, st, ev));
  }
}
export const condDone = (c: Cond, st: Stats, ev: ReadonlySet<GameEvent>) => condParts(c, st, ev).every((p) => p.done);

/** Welche offenen Aufgaben sind jetzt erfüllt? */
export function finishedMissions(p: Progress, st: Stats): Mission[] {
  const ev = new Set(p.ev);
  return availableMissions(p).filter((m) => condDone(m.cond, st, ev));
}

/** Ereignis melden; gemerkt wird es nur, wenn eine offene Aufgabe es braucht. Gibt true zurück, wenn sich der Spielstand geändert hat. */
export function recordEvent(p: Progress, name: GameEvent): boolean {
  if (p.ev.includes(name) || !neededEvents(p).has(name)) return false;
  p.ev.push(name); return true;
}

/** Aufgabe als erledigt verbuchen (Punkte, Liste); Aufgaben-Belohnung wirkt über unlockedSet */
export function complete(p: Progress, m: Mission): boolean {
  if (p.done.includes(m.id)) return false;
  p.done.push(m.id); p.rp += m.rp; return true;
}
export const missionById = (id: string) => MISSIONS.find((m) => m.id === id);
