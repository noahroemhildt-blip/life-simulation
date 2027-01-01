/** Laufen im Gelände: Stehhöhe über die ganze Standfläche, Klettern, Absteigen, Sprünge und eine Wegsuche. */
import type { Sim } from './engine';
import { isSolid } from './combat-world';
import { UNIT_STATS, isSoldier, type CombatKind } from './combat-types';

export interface Spot { x: number; y: number }
export interface Step extends Spot { jump?: boolean }

const DROP = 28, JUMP = 16;
/** so hohe Kanten werden überwunden (Soldaten klettern auch an Mauerresten hoch) */
export const climbOf = (kind: CombatKind) => isSoldier(kind) ? 12 : kind === 'tank' ? 10 : kind === 'jeep' ? 8 : 3;
const foot = (kind: CombatKind) => Math.max(1, Math.floor(UNIT_STATS[kind].width * 0.3));

/** Ist der Körper über der Standhöhe frei? */
export function fits(sim: Sim, x: number, feet: number, kind: CombatKind, height = UNIT_STATS[kind].height) {
  const X = Math.round(x), r = foot(kind);
  for (let y = feet - height; y < feet; y++) for (let px = X - r; px <= X + r; px++) if (isSolid(sim, px, y)) return false;
  return true;
}

/**
 * Standhöhe bei x: der höchste Halt unter der Standfläche (Buckel und Körner stören nicht),
 * höchstens `up` über und `down` unter `from`, mit Platz für den Körper.
 */
export function standAt(sim: Sim, x: number, from: number, kind: CombatKind, up = climbOf(kind), down = 4, height = UNIT_STATS[kind].height): number | null {
  const X = Math.round(x), r = foot(kind);
  for (let feet = Math.max(height + 1, Math.floor(from) - up); feet <= Math.min(sim.h - 1, Math.floor(from) + down); feet++) {
    let support = false;
    for (let px = X - r; px <= X + r; px++) if (isSolid(sim, px, feet)) { support = true; break; }
    if (support && fits(sim, X, feet, kind, height)) return feet;
  }
  return null;
}

/** Ein Schritt nach vorn: gehen/klettern, absteigen oder (nur Soldaten) über eine Lücke springen */
export function stepFrom(sim: Sim, kind: CombatKind, x: number, y: number, dir: 1 | -1, dist: number, height = UNIT_STATS[kind].height): Step | null {
  const nx = x + dir * dist, half = UNIT_STATS[kind].width / 2;
  if (nx < half + 1 || nx >= sim.w - half - 1) return null;
  const near = standAt(sim, nx, y, kind, climbOf(kind), 4, height);
  if (near !== null) return { x: nx, y: near };
  // niedriger Durchschlupf: Soldaten ducken sich
  const duck = isSoldier(kind) && height > 7 ? standAt(sim, nx, y, kind, 3, 4, 7) : null;
  if (duck !== null) return { x: nx, y: duck };
  if (!fits(sim, nx, Math.floor(y), kind, height)) return null;
  // Lücke: Soldaten springen erst, sonst geht es hinunter (auch Fahrzeuge fahren über Kanten)
  for (let gap = 5; isSoldier(kind) && gap <= JUMP; gap++) {
    const jx = x + dir * gap;
    if (!fits(sim, jx, Math.floor(y) - 3, kind, height)) break;
    const land = standAt(sim, jx, y, kind, 5, 5, height);
    if (land !== null) return { x: jx, y: land, jump: true };
  }
  const low = standAt(sim, nx, y, kind, 0, DROP, height);
  return low === null ? null : { x: nx, y: low };
}

/**
 * Wegsuche von `start` zur Spalte `goal` (Breitensuche mit Kletterkosten). Ist das Ziel nicht erreichbar,
 * führt der Weg so nah wie möglich heran. null = man käme nirgends näher.
 */
export function findPath(sim: Sim, kind: CombatKind, start: Spot, goal: number, limit = 700): Step[] | null {
  interface Node { at: Step; from: Node | null; cost: number }
  const key = (s: Spot) => Math.round(s.x / 2) * 1024 + Math.round(s.y / 4);
  const root: Node = { at: { x: start.x, y: Math.floor(start.y) }, from: null, cost: 0 };
  const best = new Map<number, number>([[key(root.at), 0]]);
  const open: Node[] = [root];
  let closest = root, seen = 0;
  while (open.length && seen++ < limit) {
    let low = 0;
    for (let i = 1; i < open.length; i++) if (open[i].cost + Math.abs(open[i].at.x - goal) * 0.5 < open[low].cost + Math.abs(open[low].at.x - goal) * 0.5) low = i;
    const node = open.splice(low, 1)[0];
    if (Math.abs(node.at.x - goal) < Math.abs(closest.at.x - goal)) closest = node;
    if (Math.abs(node.at.x - goal) <= 2) break;
    for (const dir of [1, -1] as const) {
      const next = stepFrom(sim, kind, node.at.x, node.at.y, dir, 2);
      if (!next) continue;
      const cost = node.cost + Math.abs(next.x - node.at.x) + Math.max(0, node.at.y - next.y) * 1.5 + (next.jump ? 4 : 0);
      const k = key(next);
      if (cost >= (best.get(k) ?? Infinity)) continue;
      best.set(k, cost);
      open.push({ at: next, from: node, cost });
    }
  }
  if (Math.abs(closest.at.x - goal) >= Math.abs(start.x - goal) - 3) return null;
  const path: Step[] = [];
  for (let n: Node | null = closest; n && n.from; n = n.from) path.unshift(n.at);
  return path;
}
