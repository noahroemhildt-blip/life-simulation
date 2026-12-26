/** City Destroy – Angriffe: jede Waffe hat ihre eigene Animation; beim Einschlag wirken strike() (Welt) und Fx (Optik). */
import { ELEMENTS as E } from '../sim/elements';
import type { Sim } from '../sim/engine';
import type { Fx } from './fx';
import { WEAPONS, strike, type Weapon } from './weapons';

/** Ein laufender Angriff: step() liefert false, wenn er vorbei ist; Koordinaten in Weltpixeln */
export interface Actor { step(): boolean; draw(ctx: CanvasRenderingContext2D, x0: number): void }
export interface World { sim: Sim; fx: Fx; add(a: Actor): void; /** linke/obere/rechte Kante des sichtbaren Bereichs */ view(): { left: number; top: number; right: number } }

const solid = (sim: Sim, x: number, y: number) => {
  const X = Math.round(x), Y = Math.round(y);
  if (X < 0 || Y < 0 || X >= sim.w || Y >= sim.h) return Y >= sim.h;
  const t = sim.type[Y * sim.w + X]; return !!t && E[t].state !== 'gas';
};
const rect = (c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, col: string) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
const disc = (c: CanvasRenderingContext2D, x: number, y: number, r: number, col: string) => { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); };

function boom(w: World, x: number, y: number, wp: Weapon, smoke = 1) {
  const X = Math.max(0, Math.min(w.sim.w - 1, Math.round(x))), Y = Math.max(0, Math.min(w.sim.h - 1, Math.round(y)));
  strike(w.sim, X, Y, wp); w.fx.explosion(X, Y, wp.r, smoke);
}

/** Flugbahn von a nach b in n Bildern mit Bogenhöhe `arc` */
function thrown(w: World, tx: number, ty: number, n: number, arc: number, look: (c: CanvasRenderingContext2D, x: number, y: number, t: number) => void, land: (x: number, y: number) => void, trail?: (x: number, y: number) => void): Actor {
  const sx = Math.max(w.view().left + 4, tx - 70), sy = ty - 20;
  let t = 0, x = sx, y = sy;
  return {
    step() {
      t++; const k = t / n; x = sx + (tx - sx) * k; y = sy + (ty - sy) * k - Math.sin(k * Math.PI) * arc;
      trail?.(x, y);
      if (t >= n || (k > 0.3 && solid(w.sim, x, y))) { land(x, y); return false; }
      return true;
    },
    draw(c, x0) { look(c, x - x0, y, t); },
  };
}

/** Zünder: liegt `n` Bilder sichtbar da, dann Explosion */
function fused(w: World, x: number, y: number, n: number, wp: Weapon, look: (c: CanvasRenderingContext2D, x: number, y: number, left: number) => void, spark?: (left: number) => void): Actor {
  let t = n;
  return { step() { spark?.(t); if (--t > 0) return true; boom(w, x, y, wp); return false; }, draw(c, x0) { look(c, x - x0, y, t); } };
}

/** Fallende Bombe mit Schwerkraft */
function bomb(w: World, x: number, y: number, vx: number, vy: number, hit: (x: number, y: number) => void, size = 2): Actor {
  return {
    step() {
      vy += 0.08; const n = Math.ceil(Math.max(Math.abs(vx), Math.abs(vy)));
      for (let k = 0; k < n; k++) { x += vx / n; y += vy / n; if (y > 0 && solid(w.sim, x, y)) { hit(x, y); return false; } }
      return y < w.sim.h;
    },
    draw(c, x0) { rect(c, x - x0 - size / 2, y - size * 2, size, size * 2.4, '#2c2f36'); rect(c, x - x0 - size, y - size * 2.4, size * 2, size * 0.6, '#5a5f6a'); rect(c, x - x0 - size / 2, y, size, 1, '#d33'); },
  };
}

const LAUNCH: ((w: World, x: number, y: number, wp: Weapon) => void)[] = [
  // Hammer: schwingt herab
  (w, x, y, wp) => {
    let t = 0;
    w.add({
      step() { t++; if (t === 10) { strike(w.sim, x, y, wp); w.fx.sparks(x, y, 10, 0.6); w.fx.smoke(x, y, 2, 0, -0.1, 60); w.fx.shake = 3; } return t < 18; },
      draw(c, x0) { c.save(); c.translate(x - x0 - 8, y + 2); c.rotate(-1.9 + Math.min(1, (t / 10) ** 2) * 1.9 + 0); rect(c, 0, -1.5, 10, 1.5, '#8a5a32'); rect(c, 7, -5, 5, 8, '#9aa0aa'); rect(c, 7, -5, 5, 1.5, '#d5d9e0'); c.restore(); },
    });
  },
  // Abrissbirne: Kranausleger, Kugel pendelt heran
  (w, x, y, wp) => {
    let t = 0; const L = 55, px = x, py = y - L;
    const angle = () => -1.15 * Math.cos(Math.min(1.25, t / 40) * Math.PI * 0.5) * (t < 40 ? 1 : 0) + (t >= 40 ? Math.sin((t - 40) / 12) * 0.35 * Math.max(0, 1 - (t - 40) / 40) : 0);
    w.add({
      step() { t++; if (t === 40) { boomless(w, x, y, wp); } return t < 80; },
      draw(c, x0) {
        const a = angle(), bx = px + Math.sin(a) * L - x0, by = py + Math.cos(a) * L;
        rect(c, px - x0 - 45, py - 3, 48, 2, '#e3b21b'); rect(c, px - x0 - 45, py - 3, 3, 60, '#c79a12');
        c.strokeStyle = '#b9bdc6'; c.lineWidth = 0.8; c.beginPath(); c.moveTo(px - x0, py - 1); c.lineTo(bx, by); c.stroke();
        disc(c, bx, by, 4.5, '#1f2127'); disc(c, bx - 1.4, by - 1.4, 1.4, '#6d727e');
      },
    });
  },
  // Granate: geworfen, blinkt, explodiert
  (w, x, y, wp) => w.add(thrown(w, x, y, 45, 30, (c, X, Y, t) => { disc(c, X, Y, 2.2, '#3f5a2a'); rect(c, X + Math.cos(t / 3) - 0.5, Y + Math.sin(t / 3) * 2 - 2.5, 1.5, 1.5, '#c9c9c9'); },
    (X, Y) => w.add(fused(w, X, Y - 1, 40, wp, (c, a, b, left) => { disc(c, a, b, 2.2, '#3f5a2a'); if (left % 10 < 5) disc(c, a, b - 2, 1, '#ff3b30'); })))),
  // Dynamit: Bündel mit brennender Lunte
  (w, x, y, wp) => w.add(fused(w, x, y, 80, wp,
    (c, a, b, left) => { for (let k = -1; k <= 1; k++) { rect(c, a + k * 2 - 0.8, b - 5, 1.6, 6, '#c92a2a'); } rect(c, a - 3, b - 3, 6, 1.2, '#2b2b2b'); rect(c, a, b - 5 - left / 12, 0.7, left / 12, '#d8c38a'); disc(c, a + 0.3, b - 5 - left / 12, 1.2, '#ffd54a'); },
    (left) => { w.fx.sparks(x, y - 5 - left / 12, 1, 0.4); })),
  // Brandbombe: Molotowflasche zieht eine Flammenspur
  (w, x, y, wp) => w.add(thrown(w, x, y, 48, 40, (c, X, Y, t) => { c.save(); c.translate(X, Y); c.rotate(t / 5); rect(c, -1.2, -3, 2.4, 5, '#4f8f5a'); rect(c, -0.6, -5, 1.2, 2, '#d9c9a0'); c.restore(); },
    (X, Y) => { boom(w, X, Y, wp, 1.4); for (let k = 0; k < 40; k++) w.fx.fire(X + (Math.random() - 0.5) * 30, Y - Math.random() * 3, 1.5 + Math.random() * 3, (Math.random() - 0.5) * 0.3, -0.05, 60 + Math.random() * 120); },
    (X, Y) => w.fx.fire(X, Y - 4, 1.6, 0, -0.1, 16))),
  // Rakete: kommt waagrecht herein, beschleunigt, Rauchfahne
  (w, x, y, wp) => {
    let X = w.view().left - 8, v = 1.2; const Y = (X2: number) => y - Math.max(0, x - X2) * 0.15;
    w.add({
      step() {
        v = Math.min(6, v + 0.12);
        for (let k = 0; k < Math.ceil(v); k++) { X += v / Math.ceil(v); if (X >= x || solid(w.sim, X + 5, Y(X))) { boom(w, Math.min(X + 5, x), Y(X), wp); return false; } }
        w.fx.smoke(X - 8, Y(X), 2, -0.15, -0.05, 90, 220); w.fx.fire(X - 6, Y(X), 1.8, -0.5, 0, 9);
        return true;
      },
      draw(c, x0) { const a = X - x0, b = Y(X); rect(c, a - 5, b - 1.5, 10, 3, '#d9dde4'); rect(c, a + 5, b - 1, 2.5, 2, '#d33'); rect(c, a - 6, b - 3, 2.5, 6, '#d33'); },
    });
  },
  // Fliegerbombe: Flugzeug wirft drei kleine Bomben
  (w, x, y, wp) => {
    const v = w.view(), alt = Math.max(8, v.top + 14); let px = v.left - 20, dropped = 0; const vx = 3;
    const fall = (tx: number) => Math.sqrt((2 * Math.max(10, y - alt)) / 0.08) * vx * 0.35;
    w.add({
      step() {
        px += vx;
        const tx = x + (dropped - 1) * 18;
        if (dropped < 3 && px >= tx - fall(tx)) { dropped++; w.add(bomb(w, px, alt + 5, vx * 0.35, 0, (X, Y) => boom(w, X, Y, wp))); }
        return px < v.right + 30;
      },
      draw(c, x0) { const a = px - x0; rect(c, a - 12, alt - 2, 22, 5, '#8b93a3'); disc(c, a + 10, alt + 0.5, 2.5, '#8b93a3'); rect(c, a - 4, alt + 1, 8, 7, '#6b7385'); rect(c, a - 13, alt - 8, 4, 7, '#6b7385'); rect(c, a + 5, alt - 1, 4, 2, '#8fd3ff'); },
    });
  },
  // Streubombe: Behälter öffnet sich in der Luft in acht Bomblets
  (w, x, y, wp) => {
    let Y = w.view().top - 6; const open = Y + (y - Y) * 0.5;
    w.add({
      step() {
        Y += 2.2;
        if (Y < open && !solid(w.sim, x, Y)) return true;
        w.fx.smoke(x, Y, 4, 0, 0, 80, 230); w.fx.sparks(x, Y, 14, 1);
        for (let k = 0; k < 8; k++) w.add(bomb(w, x, Y, (k - 3.5) * 0.28, -0.4 - Math.random() * 0.5, (X, B) => boom(w, X, B, wp, 0.6), 1.4));
        return false;
      },
      draw(c, x0) { rect(c, x - x0 - 3, Y - 8, 6, 11, '#57606f'); rect(c, x - x0 - 3, Y - 4, 6, 1.5, '#f2c400'); },
    });
  },
  // Meteor: glühender Brocken mit Feuerschweif, schräg von oben
  (w, x, y, wp) => {
    let t = 0; const n = 70, sx = x + 110, sy = y - 210; let X = sx, Y = sy;
    w.add({
      step() {
        t++; X = sx + ((x - sx) * t) / n; Y = sy + ((y - sy) * t) / n;
        w.fx.fire(X + 4, Y - 7, 5 + Math.random() * 3, 0.2, -0.4, 26); if (t % 2) w.fx.smoke(X + 8, Y - 14, 4, 0.1, -0.2, 200, 170);
        if (t >= n || (t > 20 && solid(w.sim, X, Y + 7))) { boom(w, X, Math.min(y, Y + 7), wp, 1.8); return false; }
        return true;
      },
      draw(c, x0) { disc(c, X - x0, Y, 8, '#4a2c20'); disc(c, X - x0 - 2, Y + 2, 5, '#ff6a1a'); disc(c, X - x0 - 3, Y + 3, 2.5, '#ffd27a'); },
    });
  },
  // Atombombe: sinkt am Fallschirm, Blitz, Druckwelle, Atompilz
  (w, x, y, wp) => {
    let Y = w.view().top;
    w.add({
      step() {
        Y += 1.1;
        if (Y < y && !solid(w.sim, x, Y + 7)) return true;
        const at = Math.min(y, Y + 7);
        strike(w.sim, x, Math.round(at), wp); w.fx.explosion(x, at, 60, 1); w.fx.mushroom(x, at);
        let t = 0; // Nachbeben: zweite und dritte Druckwelle
        w.add({ step() { t++; if (t === 12 || t === 28) { w.sim.addPressure(x - t * 2, Math.round(at) - 6, 100); w.sim.addPressure(x + t * 2, Math.round(at) - 6, 100); } return t < 30; }, draw() {} });
        return false;
      },
      draw(c, x0) {
        const a = x - x0;
        c.fillStyle = '#e8e4d8'; c.beginPath(); c.arc(a, Y - 16, 9, Math.PI, 0); c.fill();
        c.strokeStyle = '#aaa'; c.lineWidth = 0.5; c.beginPath(); c.moveTo(a - 9, Y - 16); c.lineTo(a, Y - 6); c.lineTo(a + 9, Y - 16); c.stroke();
        disc(c, a, Y, 4.5, '#3b4230'); rect(c, a - 4, Y - 7, 8, 3, '#2c3224'); rect(c, a - 4.5, Y - 1, 9, 1.5, '#f2c400');
      },
    });
  },
];

/** Abrissbirne: Wucht ohne Feuerball */
function boomless(w: World, x: number, y: number, wp: Weapon) {
  strike(w.sim, x, y, wp); w.fx.sparks(x, y, 14, 0.8); w.fx.shake = 6;
  for (let k = 0; k < 6; k++) w.fx.smoke(x + (Math.random() - 0.5) * 8, y + (Math.random() - 0.5) * 6, 2 + Math.random() * 2, (Math.random() - 0.5) * 0.4, -0.1, 110);
}

export const launch = (w: World, k: number, x: number, y: number) => LAUNCH[k](w, x, y, WEAPONS[k]);
