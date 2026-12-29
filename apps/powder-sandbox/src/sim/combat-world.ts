/** Kampf in der echten Welt: Explosionen reißen Krater, Feuer, Rauch, Staub und Trümmer sind Stoffpixel der Simulation. */
import { STATE, S_SOLID, S_POWDER, S_LIQUID, PWDR, DSTG, type Sim } from './engine';
import { ID } from './elements';
import { put, smoke, fire } from '../city/matter';

export { put, smoke, fire };

export const isSolid = (sim: Sim, x: number, y: number) => {
  if (x < 0 || y < 0 || x >= sim.w || y >= sim.h) return true;
  const t = sim.type[y * sim.w + x];
  // Laub hält weder Schritte noch Kugeln auf
  return t !== 0 && t !== ID.PLNT && (STATE[t] === S_SOLID || STATE[t] === S_POWDER || t === ID.WALL || t === PWDR);
};

export type Hazard = 'burn' | 'water' | null;
/** Was schadet an diesem Punkt? */
export function hazardAt(sim: Sim, x: number, y: number): Hazard {
  const X = Math.round(x), Y = Math.round(y);
  if (X < 0 || Y < 0 || X >= sim.w || Y >= sim.h) return null;
  const i = Y * sim.w + X, t = sim.type[i];
  if (!t) return null;
  if (t === ID.FIRE || t === ID.LAVA || t === ID.ACID || sim.temp[i] > 120 && t !== ID.SMKE) return 'burn';
  return STATE[t] === S_LIQUID ? 'water' : null;
}

/** Ein loses Korn mit Schwung (Trümmer behalten ihren Stoff) */
function fling(sim: Sim, i: number, vx: number, vy: number) {
  sim.pvx[i] = vx; sim.pvy[i] = vy; sim.chg[sim.chk(i)] = 1;
}

/**
 * Explosion: je nach Festigkeit bricht Material zu Trümmern (Stahl hält mehr als Stein, die Wand alles),
 * im Kern verschwindet ein Teil, lose Stoffe werden weggeschleudert. Dazu Feuer, Rauch und Staub – bewusst ohne Luftdruck.
 */
export function explode(sim: Sim, x: number, y: number, radius: number, power: number) {
  const R = Math.max(2, Math.round(radius)), cx = Math.round(x), cy = Math.round(y);
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
    const X = cx + dx, Y = cy + dy, d = Math.hypot(dx, dy) / R;
    if (d > 1 || X < 1 || Y < 1 || X >= sim.w - 1 || Y >= sim.h - 1) continue;
    const i = Y * sim.w + X, t = sim.type[i];
    if (!t || t === ID.WALL) continue;
    const load = power * (1 - d * d), state = STATE[t];
    if (state !== S_SOLID && state !== S_POWDER && state !== S_LIQUID && t !== PWDR) continue;
    const solid = state === S_SOLID;
    if (load <= (solid ? sim.strength(i) : 2)) continue;
    const out = 1 + load / 10, len = Math.hypot(dx, dy) || 1;
    const vx = dx / len * out + (Math.random() - 0.5), vy = dy / len * out - 1 - Math.random() * 1.5;
    if (d < 0.45 && load > (solid ? sim.strength(i) * 1.3 : 5) && Math.random() < 0.6) { // Kern: Material wird zerrieben
      const sid = sim.sub(i);
      sim.place(i, 0);
      if (Math.random() < 0.08) { sim.place(i, DSTG, 80); sim.ctype[i] = sid; sim.life[i] = 120; fling(sim, i, vx, vy); }
      continue;
    }
    if (solid) {
      const sid = sim.sub(i), temp = sim.temp[i];
      sim.place(i, PWDR, temp); sim.ctype[i] = sid;
    }
    fling(sim, i, vx, vy);
  }
  fire(sim, x, y, R * 0.55, Math.round(R * R * 0.6), 1.2, 16, 850);
  smoke(sim, x, y - 1, R * 0.8, Math.round(R * R * 0.7), 0.7, -0.4, 220);
}

/** Geschosseinschlag: lockert ein schwaches Korn und wirft es hoch */
export function chip(sim: Sim, x: number, y: number, vx: number, vy: number, force: number) {
  const X = Math.round(x), Y = Math.round(y);
  if (X < 1 || Y < 1 || X >= sim.w - 1 || Y >= sim.h - 1) return;
  const i = Y * sim.w + X, t = sim.type[i];
  if (!t || t === ID.WALL) return;
  if (STATE[t] === S_SOLID) {
    if (sim.strength(i) > force * 3 || Math.random() > 0.3) return;
    const sid = sim.sub(i);
    sim.place(i, PWDR, sim.temp[i]); sim.ctype[i] = sid;
  }
  fling(sim, i, -vx * 0.15 + Math.random() - 0.5, -1 - Math.random());
}

/** Spaten: ein Stück Boden wegschaufeln (Körner fliegen nach hinten oben) */
export function dig(sim: Sim, x: number, feet: number, dir: 1 | -1, height: number): boolean {
  let moved = false;
  for (let k = 1; k <= 4; k++) for (let dy = 1; dy <= height; dy++) {
    const X = Math.round(x) + dir * (3 + k), Y = feet - dy;
    if (X < 1 || Y < 1 || X >= sim.w - 1 || Y >= sim.h - 1) continue;
    const i = Y * sim.w + X, t = sim.type[i];
    if (!t || t === ID.WALL || !isSolid(sim, X, Y) || (STATE[t] === S_SOLID && sim.strength(i) > 16)) continue;
    if (STATE[t] === S_SOLID) { const sid = sim.sub(i); sim.place(i, PWDR, sim.temp[i]); sim.ctype[i] = sid; }
    sim.place(i, 0);
    moved = true;
  }
  return moved;
}

/** Kettenfahrzeug bricht durch: alles Nachgiebige im Weg seines Rumpfs stürzt als Trümmer herab */
export function crush(sim: Sim, x: number, feet: number, dir: 1 | -1, reach: number, height: number) {
  for (let dx = -reach; dx <= reach + 3; dx++) for (let dy = 3; dy <= height + 3; dy++) {
    const X = Math.round(x) + dir * dx, Y = feet - dy;
    if (X < 1 || Y < 1 || X >= sim.w - 1 || Y >= sim.h - 1) continue;
    const i = Y * sim.w + X, t = sim.type[i];
    if (!t || t === ID.WALL || !isSolid(sim, X, Y) || (STATE[t] === S_SOLID && sim.strength(i) > 16)) continue;
    sim.place(i, 0);
    if (Math.random() < 0.3) put(sim, ID.CLAY, X - dir * reach, Y, 0, 22);
  }
}

/** Ein Sandsack (4 breit, bis 5 hoch) aus festem Material, um x herum auf dem Boden */
export function sandbags(sim: Sim, x: number, feet: number) {
  const cells: { x: number; y: number }[] = [];
  for (let k = 0; k < 4; k++) {
    const X = Math.round(x) - 2 + k;
    if (X <= 0 || X >= sim.w - 1) continue;
    let ground = feet - 6;
    while (ground < Math.min(sim.h - 1, feet + 8) && !sim.type[ground * sim.w + X]) ground++;
    for (let dy = 1; dy <= (k === 0 || k === 3 ? 4 : 5); dy++) {
      const Y = ground - dy;
      if (Y > 0 && !sim.type[Y * sim.w + X]) { sim.place(Y * sim.w + X, ID.CNCR); cells.push({ x: X, y: Y }); }
    }
  }
  return cells;
}
