/** City Destroy – Angriffe: jede Waffe hat eigene Bilder (art.ts); Feuer, Rauch und Druck sind echte Stoffe (matter.ts). */
import { ELEMENTS as E, ID } from '../sim/elements';
import type { Sim } from '../sim/engine';
import { BOMB, BOMBER, BOMBLET, CANISTER, DYNAMITE, GRENADE, GRENADE_ARMED, HAMMER, IRON_BALL, METEOR, MOLOTOV, NUKE, ROCKET, SHELL, SPARK, blit, type Art } from './art';
import { Cam, blastPressure, fire, put, shockFront, smoke } from './matter';
import { WEAPONS, strike, type Weapon } from './weapons';

/** Ein laufender Angriff: step() liefert false, wenn er vorbei ist; Koordinaten in Weltpixeln */
export interface Actor { step(): boolean; draw(ctx: CanvasRenderingContext2D, x0: number): void }
export interface World { sim: Sim; cam: Cam; add(a: Actor): void; /** linke/obere/rechte Kante des sichtbaren Bereichs */ view(): { left: number; top: number; right: number } }

const solid = (sim: Sim, x: number, y: number) => {
  const X = Math.round(x), Y = Math.round(y);
  if (X < 0 || Y < 0 || X >= sim.w || Y >= sim.h) return Y >= sim.h;
  const t = sim.type[Y * sim.w + X]; return !!t && E[t].state !== 'gas';
};
/** Pixelgerade (für Ketten, Ausleger, Leinen) */
function line(c: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, col: string, dash = 0) {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1)) * 2));
  c.fillStyle = col;
  for (let k = 0; k <= n; k++) if (!dash || k % (dash * 2) < dash) c.fillRect(Math.round((x1 + ((x2 - x1) * k) / n) * 2) / 2, Math.round((y1 + ((y2 - y1) * k) / n) * 2) / 2, 0.5, 0.5);
}

/** Echtes Feuer und echter Rauch der Waffe an (x, y); wird beim Feuer-Werfer breit am Boden verteilt */
function burst(w: World, x: number, y: number, wp: Weapon, part = 1) {
  const r = wp.r;
  fire(w.sim, x, y, Math.max(3, r * 0.8), Math.round(wp.flames * part), 0.4 + r / 18, 14 + r);
  smoke(w.sim, x, y - r * 0.3, Math.max(4, r * 1.1), Math.round(wp.fumes * part), 0.2 + r / 40, -0.3, 350 + r * 8);
}
function boom(w: World, x: number, y: number, wp: Weapon) {
  const X = Math.max(0, Math.min(w.sim.w - 1, Math.round(x))), Y = Math.max(0, Math.min(w.sim.h - 1, Math.round(y)));
  strike(w.sim, X, Y, wp); burst(w, X, Y, wp);
  if (wp.p >= 40) for (const s of [-1, 1] as const) w.add(shockFront(w.sim, X + s * Math.min(wp.r, 40), Y, s, wp.p));
  if (wp.p) w.cam.hit(Math.min(1, wp.p / 800), Math.min(20, 1 + wp.p / 50));
}

/** Wurf von links in n Bildern mit Bogenhöhe `arc` */
function thrown(w: World, tx: number, ty: number, n: number, arc: number, look: (t: number) => Art, land: (x: number, y: number) => void, trail?: (x: number, y: number, t: number) => void): Actor {
  const sx = Math.max(w.view().left + 4, tx - 80), sy = ty - 24;
  let t = 0, x = sx, y = sy;
  return {
    step() {
      t++; const k = t / n; x = sx + (tx - sx) * k; y = sy + (ty - sy) * k - Math.sin(k * Math.PI) * arc;
      trail?.(x, y, t);
      if (t >= n || (k > 0.3 && solid(w.sim, x, y))) { land(x, y); return false; }
      return true;
    },
    draw(c, x0) { blit(c, look(t), x - x0, y); },
  };
}

/** Zünder: liegt `n` Bilder sichtbar da, dann Explosion */
function fused(w: World, x: number, y: number, n: number, wp: Weapon, look: (c: CanvasRenderingContext2D, x: number, y: number, left: number) => void, spark?: (left: number) => void): Actor {
  let t = n;
  return { step() { spark?.(t); if (--t > 0) return true; boom(w, x, y, wp); return false; }, draw(c, x0) { look(c, x - x0, y, t); } };
}

/** Fallende Bombe mit Schwerkraft; das Bild kippt mit der Flugbahn */
function bomb(w: World, x: number, y: number, vx: number, vy: number, hit: (x: number, y: number) => void, art?: Art[]): Actor {
  let t = 0;
  return {
    step() {
      t++; vy += 0.08; const n = Math.ceil(Math.max(Math.abs(vx), Math.abs(vy)));
      for (let k = 0; k < n; k++) { x += vx / n; y += vy / n; if (y > 0 && solid(w.sim, x, y)) { hit(x, y); return false; } }
      return y < w.sim.h;
    },
    draw(c, x0) {
      if (art) { blit(c, art[(t >> 3) % art.length], x - x0, y); return; }
      const steep = Math.atan2(vy, Math.abs(vx));
      blit(c, BOMB[steep < 0.5 ? 0 : steep < 1.15 ? 1 : 2], x - x0, y - 2, vx < 0);
    },
  };
}

const LAUNCH: ((w: World, x: number, y: number, wp: Weapon) => void)[] = [
  // Vorschlaghammer: ausholen, schwingen, aufschlagen
  (w, x, y, wp) => {
    let t = 0;
    w.add({
      step() {
        t++;
        if (t === 14) { strike(w.sim, x, y, wp); for (let k = 0; k < 14; k++) if (!solid(w.sim, x, y - 1) && x > 0 && x < w.sim.w - 1) w.sim.spawnDust((y - 1 - (k % 3)) * w.sim.w + x + (k % 5) - 2, (Math.random() - 0.5) * 3, -Math.random()); w.cam.hit(0, 3); }
        return t < 24;
      },
      draw(c, x0) {
        const f = t < 9 ? 0 : t < 13 ? 1 : 2;
        blit(c, HAMMER[f], x - x0 - [7, 4, 4][f], y - [7, 6, 0][f]);
      },
    });
  },
  // Abrissbirne: Ausleger, Kette, Kugel pendelt heran
  (w, x, y, wp) => {
    let t = 0; const L = 55, px = x, py = y - L;
    const angle = () => (t < 40 ? -1.15 * Math.cos((t / 40) * Math.PI * 0.5) : Math.sin((t - 40) / 12) * 0.35 * Math.max(0, 1 - (t - 40) / 40));
    w.add({
      step() {
        t++;
        if (t === 40) { strike(w.sim, x, y, wp); smoke(w.sim, x, y, 7, 50, 0.6, -0.1, 160); w.cam.hit(0, 7); }
        return t < 85;
      },
      draw(c, x0) {
        const a = angle(), ax = px - x0, bx = ax + Math.sin(a) * L, by = py + Math.cos(a) * L;
        for (const dy of [-4, -1.5]) line(c, ax - 48, py + dy, ax + 3, py + dy, '#f2c230');
        for (let k = -48; k < 0; k += 5) { line(c, ax + k, py - 4, ax + k + 2.5, py - 1.5, '#b98d14'); line(c, ax + k + 2.5, py - 1.5, ax + k + 5, py - 4, '#b98d14'); }
        for (const dx of [-48, -45]) line(c, ax + dx, py - 4, ax + dx, py + 62, '#d9a91c');
        line(c, ax, py - 1, bx, by - 4, '#d9dee8', 3); line(c, ax, py - 1, bx, by - 4, '#6b7385');
        blit(c, IRON_BALL, bx, by);
      },
    });
  },
  // Handgranate: geworfen und überschlägt sich, blinkt, explodiert
  (w, x, y, wp) => w.add(thrown(w, x, y, 45, 30, (t) => GRENADE[(t >> 2) % 4], (X, Y) => w.add(fused(w, X, Y - 2, 40, wp, (c, a, b, left) => blit(c, left % 10 < 5 ? GRENADE_ARMED : GRENADE[0], a, b))))),
  // Dynamitbündel: fällt auf die Fläche darunter, die Lunte brennt herunter
  (w, x, cy, wp) => { let y = cy; while (y < w.sim.h - 4 && !solid(w.sim, x, y + 4)) y++; w.add(fused(w, x, y - 3, 90, wp,
    (c, a, b, left) => {
      blit(c, DYNAMITE, a, b);
      const len = left / 10;
      line(c, a, b - 3, a + Math.sin(len) * 1.5, b - 3 - len, '#cfc8b4');
      blit(c, SPARK[(left >> 2) & 1], a + Math.sin(len) * 1.5, b - 3 - len);
    },
    (left) => { if (left % 9 === 0) put(w.sim, ID.FIRE, x, y - 7 - left / 10, 8, 500, 0, -0.5); })); },
  // Brandflasche: überschlägt sich, zieht Flammen, zerplatzt zu einem Feuerteppich
  (w, x, y, wp) => w.add(thrown(w, x, y, 48, 40, (t) => MOLOTOV[(t >> 2) % 4],
    (X, Y) => {
      boom(w, X, Y, wp);
      for (let k = -18; k <= 18; k += 3) fire(w.sim, X + k, Y - 2, 2.5, 9, 0.3, 90);
    },
    (X, Y, t) => { if (t % 2 === 0) fire(w.sim, X, Y - 3, 1.5, 2, 0.2, 14); })),
  // Rakete: kommt flach herein, beschleunigt, echte Rauchfahne
  (w, x, y, wp) => {
    let X = w.view().left - 14, v = 1.2, t = 0; const Y = (X2: number) => y - Math.max(0, x - X2) * 0.15;
    w.add({
      step() {
        t++; v = Math.min(6, v + 0.12);
        for (let k = 0; k < Math.ceil(v); k++) { X += v / Math.ceil(v); if (X >= x || solid(w.sim, X + 7, Y(X))) { boom(w, Math.min(X + 7, x), Y(X), wp); return false; } }
        smoke(w.sim, X - 10, Y(X), 2, 9, 0.2, -0.05, 160); fire(w.sim, X - 8, Y(X), 1, 2, 0.3, 6);
        return true;
      },
      draw(c, x0) { blit(c, ROCKET[(t >> 1) & 1], X - x0, Y(X)); },
    });
  },
  // Bomber: fliegt über den Bildschirm und wirft drei Bomben
  (w, x, y, wp) => {
    const v = w.view(), alt = Math.max(12, v.top + 16); let px = v.left - 24, dropped = 0, t = 0; const vx = 2.4;
    const lead = () => Math.sqrt((2 * Math.max(10, y - alt)) / 0.08) * vx * 0.35;
    w.add({
      step() {
        t++; px += vx;
        if (dropped < 3 && px >= x + (dropped - 1) * 22 - lead()) { dropped++; w.add(bomb(w, px, alt + 6, vx * 0.35, 0, (X, Y) => boom(w, X, Y, wp))); }
        if (t % 3 === 0) smoke(w.sim, px - 16, alt, 1, 1, 0.1, 0, 90);
        return px < v.right + 36;
      },
      draw(c, x0) { blit(c, BOMBER[t & 1], px - x0, alt); },
    });
  },
  // Stahlregen: Behälter bricht in der Luft auf, acht Bomblets streuen
  (w, x, y, wp) => {
    let Y = w.view().top - 8; const open = Y + (y - Y) * 0.5;
    w.add({
      step() {
        Y += 2.2;
        if (Y < open && !solid(w.sim, x, Y)) return true;
        smoke(w.sim, x, Y, 5, 60, 0.7, 0, 140); fire(w.sim, x, Y, 3, 25, 1, 10);
        for (let k = 0; k < 8; k++) w.add(bomb(w, x, Y, (k - 3.5) * 0.28, -0.4 - Math.random() * 0.5, (X, B) => boom(w, X, B, wp), BOMBLET));
        for (const side of [-1, 1]) { let sx = x, sy = Y, svy = -1; w.add({ step() { sx += side * 0.8; sy += svy += 0.1; return sy < w.sim.h && !solid(w.sim, sx, sy); }, draw(c, x0) { blit(c, SHELL, sx - x0 + side * 2, sy, side > 0); } }); }
        return false;
      },
      draw(c, x0) { blit(c, CANISTER, x - x0, Y); },
    });
  },
  // Meteor: glühender Brocken mit echtem Feuerschweif, schräg von oben
  (w, x, y, wp) => {
    let t = 0; const n = 75, sx = x + 120, sy = y - 220; let X = sx, Y = sy;
    w.add({
      step() {
        t++; X = sx + ((x - sx) * t) / n; Y = sy + ((y - sy) * t) / n;
        fire(w.sim, X + 4, Y - 8, 6, 26, 0.6, 16); smoke(w.sim, X + 9, Y - 17, 5, 14, 0.2, -0.2, 260);
        if (t >= n || (t > 20 && solid(w.sim, X, Y + 8))) { boom(w, X, Math.min(y, Y + 8), wp); return false; }
        return true;
      },
      draw(c, x0) { blit(c, METEOR[(t >> 2) % 3], X - x0, Y); },
    });
  },
  // Atombombe am Fallschirm: Blitz, Druckwellen, Pilz aus echtem Rauch und Feuer
  (w, x, y, wp) => {
    let Y = w.view().top, t = 0;
    w.add({
      step() {
        t++; Y += 1.1;
        if (Y < y && !solid(w.sim, x, Y + 6)) return true;
        const at = Math.round(Math.min(y, Y + 6));
        boom(w, x, at, wp); w.cam.hit(1.6, 26);
        w.add(mushroom(w, x, at));
        w.add(dome(w, x, at));
        return false;
      },
      draw(c, x0) {
        const a = x - x0 + Math.round(Math.sin(t / 25) * 2);
        blit(c, NUKE.chute, a, Y - 20);
        blit(c, NUKE.bomb, a, Y - 4);
      },
    });
  },
];

/** Riesige Rauchkuppel: wächst vom Einschlag aus, bis sie alles füllt */
function dome(w: World, x: number, at: number): Actor {
  let t = 0;
  return {
    step() {
      t++;
      const R = Math.min(300, 30 + t * 2.4);
      for (let k = 0; k < 380; k++) {
        const a = Math.PI * Math.random(), d = Math.sqrt(Math.random()), c = Math.cos(a), s = Math.sin(a);
        put(w.sim, ID.SMKE, x + c * d * R, at - s * d * R, 700 + Math.random() * 600, 70, c * d * 0.5, -s * d * 0.3);
      }
      return t < 170;
    },
    draw() {},
  };
}

/** Atompilz: Bodenwalze, Stiel und ein aufsteigender, breiter werdender Hut; dazu zwei Nachbeben */
function mushroom(w: World, x: number, at: number): Actor {
  let t = 0;
  const rnd = () => Math.random() * 2 - 1;
  return {
    step() {
      t++;
      if (t === 14 || t === 34) for (const s of [-1, 1]) blastPressure(w.sim, x + s * t * 3, at - 8, 1200, 80);
      if (t < 50) for (const s of [-1, 1]) smoke(w.sim, x + s * t * 2.4, at - 4, 5, 18, 0.3, -0.05, 420);
      const top = Math.max(78, at - 24 - t * 1.1), r = 14 + Math.min(46, t * 0.4);
      // Stiel: schmaler als der Hut
      for (let k = 0; k < 16; k++) put(w.sim, ID.SMKE, x + rnd() * (4 + Math.random() * 4), top + Math.random() * (at - top), 500 + Math.random() * 400, 70, rnd() * 0.05, -0.12);
      // Hut: flache Kuppe mit zwei nach außen und unten rollenden Wülsten
      for (let k = 0; k < 46; k++) { const a = rnd(), b = rnd(); if (a * a + b * b < 1) put(w.sim, ID.SMKE, x + a * r, top + b * r * 0.42, 500 + Math.random() * 500, 70, a * 0.2, -0.08); }
      for (const side of [-1, 1]) for (let k = 0; k < 8; k++) put(w.sim, ID.SMKE, x + side * r * (0.8 + Math.random() * 0.25), top + r * 0.2 + rnd() * r * 0.2, 500, 70, side * 0.2, 0.22);
      if (t < 90) fire(w.sim, x + rnd() * r * 0.4, top + rnd() * 4, r * 0.25, 10, 0.3, 22);
      return t < 220;
    },
    draw() {},
  };
}

/** Sprengsätze lassen sich nur in Luft setzen; die Schlagwerkzeuge (Hammer, Abrissbirne) dürfen auf Material zielen */
export const canPlace = (sim: Sim, k: number, x: number, y: number) => WEAPONS[k].cat === 0 || !solid(sim, x, y);
export const launch = (w: World, k: number, x: number, y: number) => LAUNCH[k](w, x, y, WEAPONS[k]);
