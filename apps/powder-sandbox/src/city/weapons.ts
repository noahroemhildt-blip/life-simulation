/** City Destroy – zehn Waffen (jede stärker und teurer als die vorige) und ihre Wirkung auf die Welt. */
import { ELEMENTS as E, ID } from '../sim/elements';
import { PWDR, type Sim } from '../sim/engine';
import type { WeaponArtKind } from './weapon-art';

export interface Weapon {
  name: string; art: WeaponArtKind; price: number;
  /** Wirkradius in Weltpixeln (1 px = 1 m) */
  r: number;
  /** Bilder bis zum nächsten Einsatz */
  cooldown: number;
  /** fällt von oben (sonst sofort am Klickpunkt) */
  drop?: boolean;
  /** Anzahl Geschosse (Streubombe) */
  count?: number;
  /** setzt den Umkreis in Brand */
  fire?: boolean;
}

export const WEAPONS: Weapon[] = [
  { name: 'Hammer', art: 'hammer', price: 0, r: 2, cooldown: 12 },
  { name: 'Wrecking ball', art: 'wrecking', price: 150, r: 4, cooldown: 24 },
  { name: 'Grenade', art: 'grenade', price: 500, r: 6, cooldown: 30, drop: true },
  { name: 'Dynamite', art: 'dynamite', price: 1200, r: 9, cooldown: 40 },
  { name: 'Firebomb', art: 'firebomb', price: 2500, r: 11, cooldown: 60, drop: true, fire: true },
  { name: 'Rocket', art: 'rocket', price: 5000, r: 15, cooldown: 70, drop: true },
  { name: 'Air bomb', art: 'airbomb', price: 9000, r: 21, cooldown: 100, drop: true },
  { name: 'Cluster bomb', art: 'cluster', price: 15000, r: 12, cooldown: 140, drop: true, count: 8 },
  { name: 'Meteor', art: 'meteor', price: 25000, r: 36, cooldown: 200, drop: true, fire: true },
  { name: 'Nuke', art: 'nuke', price: 40000, r: 80, cooldown: 420, drop: true, fire: true },
];

/** Einschlag bei (cx, cy): Kern verdampft zu Staub, darum bricht alles zu fortgeschleuderten Trümmern, außen Risse; dazu Druckstoß und ggf. Brand */
export function strike(sim: Sim, cx: number, cy: number, wp: Weapon) {
  const r = wp.r, R = Math.ceil(r * (wp.fire ? 1.5 : 1));
  for (let y = Math.max(0, cy - R); y <= Math.min(sim.h - 1, cy + R); y++) for (let x = Math.max(0, cx - R); x <= Math.min(sim.w - 1, cx + R); x++) {
    const i = y * sim.w + x, t = sim.type[i]; if (!t || t === ID.WALL) continue;
    const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy) / r;
    if (d > 1) { if (wp.fire && d < 1.5 && sim.tint[i] && Math.random() < 0.3) sim.temp[i] = Math.max(sim.temp[i], 800); continue; }
    const state = E[t].state, push = (1 - d) * Math.min(6, 1 + r / 8), len = Math.hypot(dx, dy) || 1;
    if (state === 'solid') {
      const bearing = (sim.tint[i] & 0x1000) !== 0; // Tragglieder halten im äußeren Teil besser stand
      if (d > 0.5 && Math.random() > (bearing ? 1 - d : 1.6 - d)) continue;
      if (d < 0.3 && Math.random() < 0.6) { sim.place(i, 0, sim.temp[i]); if (Math.random() < 0.15) sim.spawnDust(i, (dx / len) * 3, (dy / len) * 3); continue; }
      const sid = sim.sub(i); sim.place(i, PWDR, sim.temp[i]); sim.ctype[i] = sid;
    }
    sim.pvx[i] = (dx / len) * push + (Math.random() - 0.5); sim.pvy[i] = (dy / len) * push - Math.random() * push * 0.5;
    if (wp.fire && sim.tint[i]) sim.temp[i] = Math.max(sim.temp[i], 800);
    sim.chg[sim.chk(i)] = 1;
  }
  sim.addPressure(cx, cy, Math.min(60, r * 1.2));
  sim.wakeRect(cx - R, cy - R, cx + R, cy + R);
}
