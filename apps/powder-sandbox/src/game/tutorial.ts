/** Kurz-Tutorial im normalen Modus: erst drei Reaktionen, dann die wichtigsten Werkzeuge. Reine Daten + Messung der Welt. */
import type { Sim } from '../sim/engine';
import { ELEMENTS, ID } from '../sim/elements';

export type GameEvent = 'paste' | 'undo' | 'saved' | 'generate' | 'zoom';

/** Messwerte, die ein Schritt prüfen darf */
export interface Ctx { counts: Uint32Array; tool: string; size: number; selected: string; paused: boolean; view: string; ev: ReadonlySet<GameEvent> }
export interface Part { label: string; goal: number; cur: (c: Ctx) => number; /** Knöpfe, die dabei hervorgehoben werden (data-tid: Stoffkürzel, cat:<Kategorie>, tool:line, size, undo, pause, view:heat) */ hl: string[] }
export interface Step { id: string; title: string; text: string; parts: Part[] }

/** Einmal über die Welt: Pixel je Stoff (ein Durchlauf, billig) */
export function worldCounts(sim: Sim): Uint32Array {
  const counts = new Uint32Array(ELEMENTS.length), { type } = sim;
  for (let i = 0; i < type.length; i++) { const t = type[i]; if (t) counts[t]++; }
  return counts;
}

const have = (key: string, n: number): Part => ({ label: ELEMENTS[ID[key]]?.name ?? key, goal: n, cur: (c) => c.counts[ID[key]] ?? 0, hl: [`cat:${ELEMENTS[ID[key]]?.cat}`, key] });
const flag = (label: string, hl: string[], f: (c: Ctx) => boolean): Part => ({ label, goal: 1, cur: (c) => (f(c) ? 1 : 0), hl });

/** Teile eines Schritts gelten der Reihe nach (ein Teil zählt erst, wenn der davor erledigt war) und bleiben dann erledigt */
export const STEPS: Step[] = [
  { id: 'oil', title: '1 · Fire burns oil', text: 'Pick Liquid → Oil and draw a puddle, then pick Gas → Fire and touch it. Watch the flames and the smoke.', parts: [have('OIL', 5000), have('FIRE', 10)] },
  { id: 'lava', title: '2 · Water meets lava', text: 'Draw Lava (Liquid), then pour Water on it. The water flashes to steam and the lava cools into rock.', parts: [have('LAVA', 5000), have('WATR', 2000)] },
  { id: 'gunp', title: '3 · Gunpowder explodes', text: 'Draw a heap of Gunpowder (Explosive), then ignite it with Fire. Hint: a Fuse leads the flame to it from a distance.', parts: [have('GUNP', 2000), have('FIRE', 20)] },
  { id: 'line', title: '4 · Straight lines', text: 'Pick the Line tool (L) at the right bar: drag from the start to the end. Circle (O) works the same.', parts: [flag('Line tool selected', ['tool:line'], (c) => c.tool === 'line')] },
  { id: 'size', title: '5 · Brush size', text: 'Make the brush bigger: mouse wheel or the keys [ and ]. The number sits in the bottom bar.', parts: [{ label: 'Brush size', goal: 10, cur: (c) => c.size, hl: ['size'] }] },
  { id: 'undo', title: '6 · Undo', text: 'Draw something and take it back with Ctrl+Z (or the arrow button at the right bar). Ctrl+Y brings it back.', parts: [flag('Undo used', ['undo'], (c) => c.ev.has('undo'))] },
  { id: 'pause', title: '7 · Pause', text: 'Freeze the world with Space (or the pause button). F steps one frame. Press Space again to continue.', parts: [flag('Paused', ['pause'], (c) => c.paused)] },
  { id: 'heat', title: '8 · Heat view', text: 'Press 2 (or use the view buttons) to see temperatures. 1 goes back to normal, 3 shows pressure, 4 wind.', parts: [flag('Heat view', ['view:heat'], (c) => c.view === 'heat')] },
];
