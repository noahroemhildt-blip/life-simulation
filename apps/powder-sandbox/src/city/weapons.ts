/** City Destroy – zehn Waffen (jede stärker und teurer als die vorige) und ihre Wirkung auf die Welt. */
import { ELEMENTS as E, ID } from '../sim/elements';
import { PWDR, type Sim } from '../sim/engine';
import { blastPressure } from './matter';

export interface Weapon {
  name: string; desc: string; price: number;
  /** Gruppe in der Waffenleiste (Index in CATEGORIES) */
  cat: number; color: string;
  /** Wirkradius in Weltpixeln (1 px = 1 m) */
  r: number;
  /** Bilder bis zum nächsten Einsatz */
  cooldown: number;
  /** Druckspitze (0 = reiner Aufprall), Reichweite der Druckwelle in Pixeln */
  p: number; reach: number;
  /** Anzahl Flammen- und Rauchpixel je Einschlag */
  flames: number; fumes: number;
  /** setzt den Umkreis in Brand */
  fire?: boolean;
}

export const CATEGORIES = ['Impact', 'Explosives', 'Air strike', 'Cataclysm'];

export const WEAPONS: Weapon[] = [
  { name: 'Sledgehammer', desc: 'One honest swing', price: 0, cat: 0, color: '#9aa0aa', r: 2, cooldown: 12, p: 0, reach: 0, flames: 0, fumes: 0 },
  { name: 'Iron Pendulum', desc: 'Wrecking ball, pure momentum', price: 150, cat: 0, color: '#6f7684', r: 4, cooldown: 24, p: 0, reach: 0, flames: 0, fumes: 0 },
  { name: 'Hornet Grenade', desc: 'Short fuse, sharp sting', price: 500, cat: 1, color: '#6fa055', r: 6, cooldown: 30, p: 60, reach: 24, flames: 30, fumes: 90 },
  { name: "Miner's Bundle", desc: 'Three sticks of dynamite', price: 1200, cat: 1, color: '#d7453f', r: 9, cooldown: 40, p: 150, reach: 36, flames: 80, fumes: 240 },
  { name: 'Hellfire Flask', desc: 'Lots of fire, hardly any pressure', price: 2500, cat: 1, color: '#ff8c1a', r: 11, cooldown: 60, p: 6, reach: 26, flames: 450, fumes: 260, fire: true },
  { name: 'Javelin Rocket', desc: 'Flat and fast, punches through', price: 5000, cat: 2, color: '#d9dee8', r: 15, cooldown: 70, p: 260, reach: 52, flames: 160, fumes: 500 },
  { name: 'Triple Thunder', desc: 'A bomber drops three blockbusters', price: 9000, cat: 2, color: '#7d8a6c', r: 14, cooldown: 100, p: 200, reach: 48, flames: 130, fumes: 380 },
  { name: 'Steel Rain', desc: 'Splits into eight bomblets', price: 15000, cat: 2, color: '#f2c230', r: 12, cooldown: 140, p: 90, reach: 32, flames: 40, fumes: 120 },
  { name: 'Starfall', desc: 'A burning rock from orbit', price: 25000, cat: 3, color: '#ff6a2a', r: 36, cooldown: 200, p: 450, reach: 95, flames: 700, fumes: 1800, fire: true },
  { name: 'Sunbreaker', desc: 'Nuclear warhead', price: 40000, cat: 3, color: '#b7f23a', r: 80, cooldown: 420, p: 2600, reach: 240, flames: 1500, fumes: 2500, fire: true },
];

/** Einschlag bei (cx, cy): Kern verdampft zu Staub, darum bricht alles zu fortgeschleuderten Trümmern, außen Risse; dazu Druckstoß und ggf. Brand */
export function strike(sim: Sim, cx: number, cy: number, wp: Weapon) {
  const r = wp.r, R = Math.ceil(r * (wp.fire ? 1.5 : 1));
  for (let y = Math.max(0, cy - R); y <= Math.min(sim.h - 1, cy + R); y++) for (let x = Math.max(0, cx - R); x <= Math.min(sim.w - 1, cx + R); x++) {
    const i = y * sim.w + x, t = sim.type[i]; if (!t || t === ID.WALL) continue;
    const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy) / r;
    if (d > 1) { if (wp.fire && d < 1.5 && Math.random() < 0.12) { sim.temp[i] = Math.max(sim.temp[i], 400); sim.kindle(i); } continue; }
    const state = E[t].state, push = (1 - d) * Math.min(6, 1 + r / 8), len = Math.hypot(dx, dy) || 1;
    if (state === 'solid') {
      const bearing = (sim.tint[i] & 0x1000) !== 0; // Tragglieder halten im äußeren Teil besser stand
      if (d > 0.5 && Math.random() > (bearing ? 1 - d : 1.6 - d)) continue;
      if (d < 0.3 && Math.random() < 0.6) { sim.place(i, 0, sim.temp[i]); if (Math.random() < 0.15) sim.spawnDust(i, (dx / len) * 3, (dy / len) * 3); continue; }
      const sid = sim.sub(i); sim.place(i, PWDR, sim.temp[i]); sim.ctype[i] = sid;
    }
    sim.pvx[i] = (dx / len) * push + (Math.random() - 0.5); sim.pvy[i] = (dy / len) * push - Math.random() * push * 0.5;
    if (wp.fire && Math.random() < 0.3) { sim.temp[i] = Math.max(sim.temp[i], 400); sim.kindle(i); }
    sim.chg[sim.chk(i)] = 1;
  }
  blastPressure(sim, cx, cy, wp.p, wp.reach);
  sim.wakeRect(cx - R, cy - R, cx + R, cy + R);
}
