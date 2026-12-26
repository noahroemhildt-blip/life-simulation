import type { Sim } from './engine';
import { STATE, S_POWDER, S_SOLID } from './engine';
import { ID } from './elements';
import { drawSoldier, type Pose, type Soldier } from './soldier-art';

export type CombatKind = 'infantry' | 'sniper' | 'machine-gunner' | 'tank';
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
  age?: number; walk?: number; shot?: number; aim?: boolean;
}

/** Gefallene Soldaten: nur Darstellung (Sturz, liegen, verblassen) */
interface Fallen { kind: Soldier; team: CombatTeam; x: number; y: number; dir: -1 | 1; age: number }
const FALLEN_TICKS = 60;
const fallenOf = new WeakMap<CombatUnit[], Fallen[]>();

/** Alle Einheiten, Geschosse und Gefallenen entfernen */
export function clearCombat(units: CombatUnit[], shots: CombatShot[]) {
  units.length = 0; shots.length = 0; fallenOf.delete(units);
}

export interface CombatShot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  team: CombatTeam;
  damage: number;
  radius: number;
  life: number;
}

export const COMBAT_UNIT_LIMIT = 96;
export const COMBAT_SHOT_LIMIT = 192;

const UNIT_STATS: Record<CombatKind, { width: number; height: number; speed: number; range: number; rate: number; shotSpeed: number; hp: number; damage: number; blast: number }> = {
  infantry: { width: 7, height: 11, speed: 0.7, range: 74, rate: 24, shotSpeed: 5.2, hp: 1, damage: 1, blast: 0 },
  sniper: { width: 7, height: 11, speed: 0.55, range: 156, rate: 72, shotSpeed: 9, hp: 1, damage: 1, blast: 0 },
  'machine-gunner': { width: 8, height: 12, speed: 0.5, range: 100, rate: 8, shotSpeed: 6.2, hp: 1, damage: 1, blast: 0 },
  tank: { width: 23, height: 13, speed: 0.42, range: 144, rate: 48, shotSpeed: 7.4, hp: 5, damage: 3, blast: 7 },
};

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
      let blocked = false;
      for (let i = 0; i < units.length; i++) {
        if (i === skip) continue;
        const other = units[i], stats = UNIT_STATS[other.kind];
        if (Math.abs(other.x - x) < (stats.width + width) * 0.5 && Math.abs(other.y - feet) < Math.min(stats.height, height) * 0.75) { blocked = true; break; }
      }
      if (!blocked) return feet;
    }
  }
  return null;
}

export function spawnCombatUnit(sim: Sim, units: CombatUnit[], kind: CombatKind, team: CombatTeam, x: number, y: number): boolean {
  if (units.length >= COMBAT_UNIT_LIMIT) return false;
  const width = UNIT_STATS[kind].width;
  x = Math.max(width, Math.min(sim.w - width - 1, Math.round(x)));
  let feet: number | null = null, spawnX = x;
  for (let d = 0; d < 24 && feet === null; d++) {
    for (const nx of d === 0 ? [x] : [x + d, x - d]) {
      if (nx < width || nx >= sim.w - width) continue;
      feet = openFeet(sim, nx, Math.max(UNIT_STATS[kind].height + 1, Math.round(y)), { kind }, units);
      if (feet !== null) { spawnX = nx; break; }
    }
  }
  if (feet === null) return false;

  let right = 0, left = 0;
  for (const other of units) if (other.team === team) other.dir > 0 ? right++ : left++;
  const dir = right === left ? (team === 1 ? 1 : -1) : right > left ? 1 : -1;
  units.push({ kind, team, x: spawnX, y: feet, dir, hp: UNIT_STATS[kind].hp, cooldown: 0 });
  return true;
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

function nearestEnemy(sim: Sim, unit: CombatUnit, units: CombatUnit[], buckets: Map<number, number[]>): number {
  const stats = UNIT_STATS[unit.kind], cell = 16;
  const cols = Math.ceil(sim.w / cell), minX = Math.max(0, Math.floor((unit.x - stats.range) / cell)), maxX = Math.floor((unit.x + stats.range) / cell);
  const minY = Math.max(0, Math.floor((unit.y - stats.range * 0.65) / cell)), maxY = Math.floor((unit.y + stats.range * 0.2) / cell);
  let best = -1, bestD = stats.range * stats.range;
  for (let cy = minY; cy <= maxY; cy++) for (let cx = minX; cx <= maxX; cx++) {
    for (const i of buckets.get(cy * cols + cx) ?? []) {
      const target = units[i], dx = target.x - unit.x, dy = target.y - unit.y, d = dx * dx + dy * dy;
      if (target.team === unit.team || dx * unit.dir < 0 || d >= bestD) continue;
      const targetStats = UNIT_STATS[target.kind];
      const x0 = unit.x + unit.dir * stats.width * 0.4, y0 = unit.y - stats.height * 0.6;
      const x1 = target.x - target.dir * targetStats.width * 0.25, y1 = target.y - targetStats.height * 0.55;
      if (clearShot(sim, x0, y0, x1, y1)) { best = i; bestD = d; }
    }
  }
  return best;
}

function moveUnit(sim: Sim, units: CombatUnit[], index: number) {
  const unit = units[index], stats = UNIT_STATS[unit.kind];
  const nextX = unit.x + unit.dir * stats.speed;
  const half = stats.width / 2;
  if (nextX < half + 1 || nextX >= sim.w - half - 1) { unit.dir = unit.dir === 1 ? -1 : 1; return; }

  let nextFeet: number | null = null;
  for (let dy = -2; dy <= 3; dy++) {
    const feet = unit.y + dy;
    if (feet <= stats.height || feet >= sim.h) continue;
    if (!isClear(sim, nextX, feet, stats.width, stats.height) || !isSolid(sim, Math.round(nextX), feet)) continue;
    let occupied = false;
    for (let j = 0; j < units.length; j++) {
      if (j === index) continue;
      const other = units[j], ow = UNIT_STATS[other.kind].width;
      if (Math.abs(other.x - nextX) < (ow + stats.width) * 0.5 && Math.abs(other.y - feet) < Math.min(stats.height, UNIT_STATS[other.kind].height) * 0.75) { occupied = true; break; }
    }
    if (!occupied) { nextFeet = feet; break; }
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
    const dy = Math.max(0, Math.abs(unit.y - y) - stats.height * 0.35);
    if (dx * dx + dy * dy <= radius * radius) unit.hp -= shot.damage;
  }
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

  for (let unitIndex = 0; unitIndex < units.length; unitIndex++) {
    const unit = units[unitIndex];
    if (unit.cooldown > 0) unit.cooldown--;
    unit.age = (unit.age ?? 0) + 1;
    if (unit.shot !== undefined) unit.shot++;
    const targetIndex = nearestEnemy(sim, unit, units, buckets);
    unit.aim = targetIndex >= 0;
    if (targetIndex >= 0) {
      unit.walk = 0;
      const target = units[targetIndex], stats = UNIT_STATS[unit.kind];
      unit.dir = target.x < unit.x ? -1 : 1;
      if (unit.cooldown === 0 && shots.length < COMBAT_SHOT_LIMIT) {
        const dx = target.x - unit.x, dy = targetStatsY(target) - (unit.y - stats.height * 0.6);
        const length = Math.max(1, Math.hypot(dx, dy));
        shots.push({
          x: unit.x + unit.dir * stats.width * 0.45, y: unit.y - stats.height * 0.6,
          vx: dx / length * stats.shotSpeed, vy: dy / length * stats.shotSpeed,
          team: unit.team, damage: stats.damage, radius: stats.blast, life: 36,
        });
        unit.cooldown = stats.rate;
        unit.shot = 0;
      }
    } else {
      const before = unit.x;
      moveUnit(sim, units, unitIndex);
      unit.walk = unit.x !== before ? (unit.walk ?? 0) + 1 : 0;
    }
  }
  rebuildBuckets();

  for (let i = shots.length - 1; i >= 0; i--) {
    const shot = shots[i], distance = Math.max(1, Math.ceil(Math.max(Math.abs(shot.vx), Math.abs(shot.vy))));
    let hit = false;
    for (let step = 0; step < distance; step++) {
      shot.x += shot.vx / distance; shot.y += shot.vy / distance;
      const gx = Math.round(shot.x), gy = Math.round(shot.y);
      for (let cy = Math.max(0, Math.floor((gy - 2) / 16)); cy <= Math.min(Math.floor((sim.h - 1) / 16), Math.floor((gy + 2) / 16)) && !hit; cy++) {
        for (let cx = Math.max(0, Math.floor((gx - 2) / 16)); cx <= Math.min(cols - 1, Math.floor((gx + 2) / 16)) && !hit; cx++) {
          for (const j of buckets.get(cy * cols + cx) ?? []) {
            const target = units[j];
            if (target.team !== shot.team && Math.abs(target.x - shot.x) <= UNIT_STATS[target.kind].width * 0.55 && Math.abs(target.y - shot.y) <= UNIT_STATS[target.kind].height * 0.65) {
              if (shot.radius) damageAt(units, shot, shot.x, shot.y);
              else target.hp -= shot.damage;
              hit = true; break;
            }
          }
        }
      }
      if (!hit && isSolid(sim, gx, gy)) {
        if (shot.radius) damageAt(units, shot, shot.x, shot.y);
        hit = true;
      }
      if (hit) break;
    }
    if (hit || --shot.life <= 0 || shot.x < 0 || shot.x >= sim.w || shot.y < 0 || shot.y >= sim.h) shots.splice(i, 1);
  }
  const fallen = (fallenOf.get(units) ?? []).filter((f) => ++f.age < FALLEN_TICKS);
  for (let i = units.length - 1; i >= 0; i--) {
    const u = units[i];
    if (u.hp > 0) continue;
    if (u.kind !== 'tank' && fallen.length < COMBAT_UNIT_LIMIT) fallen.push({ kind: u.kind, team: u.team, x: u.x, y: u.y, dir: u.dir, age: 0 });
    units.splice(i, 1);
  }
  fallenOf.set(units, fallen);
}

function targetStatsY(unit: CombatUnit) {
  return unit.y - UNIT_STATS[unit.kind].height * 0.55;
}

/** Haltung und Bildnummer eines Soldaten (ein Kampfschritt = 1/20 s) */
export function soldierPose(u: CombatUnit): [Pose, number] {
  if (u.shot !== undefined && u.shot < 2) return ['fire', u.shot];
  if (u.aim) return ['aim', 0];
  if (u.walk) return ['walk', Math.floor(u.walk / 2)];
  return ['idle', Math.floor((u.age ?? 0) / 12)];
}

/** Zeichnet in Weltkoordinaten (die Zeichenfläche ist doppelt so fein). true = es ist etwas zu sehen */
export function drawCombat(ctx: CanvasRenderingContext2D, units: CombatUnit[], shots: CombatShot[], tank?: CanvasImageSource | null): boolean {
  const fallen = fallenOf.get(units) ?? [];
  ctx.save();
  for (const f of fallen) {
    ctx.globalAlpha = Math.min(1, (FALLEN_TICKS - f.age) / 20);
    drawSoldier(ctx, f.kind, f.team, 'die', f.age < 3 ? 0 : f.age < 6 ? 1 : 2, f.x, f.y, f.dir);
  }
  ctx.globalAlpha = 1;
  for (const shot of shots) {
    ctx.fillStyle = shot.team === 1 ? '#8fe4ff' : '#ffbc62';
    ctx.fillRect(Math.round(shot.x), Math.round(shot.y), shot.radius ? 3 : 1, shot.radius ? 2 : 1);
    if (shot.radius) { ctx.globalAlpha = 0.22; ctx.fillRect(shot.x - shot.radius, shot.y - shot.radius, shot.radius * 2, shot.radius * 2); ctx.globalAlpha = 1; }
  }
  for (const unit of units) {
    const stats = UNIT_STATS[unit.kind], left = Math.round(unit.x - stats.width / 2), top = Math.round(unit.y - stats.height);
    ctx.save();
    if (unit.kind === 'tank' && tank) {
      ctx.translate(unit.x, 0);
      ctx.scale(unit.dir, 1);
      ctx.drawImage(tank, -stats.width / 2, top, stats.width, stats.height);
    } else if (unit.kind === 'tank') {
      ctx.fillStyle = '#243223'; ctx.fillRect(left + 1, top + 4, stats.width - 2, 6);
      ctx.fillStyle = '#111'; ctx.fillRect(left, top + 9, stats.width, 3);
      ctx.fillStyle = '#64734a'; ctx.fillRect(left + 5, top + 2, 12, 4);
      ctx.fillStyle = '#a2a77a'; ctx.fillRect(left + 11, top + 1, 10, 1);
      ctx.fillStyle = '#161a15'; for (let x = left + 3; x < left + stats.width - 2; x += 4) ctx.fillRect(x, top + 10, 2, 1);
    } else {
      const [pose, frame] = soldierPose(unit);
      drawSoldier(ctx, unit.kind, unit.team, pose, frame, unit.x, unit.y, unit.dir);
    }
    ctx.fillStyle = unit.team === 1 ? '#53cfff' : '#ff914f';
    ctx.fillRect(Math.round(unit.x) - 1, top - 2, 3, 1);
    if (unit.kind === 'tank' && unit.hp < stats.hp) {
      ctx.fillStyle = '#161616'; ctx.fillRect(left, top - 4, stats.width, 1);
      ctx.fillStyle = '#dc7049'; ctx.fillRect(left, top - 4, Math.max(1, Math.round(stats.width * unit.hp / stats.hp)), 1);
    }
    ctx.restore();
  }
  ctx.restore();
  return units.length > 0 || shots.length > 0 || fallen.length > 0;
}
