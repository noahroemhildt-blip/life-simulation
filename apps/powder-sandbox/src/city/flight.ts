/** City Destroy – selbst fliegen: Kampfjet und Bomber, gesteuert mit WASD und den Hebeln/Knöpfen im Cockpit. */
import { S_SOLID, S_POWDER, STATE } from '../sim/engine';
import { ID } from '../sim/elements';
import { BOMBER, JET, blit, shear, type Art } from './art';
import { boom, bomb, type World } from './arsenal';
import { fire, put, smoke } from './matter';
import { WEAPONS, strike, type Weapon } from './weapons';

export type PlaneKind = 'jet' | 'bomber';
export const PLANES = [
  { kind: 'jet' as PlaneKind, name: 'Falcon Fighter', desc: 'Fast and agile: cannon and missiles', price: 1500, color: '#9fc4e8', speed: 3.6, turn: 0.12, primary: 'CANNON', secondary: 'MISSILE', ammo: [600, 12] },
  { kind: 'bomber' as PlaneKind, name: 'Atlas Bomber', desc: 'Heavy and slow: bombs and one giant', price: 3000, color: '#a9b88f', speed: 2.2, turn: 0.05, primary: 'BOMB', secondary: 'BLOCKBUSTER', ammo: [40, 4] },
];
const HEAVY: Weapon = { ...WEAPONS[6], r: 26, p: 320, reach: 70, flames: 400, fumes: 1200, fire: true };

export interface Controls {
  keys: Set<string>; throttle: number; flaps: number;
  burner: boolean; smokeTrail: boolean; autopilot: boolean; bayOpen: boolean;
}
export const newControls = (): Controls => ({ keys: new Set(), throttle: 0.6, flaps: 0, burner: false, smokeTrail: false, autopilot: false, bayOpen: true });

export class Flight {
  x: number; y: number; vx: number; vy = 0; face = 1; t = 0;
  ammo: number[]; flares = 6; crashed = 0; private wait = [0, 0];
  readonly spec;
  constructor(private w: World, kind: PlaneKind, readonly c: Controls) {
    this.spec = PLANES.find((p) => p.kind === kind)!;
    const v = w.view();
    this.x = v.left + 40; this.y = Math.max(20, v.top + 50); this.vx = this.spec.speed * c.throttle; this.ammo = [...this.spec.ammo];
  }
  get speed() { return Math.hypot(this.vx, this.vy); }

  /** false = Flug beendet (Absturz ausgerollt) */
  step(): boolean {
    this.t++;
    if (this.crashed) return ++this.crashed < 110;
    const { c, spec } = this, sim = this.w.sim, k = c.keys, jet = spec.kind === 'jet';
    const ax = (k.has('d') ? 1 : 0) - (k.has('a') ? 1 : 0), ay = (k.has('s') ? 1 : 0) - (k.has('w') ? 1 : 0);
    if (ax) this.face = ax;
    const boost = c.burner && jet ? 1.6 : 1, top = spec.speed * (0.25 + 0.75 * c.throttle) * boost * (1 - 0.35 * c.flaps);
    const turn = spec.turn * (1 + c.flaps);
    this.vx += Math.max(-turn, Math.min(turn, this.face * top - this.vx));
    const climb = ay * spec.speed * (0.55 + 0.3 * c.flaps);
    this.vy += Math.max(-turn, Math.min(turn, climb - this.vy));
    if (c.autopilot && !ay) this.vy *= 0.8;
    this.x += this.vx; this.y += this.vy;
    if (this.x < 20 || this.x > sim.w - 20) { this.x = Math.max(20, Math.min(sim.w - 20, this.x)); this.face = this.x < 40 ? 1 : -1; this.vx = 0; }
    if (this.y < 8) { this.y = 8; this.vy = 0; }

    // Schub: echtes Feuer und echter Rauch hinter der Maschine
    const tail = this.x - this.face * (jet ? 13 : 15);
    if (jet && c.burner) fire(sim, tail - this.face * 2, this.y, 1, 3, 0.3, 8);
    if (c.smokeTrail && this.t % 2 === 0) smoke(sim, tail, this.y, 1.5, 4, 0.1, 0, 600);

    this.wait[0]--; this.wait[1]--;
    if (k.has(' ')) this.shoot(0);
    if (k.has('e')) this.shoot(1);

    // Absturz: Nase oder Bauch trifft Festes
    for (const [dx, dy] of [[12, 0], [6, 4], [-6, 4], [-10, -2], [0, -3]]) {
      const X = Math.round(this.x + dx * this.face), Y = Math.round(this.y + dy);
      if (X < 0 || Y < 0 || X >= sim.w || Y >= sim.h) continue;
      const t = sim.type[Y * sim.w + X];
      if (t && (STATE[t] === S_SOLID || (STATE[t] === S_POWDER && Y > sim.h - 60))) {
        boom(this.w, this.x + this.face * 8, this.y, jet ? WEAPONS[5] : HEAVY); this.crashed = 1; break;
      }
    }
    return true;
  }

  shoot(slot: 0 | 1) {
    if (this.crashed || this.wait[slot] > 0 || this.ammo[slot] <= 0) return;
    const { spec, c } = this, sim = this.w.sim, f = this.face;
    if (spec.kind === 'bomber') {
      if (!c.bayOpen) return;
      this.wait[slot] = slot ? 60 : 12; this.ammo[slot]--;
      this.w.add(bomb(this.w, this.x, this.y + 6, this.vx * 0.7, Math.max(0, this.vy), (X, Y) => boom(this.w, X, Y, slot ? HEAVY : WEAPONS[6])));
      return;
    }
    this.wait[slot] = slot ? 30 : 4; this.ammo[slot]--;
    let x = this.x + f * 14, y = this.y + (slot ? 3 : 0), t = 0;
    const vx = f * (slot ? 3 : 9) + this.vx, vy = this.vy * 0.6;
    let v = vx;
    const w = this.w;
    w.add({
      step() {
        if (slot) { v += f * 0.25; smoke(sim, x - f * 4, y, 1, 3, 0.1, 0, 180); }
        for (let n = Math.ceil(Math.abs(v)), i = 0; i < n; i++) {
          x += v / n; y += vy / n;
          const X = Math.round(x), Y = Math.round(y);
          if (X < 1 || Y < 1 || X >= sim.w - 1 || Y >= sim.h - 1) return false;
          const hit = sim.type[Y * sim.w + X];
          if (hit && STATE[hit] !== 3 && hit !== ID.FIRE && hit !== ID.SMKE) {
            if (slot) boom(w, X, Y, WEAPONS[5]);
            else { strike(sim, X, Y, WEAPONS[0]); put(sim, ID.FIRE, X - f, Y, 6, 700); }
            return false;
          }
        }
        return ++t < 120;
      },
      draw(ctx, x0) {
        ctx.fillStyle = slot ? '#d9dee8' : '#fff08a'; ctx.fillRect(x - x0 - (slot ? 3 : 1.5), y - 0.5, slot ? 6 : 3, slot ? 1.5 : 0.5);
        if (slot) { ctx.fillStyle = '#ff8c1a'; ctx.fillRect(x - x0 - f * 4.5 - 1, y - 0.5, 2, 1.5); }
      },
    });
  }

  flare() {
    if (this.crashed || this.flares <= 0) return;
    this.flares--;
    for (let n = -4; n <= 4; n++) put(this.w.sim, ID.FIRE, this.x - this.face * 8 + n, this.y + 5, 60, 900, n * 0.3 - this.face, 1.2);
  }

  draw(ctx: CanvasRenderingContext2D, x0: number) {
    if (this.crashed) return;
    const slope = Math.max(-0.35, Math.min(0.35, this.vy / Math.max(1.5, Math.abs(this.vx)) * 0.5));
    const base: Art = this.spec.kind === 'jet' ? JET[this.c.burner ? 2 : this.c.throttle > 0.3 ? 1 : 0] : BOMBER[this.t & 1];
    const step = Math.round(slope * 10) / 10;
    // gespiegelt zeichnen kippt auch die Scherung mit – darum erst scheren, dann spiegeln
    blit(ctx, shear(base, step), this.x - x0, this.y, this.face < 0);
  }
}
