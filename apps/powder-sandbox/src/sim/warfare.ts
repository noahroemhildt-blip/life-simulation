import type { Sim } from './engine';
import { STATE, S_POWDER, S_SOLID } from './engine';
import { ID } from './elements';
import { drawSoldier, type Pose, type Soldier } from './soldier-art';
import { drawChute, drawVehicle, IDLE, type Vehicle } from './vehicle-art';
import { drawFire, drawFx, fxLife, pixelDisc, type Fx, type FxKind } from './combat-fx';

export type CombatKind = Soldier | Vehicle;
export type CombatTeam = 1 | 2;

export interface CombatUnit {
  kind: CombatKind;
  team: CombatTeam;
  x: number;
  y: number;
  dir: -1 | 1;
  hp: number;
  cooldown: number;
  /** nur für die Animation: Alter, gelaufene Schritte, Schritte seit dem letzten Schuss, Gegner im Visier */
  age?: number; walk?: number; shot?: number; aim?: boolean; up?: boolean;
  /** Fallschirmjäger in der Luft; Zahl der bisher abgegebenen Schüsse */
  chute?: boolean; fired?: number;
}

/** Gefallene Soldaten: nur Darstellung (Sturz, liegen, verblassen) */
interface Fallen { kind: Soldier; team: CombatTeam; x: number; y: number; dir: -1 | 1; age: number }
/** Wracks: Fluggeräte stürzen erst ab, dann brennen sie aus */
interface Wreck { kind: Vehicle; team: CombatTeam; x: number; y: number; dir: -1 | 1; age: number; vx: number; vy: number; falling: boolean }
interface Scene { fallen: Fallen[]; wrecks: Wreck[]; fx: Fx[]; time: number; seed: number }
const FALLEN_TICKS = 60, WRECK_TICKS = 160, FX_LIMIT = 220, WRECK_LIMIT = 24;
const scenes = new WeakMap<CombatUnit[], Scene>();
const sceneOf = (units: CombatUnit[]) => {
  let s = scenes.get(units);
  if (!s) scenes.set(units, (s = { fallen: [], wrecks: [], fx: [], time: 0, seed: 1 }));
  return s;
};
const addFx = (s: Scene, kind: FxKind, x: number, y: number, size: number) => {
  if (s.fx.length >= FX_LIMIT) s.fx.shift();
  s.fx.push({ kind, x, y, size, age: 0, seed: s.seed++ });
};

/** Alle Einheiten, Geschosse, Gefallenen, Wracks und Effekte entfernen */
export function clearCombat(units: CombatUnit[], shots: CombatShot[]) {
  units.length = 0; shots.length = 0; scenes.delete(units);
}

export type Ammo = 'bullet' | 'shell' | 'rocket' | 'arty' | 'bomb';
export interface CombatShot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  team: CombatTeam;
  damage: number;
  radius: number;
  life: number;
  ammo?: Ammo;
  /** Fallbeschleunigung für Bogengeschosse und Bomben */
  g?: number;
}

export const COMBAT_UNIT_LIMIT = 96;
export const COMBAT_SHOT_LIMIT = 192;

interface Stats {
  width: number; height: number; speed: number; range: number; rate: number; shotSpeed: number; hp: number; damage: number; blast: number;
  /** Mündung relativ zur Einheit (vorwärts, über der Grundlinie) und Höhe der Teamfarbe */
  muzzle?: [number, number]; mark?: number; ammo?: Ammo;
  air?: boolean; hitsAir?: boolean; turns?: boolean; hold?: boolean; minRange?: number; up?: number; down?: number;
}

const UNIT_STATS: Record<CombatKind, Stats> = {
  infantry: { width: 7, height: 11, speed: 0.7, range: 74, rate: 24, shotSpeed: 5.2, hp: 1, damage: 1, blast: 0, hitsAir: true, up: 0.85 },
  sniper: { width: 7, height: 11, speed: 0.55, range: 156, rate: 72, shotSpeed: 9, hp: 1, damage: 1, blast: 0, hitsAir: true, up: 0.85 },
  'machine-gunner': { width: 8, height: 12, speed: 0.5, range: 100, rate: 8, shotSpeed: 6.2, hp: 1, damage: 1, blast: 0, hitsAir: true, up: 0.85 },
  rocketeer: { width: 8, height: 11, speed: 0.5, range: 120, rate: 64, shotSpeed: 3.8, hp: 1, damage: 3, blast: 6, hitsAir: true, up: 0.95, muzzle: [6, 8], ammo: 'rocket' },
  tank: { width: 23, height: 13, speed: 0.42, range: 144, rate: 48, shotSpeed: 7.4, hp: 5, damage: 3, blast: 7, muzzle: [12, 10.5], mark: 18, ammo: 'shell' },
  artillery: { width: 18, height: 12, speed: 0.2, range: 260, rate: 90, shotSpeed: 3.2, hp: 3, damage: 4, blast: 10, muzzle: [13, 15], mark: 18, ammo: 'arty', minRange: 40 },
  bunker: { width: 24, height: 12, speed: 0, range: 120, rate: 6, shotSpeed: 6.5, hp: 10, damage: 1, blast: 0, muzzle: [13, 6], mark: 19, hitsAir: true, turns: true, up: 0.85 },
  drone: { width: 12, height: 8, speed: 0.8, range: 90, rate: 18, shotSpeed: 5.5, hp: 2, damage: 1, blast: 0, muzzle: [5, 2.5], mark: 10, air: true, hitsAir: true, turns: true, hold: true, up: 0.4, down: 1 },
  helicopter: { width: 30, height: 13, speed: 0.65, range: 125, rate: 10, shotSpeed: 6, hp: 8, damage: 1, blast: 0, muzzle: [13, 3.5], mark: 17, air: true, hitsAir: true, turns: true, hold: true, up: 0.4, down: 0.9 },
  jet: { width: 32, height: 9, speed: 2.2, range: 160, rate: 22, shotSpeed: 7, hp: 5, damage: 3, blast: 6, muzzle: [4, 1], mark: 12, ammo: 'rocket', air: true, hitsAir: true, up: 0.4, down: 0.9 },
  bomber: { width: 34, height: 11, speed: 1, range: 0, rate: 9, shotSpeed: 0, hp: 9, damage: 4, blast: 11, muzzle: [1, 1], mark: 15, ammo: 'bomb', air: true },
};
const SOLDIERS = new Set<CombatKind>(['infantry', 'sniper', 'machine-gunner', 'rocketeer']);
const isSoldier = (kind: CombatKind): kind is Soldier => SOLDIERS.has(kind);
const BOMB_G = 0.18, ARTY_G = 0.14;

const isSolid = (sim: Sim, x: number, y: number) => {
  if (x < 0 || y < 0 || x >= sim.w || y >= sim.h) return true;
  const t = sim.type[y * sim.w + x];
  return t !== 0 && (STATE[t] === S_SOLID || STATE[t] === S_POWDER || t === ID.WALL);
};

const isClear = (sim: Sim, x: number, feet: number, width: number, height: number) => {
  const left = Math.floor(x - width / 2), right = Math.ceil(x + width / 2);
  for (let py = feet - height; py < feet; py++) {
    for (let px = left; px <= right; px++) if (isSolid(sim, px, py)) return false;
  }
  return true;
};

function openFeet(sim: Sim, x: number, y: number, unit: Pick<CombatUnit, 'kind'>, units: CombatUnit[], skip = -1): number | null {
  const { width, height } = UNIT_STATS[unit.kind];
  for (let d = 0; d <= 12; d++) {
    for (const feet of d === 0 ? [y] : [y - d, y + d]) {
      if (feet <= height || feet >= sim.h || !isClear(sim, x, feet, width, height) || !isSolid(sim, Math.round(x), feet)) continue;
      if (!occupied(units, x, feet, unit.kind, skip)) return feet;
    }
  }
  return null;
}

/** Steht dort schon eine Bodeneinheit? */
function occupied(units: CombatUnit[], x: number, feet: number, kind: CombatKind, skip: number) {
  const { width, height } = UNIT_STATS[kind];
  for (let i = 0; i < units.length; i++) {
    if (i === skip) continue;
    const other = units[i], stats = UNIT_STATS[other.kind];
    if (stats.air || other.chute) continue;
    if (Math.abs(other.x - x) < (stats.width + width) * 0.5 && Math.abs(other.y - feet) < Math.min(stats.height, height) * 0.75) return true;
  }
  return false;
}

function teamDir(units: CombatUnit[], team: CombatTeam): -1 | 1 {
  let right = 0, left = 0;
  for (const other of units) if (other.team === team) other.dir > 0 ? right++ : left++;
  return right === left ? (team === 1 ? 1 : -1) : right > left ? 1 : -1;
}

export function spawnCombatUnit(sim: Sim, units: CombatUnit[], kind: CombatKind, team: CombatTeam, x: number, y: number): boolean {
  if (units.length >= COMBAT_UNIT_LIMIT) return false;
  const { width, height, air, hp } = UNIT_STATS[kind];
  const add = (ux: number, uy: number, extra?: Partial<CombatUnit>) => {
    units.push({ kind, team, x: ux, y: uy, dir: teamDir(units, team), hp, cooldown: 0, ...extra });
    addFx(sceneOf(units), 'deploy', ux, uy - (air || extra?.chute ? height / 2 : 0), air ? 6 : 8);
    return true;
  };

  if (air) {
    x = Math.max(Math.ceil(width / 2) + 2, Math.min(sim.w - Math.ceil(width / 2) - 3, Math.round(x)));
    const from = Math.max(height + 1, Math.min(sim.h - 1, Math.round(y + height / 2)));
    for (let feet = from; feet > height && feet > from - 60; feet--) if (isClear(sim, x, feet, width, height)) return add(x, feet);
    return false;
  }

  x = Math.max(width, Math.min(sim.w - width - 1, Math.round(x)));
  let feet: number | null = null, spawnX = x;
  for (let d = 0; d < 24 && feet === null; d++) {
    for (const nx of d === 0 ? [x] : [x + d, x - d]) {
      if (nx < width || nx >= sim.w - width) continue;
      feet = openFeet(sim, nx, Math.max(height + 1, Math.round(y)), { kind }, units);
      if (feet !== null) { spawnX = nx; break; }
    }
  }
  if (feet !== null) return add(spawnX, feet);
  // Soldaten, die hoch in der Luft abgesetzt werden, kommen am Fallschirm
  const top = Math.max(height + 1, Math.round(y));
  if (isSoldier(kind) && top + 12 < sim.h && isClear(sim, x, top, width, height) && isClear(sim, x, top + 12, width, 12)) return add(x, top, { chute: true });
  return false;
}

const clearShot = (sim: Sim, x0: number, y0: number, x1: number, y1: number) => {
  let x = Math.round(x0), y = Math.round(y0);
  const tx = Math.round(x1), ty = Math.round(y1);
  const dx = Math.abs(tx - x), sx = x < tx ? 1 : -1, dy = -Math.abs(ty - y), sy = y < ty ? 1 : -1;
  let err = dx + dy;
  while (x !== tx || y !== ty) {
    const e2 = err * 2;
    if (e2 >= dy) { err += dy; x += sx; }
    if (e2 <= dx) { err += dx; y += sy; }
    if ((x !== tx || y !== ty) && isSolid(sim, x, y)) return false;
  }
  return true;
};

/** Trefferhöhe: Bodeneinheiten um die Füße, Fluggeräte um den Rumpf */
const midY = (u: CombatUnit) => UNIT_STATS[u.kind].air ? u.y - UNIT_STATS[u.kind].height / 2 : u.y;
const aimY = (u: CombatUnit) => u.y - UNIT_STATS[u.kind].height * (UNIT_STATS[u.kind].air ? 0.5 : 0.55);

function nearestEnemy(sim: Sim, unit: CombatUnit, units: CombatUnit[], buckets: Map<number, number[]>): number {
  const stats = UNIT_STATS[unit.kind], cell = 16;
  const cols = Math.ceil(sim.w / cell), minX = Math.max(0, Math.floor((unit.x - stats.range) / cell)), maxX = Math.min(cols - 1, Math.floor((unit.x + stats.range) / cell));
  const minY = Math.max(0, Math.floor((unit.y - stats.range * (stats.up ?? 0.65)) / cell)), maxY = Math.floor((unit.y + stats.range * (stats.down ?? 0.2)) / cell);
  const indirect = stats.ammo === 'arty';
  let best = -1, bestD = stats.range * stats.range;
  for (let cy = minY; cy <= maxY; cy++) for (let cx = minX; cx <= maxX; cx++) {
    for (const i of buckets.get(cy * cols + cx) ?? []) {
      const target = units[i], dx = target.x - unit.x, dy = target.y - unit.y, d = dx * dx + dy * dy;
      if (target.team === unit.team || (!stats.turns && dx * unit.dir < 0) || d >= bestD || d < (stats.minRange ?? 0) ** 2) continue;
      const targetStats = UNIT_STATS[target.kind];
      if ((targetStats.air || target.chute) && !stats.hitsAir) continue;
      const side = dx < 0 ? -1 : 1;
      const x0 = unit.x + side * stats.width * 0.4, y0 = unit.y - stats.height * (stats.air ? 0.3 : 0.6);
      const x1 = target.x - target.dir * targetStats.width * 0.25, y1 = aimY(target);
      if (indirect || clearShot(sim, x0, y0, x1, y1)) { best = i; bestD = d; }
    }
  }
  return best;
}

function fire(unit: CombatUnit, target: CombatUnit, shots: CombatShot[]) {
  const stats = UNIT_STATS[unit.kind];
  const [forward, height] = stats.muzzle ?? [stats.width * 0.45, stats.height * 0.6];
  unit.fired = (unit.fired ?? 0) + 1;
  // der Hubschrauber mischt jede sechste Salve eine Rakete unter
  const rocket = unit.kind === 'helicopter' && unit.fired % 6 === 0;
  const ammo: Ammo = rocket ? 'rocket' : stats.ammo ?? 'bullet', speed = rocket ? 4.5 : stats.shotSpeed;
  const x = unit.x + unit.dir * forward, y = unit.y - height, dx = target.x - x, dy = aimY(target) - y;
  const shot: CombatShot = { x, y, vx: 0, vy: 0, team: unit.team, ammo, damage: rocket ? 3 : stats.damage, radius: rocket ? 6 : stats.blast, life: Math.max(36, Math.ceil(stats.range * 1.3 / speed)) };
  if (ammo === 'arty') { // Flugzeit wählen und den Bogen passend berechnen
    const t = Math.max(28, Math.min(80, Math.round(Math.abs(dx) / speed)));
    // bei laufenden Zielen vorhalten
    const lead = target.walk ? target.dir * UNIT_STATS[target.kind].speed * t : 0;
    shot.g = ARTY_G; shot.vx = (dx + lead) / t; shot.vy = (dy - ARTY_G * t * (t + 1) / 2) / t; shot.life = t + 40;
  } else {
    const length = Math.max(1, Math.hypot(dx, dy));
    shot.vx = dx / length * speed; shot.vy = dy / length * speed;
  }
  shots.push(shot);
  unit.cooldown = stats.rate;
  unit.shot = 0;
}

/** Bombenanflug: abwerfen, wenn die Bombe beim Gegner ankäme */
function bombRun(unit: CombatUnit, units: CombatUnit[], shots: CombatShot[]) {
  const stats = UNIT_STATS[unit.kind], vx = unit.dir * stats.speed, v0 = 0.3;
  let near = false, hit = false;
  for (const target of units) {
    if (target.team === unit.team || UNIT_STATS[target.kind].air) continue;
    const h = target.y - 2 - unit.y;
    if (h < 8) continue;
    const t = (-v0 + Math.sqrt(v0 * v0 + 2 * BOMB_G * h)) / BOMB_G, miss = Math.abs(target.x - (unit.x + unit.dir + vx * t));
    if (miss < 44) near = true;
    if (miss < 9) hit = true;
  }
  unit.aim = near;
  if (hit && unit.cooldown === 0 && shots.length < COMBAT_SHOT_LIMIT) {
    shots.push({ x: unit.x + unit.dir, y: unit.y - 1, vx, vy: v0, g: BOMB_G, ammo: 'bomb', team: unit.team, damage: stats.damage, radius: stats.blast, life: 200 });
    unit.cooldown = stats.rate;
    unit.shot = 0;
  }
}

/** Geradeaus fliegen, Hindernissen nach oben ausweichen, sonst umkehren */
function flyUnit(sim: Sim, unit: CombatUnit) {
  const { width, height, speed } = UNIT_STATS[unit.kind], nx = unit.x + unit.dir * speed, ahead = Math.round(nx + unit.dir * 4);
  if (nx - width / 2 < 1 || nx + width / 2 > sim.w - 2) { unit.dir = unit.dir === 1 ? -1 : 1; return; }
  const feet = Math.round(unit.y);
  if (isClear(sim, ahead, feet, width, height) && isClear(sim, nx, feet, width, height)) unit.x = nx;
  else if (feet - 2 - height > 0 && isClear(sim, unit.x, feet - 2, width, height)) unit.y = feet - 2;
  else unit.dir = unit.dir === 1 ? -1 : 1;
}

function fallChute(sim: Sim, unit: CombatUnit) {
  const x = Math.round(unit.x), next = unit.y + 0.6;
  if (next < sim.h - 1 && !isSolid(sim, x, Math.floor(next))) { unit.y = next; return; }
  let feet = Math.min(sim.h - 1, Math.floor(next));
  while (feet > 1 && isSolid(sim, x, feet - 1)) feet--;
  unit.y = feet; unit.chute = false;
}

function moveUnit(sim: Sim, units: CombatUnit[], index: number) {
  const unit = units[index], stats = UNIT_STATS[unit.kind];
  if (!stats.speed) return;
  const nextX = unit.x + unit.dir * stats.speed;
  const half = stats.width / 2;
  if (nextX < half + 1 || nextX >= sim.w - half - 1) { unit.dir = unit.dir === 1 ? -1 : 1; return; }

  let nextFeet: number | null = null;
  for (let dy = -2; dy <= 3; dy++) {
    const feet = unit.y + dy;
    if (feet <= stats.height || feet >= sim.h) continue;
    if (!isClear(sim, nextX, feet, stats.width, stats.height) || !isSolid(sim, Math.round(nextX), feet)) continue;
    if (!occupied(units, nextX, feet, unit.kind, index)) { nextFeet = feet; break; }
  }
  if (nextFeet === null) {
    unit.dir = unit.dir === 1 ? -1 : 1;
    return;
  }
  unit.x = nextX;
  unit.y = nextFeet;
}

function damageAt(units: CombatUnit[], shot: CombatShot, x: number, y: number) {
  const radius = Math.max(1, shot.radius);
  for (const unit of units) {
    if (unit.team === shot.team) continue;
    const stats = UNIT_STATS[unit.kind];
    const dx = Math.max(0, Math.abs(unit.x - x) - stats.width * 0.35);
    const dy = Math.max(0, Math.abs(midY(unit) - y) - stats.height * 0.35);
    if (dx * dx + dy * dy <= radius * radius) unit.hp -= shot.damage;
  }
}

/** Gefallene, Wracks und Effekte weiterbewegen */
function tickScene(sim: Sim, scene: Scene) {
  scene.time++;
  scene.fx = scene.fx.filter((f) => ++f.age < fxLife(f));
  scene.fallen = scene.fallen.filter((f) => {
    if (f.y < sim.h - 1 && !isSolid(sim, Math.round(f.x), Math.floor(f.y))) f.y += 1; // in der Luft Getroffene fallen
    return ++f.age < FALLEN_TICKS;
  });
  scene.wrecks = scene.wrecks.filter((w) => {
    if (!w.falling) return ++w.age < WRECK_TICKS;
    w.age++; w.vy += 0.12; w.x += w.vx; w.y += w.vy;
    if (scene.time % 2 === 0) addFx(scene, 'smoke', w.x - w.dir * 4, w.y - 4, 2.5);
    if (w.x < 0 || w.x >= sim.w) return false;
    if (w.y >= sim.h - 1 || isSolid(sim, Math.round(w.x), Math.floor(w.y))) {
      let feet = Math.min(sim.h - 1, Math.floor(w.y));
      while (feet > 1 && isSolid(sim, Math.round(w.x), feet - 1)) feet--;
      w.y = feet; w.falling = false; w.age = 0;
      addFx(scene, 'boom', w.x, feet - 3, w.kind === 'drone' ? 5 : 11);
    }
    return true;
  });
}

export function tickCombat(sim: Sim, units: CombatUnit[], shots: CombatShot[]) {
  const buckets = new Map<number, number[]>(), cols = Math.ceil(sim.w / 16);
  const rebuildBuckets = () => {
    buckets.clear();
    for (let i = 0; i < units.length; i++) {
      const u = units[i], key = (Math.floor(u.y / 16) * cols) + Math.floor(u.x / 16);
      const bucket = buckets.get(key); if (bucket) bucket.push(i); else buckets.set(key, [i]);
    }
  };
  rebuildBuckets();
  const scene = sceneOf(units);
  tickScene(sim, scene);

  for (let unitIndex = 0; unitIndex < units.length; unitIndex++) {
    const unit = units[unitIndex], stats = UNIT_STATS[unit.kind];
    if (unit.cooldown > 0) unit.cooldown--;
    unit.age = (unit.age ?? 0) + 1;
    if (unit.shot !== undefined) unit.shot++;
    if (unit.chute) { fallChute(sim, unit); continue; }
    if (unit.kind === 'bomber') { bombRun(unit, units, shots); flyUnit(sim, unit); continue; }
    const targetIndex = nearestEnemy(sim, unit, units, buckets);
    unit.aim = targetIndex >= 0;
    if (targetIndex >= 0) {
      const target = units[targetIndex];
      unit.dir = target.x < unit.x ? -1 : 1;
      unit.up = unit.y - target.y > stats.range * 0.12;
      if (unit.cooldown === 0 && shots.length < COMBAT_SHOT_LIMIT) fire(unit, target, shots);
    } else unit.up = false;
    if (stats.air) {
      if (targetIndex < 0 || !stats.hold) flyUnit(sim, unit);
    } else if (targetIndex >= 0) unit.walk = 0;
    else {
      const before = unit.x;
      moveUnit(sim, units, unitIndex);
      unit.walk = unit.x !== before ? (unit.walk ?? 0) + 1 : 0;
    }
  }
  rebuildBuckets();

  for (let i = shots.length - 1; i >= 0; i--) {
    const shot = shots[i];
    if (shot.g) shot.vy += shot.g;
    if (shot.ammo === 'rocket') addFx(scene, 'smoke', shot.x, shot.y, 1.2);
    else if (shot.ammo === 'arty' && scene.time % 2 === 0) addFx(scene, 'smoke', shot.x, shot.y, 0.9);
    const distance = Math.max(1, Math.ceil(Math.max(Math.abs(shot.vx), Math.abs(shot.vy))));
    let hit = false;
    const explode = () => { if (shot.radius) { damageAt(units, shot, shot.x, shot.y); addFx(scene, 'boom', shot.x, shot.y, shot.radius * 1.1); } };
    for (let step = 0; step < distance; step++) {
      shot.x += shot.vx / distance; shot.y += shot.vy / distance;
      const gx = Math.round(shot.x), gy = Math.round(shot.y);
      // breite Einheiten: auch Nachbarfelder absuchen
      for (let cy = Math.max(0, Math.floor((gy - 12) / 16)); cy <= Math.min(Math.floor((sim.h - 1) / 16), Math.floor((gy + 12) / 16)) && !hit; cy++) {
        for (let cx = Math.max(0, Math.floor((gx - 20) / 16)); cx <= Math.min(cols - 1, Math.floor((gx + 20) / 16)) && !hit; cx++) {
          for (const j of buckets.get(cy * cols + cx) ?? []) {
            const target = units[j], ts = UNIT_STATS[target.kind];
            if (target.team !== shot.team && Math.abs(target.x - shot.x) <= ts.width * 0.55 && Math.abs(midY(target) - shot.y) <= ts.height * (ts.air ? 0.6 : 0.65)) {
              if (shot.radius) explode();
              else { target.hp -= shot.damage; addFx(scene, 'spark', shot.x, shot.y, 1); }
              hit = true; break;
            }
          }
        }
      }
      // Bogengeschosse dürfen oben aus dem Bild fliegen
      if (!hit && !(shot.g && gy < 0) && isSolid(sim, gx, gy)) {
        if (shot.radius) explode();
        else addFx(scene, 'dust', shot.x - shot.vx / distance, shot.y - shot.vy / distance, 4);
        hit = true;
      }
      if (hit) break;
    }
    if (hit || --shot.life <= 0 || shot.x < 0 || shot.x >= sim.w || (shot.y < 0 && !shot.g) || shot.y >= sim.h) shots.splice(i, 1);
  }
  for (let i = units.length - 1; i >= 0; i--) {
    const u = units[i], stats = UNIT_STATS[u.kind];
    if (u.hp > 0) continue;
    if (isSoldier(u.kind)) {
      if (scene.fallen.length < COMBAT_UNIT_LIMIT) scene.fallen.push({ kind: u.kind, team: u.team, x: u.x, y: u.y, dir: u.dir, age: 0 });
    } else {
      if (scene.wrecks.length >= WRECK_LIMIT) scene.wrecks.shift();
      scene.wrecks.push({ kind: u.kind, team: u.team, x: u.x, y: u.y, dir: u.dir, age: 0, vx: stats.air ? u.dir * stats.speed : 0, vy: 0, falling: !!stats.air });
      addFx(scene, 'boom', u.x, u.y - stats.height / 2, stats.air ? 6 : 10);
    }
    units.splice(i, 1);
  }
}

/** Haltung und Bildnummer eines Soldaten (ein Kampfschritt = 1/20 s) */
export function soldierPose(u: CombatUnit): [Pose, number] {
  if (u.shot !== undefined && u.shot < 2) return ['fire', u.shot];
  if (u.aim) return ['aim', 0];
  if (u.walk) return ['walk', Math.floor(u.walk / 2)];
  return ['idle', Math.floor((u.age ?? 0) / 12)];
}

const teamColor = (team: CombatTeam) => team === 1 ? '#53cfff' : '#ff914f';

function drawShot(ctx: CanvasRenderingContext2D, shot: CombatShot, time: number) {
  const len = Math.hypot(shot.vx, shot.vy) || 1, ux = shot.vx / len, uy = shot.vy / len;
  /** Punkt d Pixel hinter der Spitze, side quer dazu */
  const dot = (d: number, color: string, size = 0.5, side = 0) => {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round((shot.x - ux * d - uy * side - size / 2) * 2) / 2, Math.round((shot.y - uy * d + ux * side - size / 2) * 2) / 2, size, size);
  };
  const flicker = (time & 1) === 0;
  if (shot.ammo === 'shell') {
    for (let d = 6; d >= 0; d -= 0.5) dot(d, d < 1.5 ? '#fff6c8' : d < 3.5 ? '#ffb13b' : '#c4571d', d < 2 ? 1.5 : 0.5);
  } else if (shot.ammo === 'rocket') {
    for (let d = 3.5; d <= (flicker ? 6 : 7); d += 0.5) dot(d, d < 5 ? '#ffd54a' : '#ff8c1a', d < 5 ? 1 : 0.5);
    for (let d = 3; d >= 0; d -= 0.5) dot(d, '#9aa3ae', 1);
    dot(-0.5, '#d8452f', 1); dot(3, '#4a515b', 0.5, 1); dot(3, '#4a515b', 0.5, -1);
  } else if (shot.ammo === 'arty') {
    for (let d = 3.5; d >= 1.5; d -= 0.5) dot(d, flicker ? '#ff8c1a' : '#ffd54a');
    pixelDisc(ctx, shot.x, shot.y, 1.4, '#23262b'); dot(-0.5, '#9aa3ae');
  } else if (shot.ammo === 'bomb') {
    dot(4.5, '#9aa3ae', 0.5, 1.2); dot(4.5, '#9aa3ae', 0.5, -1.2); dot(4, '#4a515b', 1);
    for (let d = 3; d >= 0; d -= 0.5) dot(d, '#23262b', d > 2.5 || d < 0.5 ? 1 : 2);
    dot(-1, '#d8452f', 1); dot(1.5, '#767f8c', 0.5, -0.5);
  } else {
    for (let d = 3.5; d >= 0; d -= 0.5) dot(d, d < 1 ? '#ffffff' : teamColor(shot.team));
  }
}

function drawUnit(ctx: CanvasRenderingContext2D, unit: CombatUnit) {
  const stats = UNIT_STATS[unit.kind], age = unit.age ?? 0;
  if (isSoldier(unit.kind)) {
    if (unit.chute) {
      drawChute(ctx, unit.team, Math.floor(age / 5), unit.x, unit.y);
      drawSoldier(ctx, unit.kind, unit.team, 'idle', 0, unit.x, unit.y, unit.dir);
    } else {
      const [pose, frame] = soldierPose(unit);
      drawSoldier(ctx, unit.kind, unit.team, pose, frame, unit.x, unit.y, unit.dir);
    }
  } else {
    const kind = unit.kind, shooting = unit.shot !== undefined && unit.shot < 3 ? unit.shot : -1;
    const phase = kind === 'tank' ? unit.walk ?? 0 : kind === 'artillery' ? Math.floor((unit.walk ?? 0) / 3) : kind === 'bunker' ? Math.floor(age / 3) : age;
    const bob = stats.hold ? Math.round(Math.sin(age / 4)) / 2 : 0; // Schwebende wippen leicht
    drawVehicle(ctx, kind, unit.team, {
      ...IDLE, phase, fire: kind === 'bomber' ? -1 : shooting, up: !!unit.up, bay: kind === 'bomber' && !!unit.aim,
    }, unit.x, unit.y + bob, unit.dir);
  }
  const top = Math.round(unit.y - (stats.mark ?? stats.height));
  ctx.fillStyle = teamColor(unit.team);
  ctx.fillRect(Math.round(unit.x) - 1, top - 2, 3, 1);
  if (stats.hp > 1 && unit.hp < stats.hp) {
    const left = Math.round(unit.x - stats.width / 2);
    ctx.fillStyle = '#161616'; ctx.fillRect(left, top - 4, stats.width, 1);
    ctx.fillStyle = '#dc7049'; ctx.fillRect(left, top - 4, Math.max(1, Math.round(stats.width * unit.hp / stats.hp)), 1);
  }
}

/** Zeichnet in Weltkoordinaten (die Zeichenfläche ist doppelt so fein). true = es ist etwas zu sehen */
export function drawCombat(ctx: CanvasRenderingContext2D, units: CombatUnit[], shots: CombatShot[]): boolean {
  const scene = sceneOf(units);
  ctx.save();
  for (const f of scene.fallen) {
    ctx.globalAlpha = Math.min(1, (FALLEN_TICKS - f.age) / 20);
    drawSoldier(ctx, f.kind, f.team, 'die', f.age < 3 ? 0 : f.age < 6 ? 1 : 2, f.x, f.y, f.dir);
  }
  for (const w of scene.wrecks) {
    ctx.globalAlpha = w.falling ? 1 : Math.min(1, (WRECK_TICKS - w.age) / 30);
    const air = !!UNIT_STATS[w.kind].air;
    // abstürzend: die Nase senkt sich, die Rotoren drehen weiter
    const tilt = w.falling ? Math.min(3, 1 + Math.floor(w.age / 5)) : air && w.kind !== 'drone' ? 1 : 0;
    drawVehicle(ctx, w.kind, w.team, { ...IDLE, wreck: true, phase: w.falling ? w.age : 0, tilt }, w.x, w.y + (air && !w.falling ? 2 : 0), w.dir);
    const size = w.kind === 'drone' ? 2 : 4;
    const strength = w.falling ? 0.8 : Math.max(0.25, 1 - w.age / WRECK_TICKS);
    drawFire(ctx, w.x - w.dir * size * 0.5, w.y - (w.kind === 'drone' ? 2 : 5), size, scene.time + w.kind.length * 7, strength);
  }
  ctx.globalAlpha = 1;
  for (const unit of units) drawUnit(ctx, unit);
  for (const shot of shots) drawShot(ctx, shot, scene.time);
  for (const f of scene.fx) drawFx(ctx, f);
  ctx.restore();
  return units.length > 0 || shots.length > 0 || scene.fallen.length > 0 || scene.wrecks.length > 0 || scene.fx.length > 0;
}
