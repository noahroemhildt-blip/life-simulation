/** City Destroy – ein Punkt je zerstörtem Gebäudepixel (jedes zählt nur einmal). */
import type { Sim } from '../sim/engine';
import type { Block } from './collapse';

export interface Target { at: Int32Array; was: Uint16Array; n: number }

export function targets(sim: Sim, ground: number, blocks: Block[]): Target {
  const seen = new Set<number>();
  for (const b of blocks) for (let y = b.top; y < ground; y++) for (let x = b.x0; x < b.x1; x++) {
    const i = y * sim.w + x; if (sim.tint[i]) seen.add(i);
  }
  const at = Int32Array.from(seen);
  return { at, was: Uint16Array.from(at, (i) => sim.type[i]), n: at.length };
}

/** Liefert die seit dem letzten Aufruf zerstörten Pixel und streicht sie aus der Liste */
export function harvest(sim: Sim, t: Target): number {
  let got = 0;
  for (let k = 0; k < t.n; ) {
    if (sim.type[t.at[k]] === t.was[k]) { k++; continue; }
    got++; t.n--; t.at[k] = t.at[t.n]; t.was[k] = t.was[t.n];
  }
  return got;
}
