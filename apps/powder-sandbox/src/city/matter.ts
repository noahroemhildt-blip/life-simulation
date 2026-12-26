/** City Destroy – Effekte aus echten Stoffen: Feuer und Rauch als Pixel der Simulation, Druck direkt in der Luft. */
import { DSTG, MAX_P, CELL, airCfg, type Sim } from '../sim/engine';
import { ID } from '../sim/elements';

/** Kamera-Wirkung eines Einschlags (das Einzige, was kein Stoff ist) */
export class Cam {
  flash = 0; shake = 0;
  update() { this.flash *= 0.92; this.shake *= 0.92; }
  hit(flash: number, shake: number) { this.flash = Math.max(this.flash, flash); this.shake = Math.max(this.shake, shake); }
}

const rand = (a: number) => (Math.random() * 2 - 1) * a;

/** Ein Stoffpixel setzen, nur auf freien Platz (Feuer darf Rauch verdrängen) */
export function put(sim: Sim, t: number, x: number, y: number, life: number, temp: number, vx = 0, vy = 0): boolean {
  const X = Math.round(x), Y = Math.round(y);
  if (X < 1 || Y < 1 || X >= sim.w - 1 || Y >= sim.h - 1 || (sim.win && (X < sim.win.x0 || X >= sim.win.x1))) return false;
  let j = Y * sim.w + X, old = sim.type[j];
  // Rauch quillt nach oben aus Trümmern heraus, statt verloren zu gehen
  if (t === ID.SMKE) for (let k = 0; old && k < 14 && j > sim.w * 2; k++) { j -= sim.w; old = sim.type[j]; }
  if (old && !(t === ID.FIRE && (old === ID.SMKE || old === DSTG))) return false;
  sim.place(j, t, temp); sim.life[j] = Math.round(life); sim.pvx[j] = vx; sim.pvy[j] = vy;
  if (t === ID.SMKE) sim.ctype[j] = 1; // Explosionswolke (cloudStep)
  return true;
}

/** `n` Rauchpixel in einer Scheibe mit Radius `r`, die sich mit `speed` nach außen und oben bewegen */
export function smoke(sim: Sim, x: number, y: number, r: number, n: number, speed = 0.4, vy = -0.3, life = 500) {
  for (let k = 0; k < n; k++) {
    const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random());
    put(sim, ID.SMKE, x + Math.cos(a) * d * r, y + Math.sin(a) * d * r, life * (0.6 + Math.random() * 0.8), 70, Math.cos(a) * d * speed + rand(0.2), Math.sin(a) * d * speed + vy);
  }
}

/** `n` Flammenpixel; kalt geworden werden sie von selbst zu Rauch */
export function fire(sim: Sim, x: number, y: number, r: number, n: number, speed = 0.6, life = 30, temp = 900) {
  for (let k = 0; k < n; k++) {
    const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random());
    put(sim, ID.FIRE, x + Math.cos(a) * d * r, y + Math.sin(a) * d * r, life * (0.5 + Math.random()), temp, Math.cos(a) * d * speed + rand(0.3), Math.sin(a) * d * speed + rand(0.3));
  }
}

/** Druckstoß: in der Mitte `peak`, nach außen steil abfallend – so entstehen große Druckunterschiede */
export function blastPressure(sim: Sim, x: number, y: number, peak: number, radius: number) {
  if (airCfg.off || peak <= 0) return;
  const R = Math.max(2, Math.ceil(radius / CELL)), cx = Math.round(x / CELL), cy = Math.round(y / CELL);
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
    const X = cx + dx, Y = cy + dy, d = Math.hypot(dx, dy) / R;
    if (d >= 1 || X < 1 || Y < 1 || X >= sim.cw - 1 || Y >= sim.ch - 1) continue;
    const c = Y * sim.cw + X;
    sim.pres[c] = Math.min(MAX_P, sim.pres[c] + peak * (1 - d) * (1 - d));
  }
  sim.wakeRect(Math.max(0, x - radius), Math.max(0, y - radius), Math.min(sim.w - 1, x + radius), Math.min(sim.h - 1, y + radius));
}
