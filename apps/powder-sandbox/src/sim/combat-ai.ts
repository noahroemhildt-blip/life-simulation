/** KI der Einheiten: wahrnehmen, Deckung suchen, Moral, Bewegung, Zielwahl, Trupps, Befehle, Sonderrollen. */
import type { Sim } from './engine';
import { isSolid, hazardAt, dig, crush, sandbags, explode } from './combat-world';
import { standAt, stepFrom, findPath, climbOf } from './combat-path';
import { UNIT_STATS, SLIT, isSoldier, canHarm, type CombatKind, COMBAT_SHOT_LIMIT, BUNKER_PLACES, type Stance, type CombatShot, type CombatTeam, type CombatUnit, type Ammo } from './combat-types';
import type { Bag, Scene } from './combat-scene';

export const BOMB_G = 0.18, ARTY_G = 0.14;
const MEMORY = 160;

export const isClear = (sim: Sim, x: number, feet: number, width: number, height: number) => {
  const left = Math.floor(x - width / 2), right = Math.ceil(x + width / 2);
  for (let py = feet - height; py < feet; py++) {
    for (let px = left; px <= right; px++) if (isSolid(sim, px, py)) return false;
  }
  return true;
};

export const clearShot = (sim: Sim, x0: number, y0: number, x1: number, y1: number) => {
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

/** Höhe, die eine Einheit in ihrer Haltung bietet */
export const heightOf = (u: CombatUnit) => UNIT_STATS[u.kind].height * (u.stance === 'prone' ? 0.45 : u.stance === 'crouch' ? 0.7 : 1);
/** Trefferhöhe: Bodeneinheiten um die Füße, Fluggeräte um den Rumpf */
export const midY = (u: CombatUnit) => UNIT_STATS[u.kind].air ? u.y - UNIT_STATS[u.kind].height / 2 : u.y;
export const aimY = (u: CombatUnit) => u.kind === 'bunker' ? u.y - SLIT : u.y - heightOf(u) * (UNIT_STATS[u.kind].air ? 0.5 : 0.55);

/** Steht dort schon eine Bodeneinheit? Beim Gehen (team gesetzt) kommt man an eigenen Fahrzeugen und Bunkern vorbei. */
export function occupied(units: CombatUnit[], x: number, feet: number, unit: Pick<CombatUnit, 'kind'>, skip: number, team?: CombatTeam, from?: { x: number; y: number; dir: 1 | -1 }) {
  const { width, height } = UNIT_STATS[unit.kind];
  for (let i = 0; i < units.length; i++) {
    if (i === skip) continue;
    const other = units[i], stats = UNIT_STATS[other.kind];
    if (stats.air || other.chute || other.down || other.inside !== undefined) continue;
    if (other.team === team && (other.kind === 'bunker' || isSoldier(other.kind) !== isSoldier(unit.kind))) continue;
    // entgegenkommende Kameraden gehen aneinander vorbei statt sich festzuschieben
    if (from && other.team === team && isSoldier(other.kind) && isSoldier(unit.kind) && (other.dir !== from.dir || other.post !== undefined)) continue;
    const overlaps = (px: number, py: number) => Math.abs(other.x - px) < (stats.width + width) * 0.5 && Math.abs(other.y - py) < Math.min(stats.height, height) * 0.75;
    // wer schon ineinander steckt, darf sich wieder lösen
    if (overlaps(x, feet) && !(from && overlaps(from.x, from.y))) return true;
  }
  return false;
}

/** Zielvorliebe: kleiner = lieber */
function preference(unit: CombatUnit, target: CombatUnit) {
  const armor = !isSoldier(target.kind);
  switch (unit.kind) {
    case 'rocketeer': return armor ? 0.25 : 1.6;
    case 'tank': return armor ? 0.5 : 1;
    case 'machine-gunner': return armor ? 1.8 : 0.7;
    case 'mortar': return armor ? 1.5 : 0.7;
    case 'sniper': return target.kind === 'sniper' || target.kind === 'officer' || target.kind === 'machine-gunner' ? 0.35 : armor ? 2 : 1;
    default: return 1;
  }
}

/** Mündung: vorwärts und Höhe über den Füßen, je nach Haltung */
export function muzzleOf(u: CombatUnit, stance: Stance | undefined = u.stance): [number, number] {
  const s = UNIT_STATS[u.kind];
  if (u.inside !== undefined) return [13, SLIT]; // aus der Schießscharte
  const [f, h] = s.muzzle ?? [s.width * 0.45, s.height * 0.6];
  return [f, stance === 'prone' ? 3 : stance === 'crouch' ? h * 0.8 : h];
}
/** freie Schussbahn vom Lauf (nicht von den Augen) zum Ziel */
function lineOfFire(sim: Sim, u: CombatUnit, side: number, height: number, target: CombatUnit) {
  const x0 = u.x + side * (u.inside !== undefined ? 13 : 2);
  return clearShot(sim, x0, u.y - height, target.x - target.dir * UNIT_STATS[target.kind].width * 0.25, aimY(target));
}

/** Sichtfeld: nach vorn die ganze Reichweite, im Rücken nur nah; liegende Ziele sind schwerer zu sehen */
export function findTarget(sim: Sim, unit: CombatUnit, units: CombatUnit[]): CombatUnit | null {
  const stats = UNIT_STATS[unit.kind];
  if (!stats.range) return null;
  const indirect = stats.ammo === 'arty' || stats.ammo === 'mortar', alert = (unit.alert ?? 0) > 0;
  let best: CombatUnit | null = null, bestScore = Infinity;
  // aus dem Bunker geht es nur in Ausrichtung der Scharte
  const port = unit.inside === undefined ? undefined : units.find((b) => b.id === unit.inside);
  for (const target of units) {
    if (port && (target.x - port.x) * port.dir <= 0) continue;
    // Sanitäter werden nicht beschossen; auf Panzerung schießt nur, wer sie durchschlagen kann
    if (target.team === unit.team || target.kind === 'medic' || target.down || target.inside !== undefined) continue;
    // Gewehre können einen Bunker nur von vorn durch die Sichtspalte bekämpfen
    const slit = target.kind === 'bunker' && !stats.ammo && (unit.x - target.x) * target.dir > 0;
    if (unit.kind !== 'helicopter' && !slit && !canHarm(stats.ammo ?? 'bullet', target.kind)) continue;
    const dx = target.x - unit.x, dy = target.y - unit.y;
    if (!alert && (Math.abs(dx) > stats.range || dy < -stats.range * (stats.up ?? 0.65) || dy > stats.range * (stats.down ?? 0.2) + 6)) continue;
    const d = Math.hypot(dx, dy), ts = UNIT_STATS[target.kind];
    if ((!alert && d > stats.range * (target.stance === 'prone' ? 0.7 : 1)) || d < (stats.minRange ?? 0)) continue;
    if (!alert && !stats.turns && dx * unit.dir < 0 && d > 30) continue;
    if ((ts.air || target.chute) ? !stats.hitsAir : stats.onlyAir) continue;
    const score = d * preference(unit, target);
    if (score >= bestScore) continue;
    const side = dx < 0 ? -1 : 1;
    const height = stats.air ? stats.height * 0.3 : muzzleOf(unit, 'stand')[1];
    if (indirect || stats.ammo === 'grenade' || lineOfFire(sim, unit, side, height, target)) { best = target; bestScore = score; }
  }
  return best;
}

/** Streuwinkel je Waffe (Bogenmaß) */
/** Höchstzahl gleichzeitiger Sandsäcke */
const BAG_LIMIT = 80;
const SPREAD: Partial<Record<CombatKind, number>> = { sniper: 0, infantry: 0.07, 'machine-gunner': 0.12, engineer: 0.09, rocketeer: 0.045, tank: 0.02, bunker: 0.1, drone: 0.07, helicopter: 0.09, jet: 0.07, flamer: 0.2, jeep: 0.12 };

export function fire(sim: Sim, scene: Scene, unit: CombatUnit, target: CombatUnit, shots: CombatShot[]) {
  const stats = UNIT_STATS[unit.kind];
  if (unit.cooldown > 0 || unit.broken === 'weapon' || shots.length >= COMBAT_SHOT_LIMIT) return;
  const [forward, height] = muzzleOf(unit);
  // der Lauf liegt tiefer als die Augen: nicht in ein Hindernis feuern
  if (stats.ammo !== 'arty' && stats.ammo !== 'mortar' && stats.ammo !== 'grenade' && !stats.air && !lineOfFire(sim, unit, unit.dir, height, target) && !(target.kind === 'bunker')) return;
  // jeder Soldat zielt unterschiedlich lange, bevor er ein neues Ziel beschießt
  const led = (unit.led ?? 0) > scene.time; // Offizier in der Nähe: ruhiger und schneller
  if (isSoldier(unit.kind)) {
    unit.aimTime ??= 4 + Math.floor(Math.random() * 17);
    if (unit.lock !== (target.id ?? -1)) { unit.lock = target.id ?? -1; unit.cooldown = led ? Math.ceil(unit.aimTime / 2) : unit.aimTime; return; }
  }
  if (stats.mag) {
    unit.mag ??= stats.mag; unit.ammo ??= stats.stock!;
    if (unit.mag <= 0) return;
    unit.mag--;
    if (unit.mag === 0 && unit.ammo > 0) { const n = Math.min(stats.mag, unit.ammo); unit.ammo -= n; unit.mag = n; unit.cooldown = stats.reload!; }
  }
  unit.alert = Math.max(unit.alert ?? 0, 100);
  unit.fired = (unit.fired ?? 0) + 1;
  // der Hubschrauber mischt jede sechste Salve eine Rakete unter
  const rocket = unit.kind === 'helicopter' && (unit.fired % 6 === 0 || !canHarm('bullet', target.kind));
  const ammo: Ammo = rocket ? 'rocket' : stats.ammo ?? 'bullet', speed = rocket ? 4.5 : stats.shotSpeed;
  const x = unit.x + unit.dir * forward, y = unit.y - height, dx = target.x - x, dy = aimY(target) - y;
  const shot: CombatShot = { x, y, ox: x, oy: y, vx: 0, vy: 0, team: unit.team, ammo, damage: rocket ? 3 : stats.damage, radius: rocket ? 7 : stats.blast, life: Math.max(36, Math.ceil(Math.max(stats.range, Math.hypot(dx, dy)) * 1.3 / speed)) };
  // über die normale Reichweite hinaus streut es stark
  const far = Math.max(0, Math.hypot(dx, dy) / stats.range - 1);
  if (ammo === 'arty' || ammo === 'grenade' || ammo === 'mortar') { // Flugzeit wählen und den Bogen passend berechnen
    const t = ammo !== 'grenade' ? Math.max(ammo === 'mortar' ? 45 : 28, Math.min(100, Math.round(Math.abs(dx) / speed))) : Math.max(16, Math.min(40, Math.round(Math.abs(dx) / speed)));
    const lead = target.walk ? target.dir * UNIT_STATS[target.kind].speed * t : 0;
    // Streuung am Einschlag: Artillerie stark, Granatwerfer mäßig
    const miss = (Math.random() + Math.random() - 1) * (ammo === 'arty' ? 26 : ammo === 'mortar' ? 16 : 9) * (1 + far * 2);
    shot.g = ARTY_G; shot.vx = (dx + lead + miss) / t; shot.vy = (dy - ARTY_G * t * (t + 1) / 2) / t; shot.life = t + 40;
  } else {
    // vorhalten und je nach Waffe streuen; Scharfschützen treffen genau
    const lead = target.walk ? target.dir * UNIT_STATS[target.kind].speed * Math.hypot(dx, dy) / speed : 0;
    const angle = Math.atan2(dy, dx + lead) + (Math.random() + Math.random() - 1) * ((rocket ? 0.03 : SPREAD[unit.kind] ?? 0.05) * (1 + far * 3) + far * 0.006) * (led ? 0.6 : 1);
    shot.vx = Math.cos(angle) * speed; shot.vy = Math.sin(angle) * speed;
  }
  if (ammo === 'flame') shot.life = Math.ceil(stats.range * 1.15 / speed); // die Flamme reicht nicht weiter
  if (ammo === 'missile') shot.seek = target.id;
  shots.push(shot);
  unit.cooldown = Math.max(unit.cooldown, rocket ? 40 : stats.rate + (isSoldier(unit.kind) && Math.random() < 0.5 ? 1 + Math.floor(Math.random() * Math.max(1, stats.rate / 5)) : 0));
  unit.shot = 0;
  scene.noise.push({ x: unit.x, y: unit.y, team: unit.team, loud: 180 });
}

/** Bombenanflug: abwerfen, wenn die Bombe beim Gegner ankäme */
export function bombRun(unit: CombatUnit, units: CombatUnit[], shots: CombatShot[]) {
  const stats = UNIT_STATS[unit.kind], vx = unit.dir * stats.speed, v0 = 0.3;
  let near = false, hit = false;
  for (const target of units) {
    if (target.team === unit.team || target.kind === 'medic' || target.down || target.inside !== undefined || UNIT_STATS[target.kind].air) continue;
    const h = target.y - 2 - unit.y;
    if (h < 8) continue;
    const t = (-v0 + Math.sqrt(v0 * v0 + 2 * BOMB_G * h)) / BOMB_G, miss = Math.abs(target.x - (unit.x + unit.dir + vx * t));
    if (miss < 44) near = true;
    if (miss < 9) hit = true;
  }
  unit.aim = near;
  if (hit && unit.cooldown === 0 && unit.broken !== 'weapon' && shots.length < COMBAT_SHOT_LIMIT) {
    shots.push({ x: unit.x + unit.dir, y: unit.y - 1, vx, vy: v0, g: BOMB_G, ammo: 'bomb', team: unit.team, damage: stats.damage, radius: stats.blast, life: 200 });
    unit.cooldown = stats.rate;
    unit.shot = 0;
  }
}

/** Geradeaus fliegen, Hindernissen nach oben ausweichen, sonst umkehren */
export function flyUnit(sim: Sim, unit: CombatUnit) {
  const { width, height, speed } = UNIT_STATS[unit.kind], nx = unit.x + unit.dir * speed, ahead = Math.round(nx + unit.dir * 4);
  if (nx - width / 2 < 1 || nx + width / 2 > sim.w - 2) { unit.dir = unit.dir === 1 ? -1 : 1; return; }
  const feet = Math.round(unit.y);
  if (isClear(sim, ahead, feet, width, height) && isClear(sim, nx, feet, width, height)) unit.x = nx;
  else if (feet - 2 - height > 0 && isClear(sim, unit.x, feet - 2, width, height)) unit.y = feet - 2;
  else unit.dir = unit.dir === 1 ? -1 : 1;
}

/** Schwerkraft, Sturzschaden, Feuer, Wasser, Verschüttung. false = die Einheit fällt gerade */
export function environment(sim: Sim, unit: CombatUnit, scene: Scene): boolean {
  const stats = UNIT_STATS[unit.kind], x = Math.round(unit.x), tick = scene.time % 6 === 0;
  if (stats.air) {
    if (tick && hazardAt(sim, x, midY(unit)) === 'burn') unit.hp--;
    return true;
  }
  if (unit.jump) { // Flugbahn des Sprungs
    const j = unit.jump;
    j.t = Math.min(1, j.t + Math.max(0.08, stats.speed * 1.6 / Math.max(4, Math.abs(j.x1 - j.x0))));
    unit.x = j.x0 + (j.x1 - j.x0) * j.t;
    unit.y = j.y0 + (j.y1 - j.y0) * j.t - Math.sin(Math.PI * j.t) * 5;
    if (j.t >= 1) { unit.y = j.y1; unit.jump = undefined; }
    return false;
  }
  const feet = Math.floor(unit.y), h = heightOf(unit);
  if (tick) {
    const body = hazardAt(sim, x, feet - h * 0.5) ?? hazardAt(sim, x, feet - 1);
    if (body === 'burn' && (isSoldier(unit.kind) || scene.time % 18 === 0)) { unit.hp--; unit.hurt = 3; unit.fleeing = Math.max(unit.fleeing ?? 0, 20); }
    if (isSoldier(unit.kind) && hazardAt(sim, x, feet - h + 1) === 'water' && scene.time % 30 === 0) unit.hp--;
    // verschüttet
    let buried = 0;
    for (let dy = 2; dy < h; dy += 2) if (isSolid(sim, x, feet - dy)) buried++;
    if (buried >= h / 3) unit.hp--;
  }
  const supported = () => { const half = stats.width * 0.3; return [x, Math.round(unit.x - half), Math.round(unit.x + half)].some((px) => isSolid(sim, px, Math.floor(unit.y))); };
  if (supported()) {
    if ((unit.fell ?? 0) > 30) unit.hp -= Math.floor((unit.fell! - 20) / 12);
    unit.fell = 0; unit.fallSpeed = 0;
    return true;
  }
  unit.fallSpeed = Math.min(4, (unit.fallSpeed ?? 0) + 0.3);
  for (let k = 0; k < Math.ceil(unit.fallSpeed) && !supported(); k++) { unit.y = Math.floor(unit.y) + 1; unit.fell = (unit.fell ?? 0) + 1; if (unit.y >= sim.h - 1) break; }
  return false;
}

/** ein Schritt am Boden; klettert, springt und steigt ab. false = versperrt */
export function walk(sim: Sim, units: CombatUnit[], unit: CombatUnit, speed: number): boolean {
  const stats = UNIT_STATS[unit.kind];
  if (!speed || unit.broken === 'drive') return false;
  const height = Math.round(heightOf(unit)), here = Math.floor(unit.y);
  const next = stepFrom(sim, unit.kind, unit.x, unit.y, unit.dir, speed, height);
  if (!next) return false;
  // Gefahr voraus: nicht hineinlaufen
  const ahead = next.x + unit.dir * (stats.width / 2 + 2);
  if (!unit.fleeing && (hazardAt(sim, ahead, next.y - 2) === 'burn' || hazardAt(sim, ahead, next.y - 1) === 'burn')) return false;
  // hinter Kameraden stauen; wer ein Ziel hat, drängt sich nach kurzer Zeit vorbei
  if (occupied(units, next.x, next.y, unit, units.indexOf(unit), unit.team, unit)) {
    unit.stuck = (unit.stuck ?? 0) + 1;
    if (unit.goal === undefined || unit.stuck < 20) return false;
  } else unit.stuck = 0;
  if (next.jump) { unit.jump = { x0: unit.x, y0: unit.y, x1: next.x, y1: next.y, t: 0 }; return true; }
  // hohe Kanten brauchen Zeit, je höher desto länger
  const rise = here - next.y;
  if (rise > 3 && (unit.step = (unit.step ?? 0) + 1) < rise) return true;
  unit.step = 0; unit.x = next.x; unit.y = next.y;
  return true;
}

/** Deckung: Stelle in der Nähe, wo Material vor den Beinen liegt, die Augen aber freies Schussfeld haben */
function findCover(sim: Sim, unit: CombatUnit, threat: { x: number; y: number }): number | null {
  const stats = UNIT_STATS[unit.kind], dir = threat.x < unit.x ? -1 : 1, feet = Math.floor(unit.y);
  for (let d = 0; d <= 24; d += 2) for (const x of d ? [unit.x - dir * d, unit.x + dir * d] : [unit.x]) {
    if (x < 8 || x > sim.w - 9) continue;
    const at = standAt(sim, x, feet, unit.kind, 6, 6, 8);
    if (at === null) continue;
    const front = Math.round(x + dir * (stats.width / 2 + 2));
    if (isSolid(sim, front, at - 3) && !isSolid(sim, front, at - stats.height + 1)) return x;
  }
  return null;
}

/** Liegt ein Geschoss im Anflug auf diese Stelle? */
function incoming(unit: CombatUnit, shots: CombatShot[]) {
  for (const s of shots) {
    if (s.team === unit.team || !s.g || s.vy <= 0) continue;
    const h = unit.y - s.y;
    if (h <= 0 || h > 70) continue;
    const t = (-s.vy + Math.sqrt(s.vy * s.vy + 2 * s.g * h)) / s.g, x = s.x + s.vx * t;
    if (Math.abs(x - unit.x) < s.radius + 4) return x;
  }
  return null;
}

/** Wohin will die Einheit, wenn sie gerade niemanden bekämpft? null = stehen bleiben */
function destination(sim: Sim, scene: Scene, unit: CombatUnit, units: CombatUnit[]): number | null | 'patrol' {
  const order = orderOf(scene, unit), home = unit.team === 1 ? 10 : sim.w - 10;
  const dry = UNIT_STATS[unit.kind].mag && unit.mag === 0;
  if (dry) {
    let best: number | null = null;
    for (const c of [...scene.crates.filter((c) => c.team === unit.team), ...scene.flags.filter((f) => f.owner === unit.team)]) if (best === null || Math.abs(c.x - unit.x) < Math.abs(best - unit.x)) best = c.x;
    return best ?? (isSoldier(unit.kind) ? home : null);
  }
  if (unit.join) {
    const mates = units.filter((o) => o !== unit && o.squad === unit.squad && !o.join && !o.down);
    const x = mates.reduce((sum, o) => sum + o.x, 0) / (mates.length || 1);
    if (mates.length && Math.abs(x - unit.x) > Math.max(24, UNIT_STATS[unit.kind].width + 6)) return x;
    unit.join = false;
  }
  if (order === 'retreat') return home;
  if (order === 'hold') return null;
  const wp = unit.wp ?? scene.waypoint[unit.team];
  if (order === 'move' && wp !== undefined) return wp + (unit.group ? ((unit.slot ?? 0) - 1) * 9 : 0); // als Gruppe nebeneinander ankommen
  if (order === 'bunker') return null;
  if (unit.seen && scene.time - unit.seen.t < MEMORY) return unit.seen.x;
  // Trupp: beim Anführer bleiben
  if (isSoldier(unit.kind) && unit.kind !== 'sniper') {
    let leader = unit;
    for (const o of units) if (o.team === unit.team && !o.down && isSoldier(o.kind) && (o.id ?? 0) < (leader.id ?? 0) && Math.abs(o.x - unit.x) < 60 && Math.abs(o.y - unit.y) < 24) leader = o;
    if (leader !== unit && Math.abs(leader.x - unit.x) > 26) return leader.x;
  }
  let flag: number | null = null;
  for (const f of scene.flags) if (f.owner !== unit.team && (flag === null || Math.abs(f.x - unit.x) < Math.abs(flag - unit.x))) flag = f.x;
  if (flag !== null) return flag;
  // Angriff ohne Sichtkontakt: auf den nächsten Gegner vorrücken (beide Seiten laufen aufeinander zu)
  if (order === 'attack' && UNIT_STATS[unit.kind].range) {
    let foe: number | null = null;
    for (const o of units) if (o.team !== unit.team && !o.down && o.kind !== 'medic' && !UNIT_STATS[o.kind].air && (foe === null || Math.abs(o.x - unit.x) < Math.abs(foe - unit.x))) foe = o.x;
    if (foe !== null && Math.abs(foe - unit.x) > 12) return foe;
  }
  return 'patrol';
}

/** zum Ziel: geradeaus, und wenn das nicht geht, dem gesuchten Weg folgen */
function goTo(sim: Sim, scene: Scene, units: CombatUnit[], unit: CombatUnit, goal: number | 'patrol', speed: number) {
  if (unit.jump) return true;
  let aim = goal === 'patrol' ? null : goal;
  unit.goal = aim ?? undefined;
  if (aim !== null) {
    if (unit.path?.length) {
      if ((unit.repath ?? 0) < scene.time) unit.path = undefined;
      else {
        while (unit.path.length && Math.abs(unit.path[0].x - unit.x) < 1.5) unit.path.shift();
        if (unit.path.length) aim = unit.path[0].x;
      }
    }
    if (Math.abs(aim - unit.x) < (unit.path?.length ? 0.5 : 4)) return false;
    unit.dir = aim < unit.x ? -1 : 1;
  }
  // kein Fortschritt (Hin und Her vor einem Hindernis)? Dann einen Umweg suchen
  if (aim !== null && isSoldier(unit.kind)) {
    if (!unit.track || scene.time - unit.track.t > 80) unit.track = { x: unit.x, t: scene.time };
    else if (scene.time - unit.track.t === 80 && Math.abs(unit.x - unit.track.x) < 4 && !unit.path?.length) {
      unit.repath = scene.time + 120;
      unit.path = findPath(sim, unit.kind, unit, goal as number, 2000) ?? undefined;
    }
  }
  const before = unit.x, moved = walk(sim, units, unit, speed);
  if (!moved) {
    if (goal === 'patrol') unit.dir = unit.dir === 1 ? -1 : 1;
    else if (isSoldier(unit.kind) && !unit.stuck && (unit.repath ?? 0) < scene.time) { // Umweg suchen (nicht in jedem Schritt)
      unit.repath = scene.time + 60;
      unit.path = findPath(sim, unit.kind, unit, goal, 2000) ?? undefined;
      if (unit.path) return false;
    }
    // Panzer walzen sich durch Schutt und Mauerreste
    if (unit.kind === 'tank' && unit.broken !== 'drive' && scene.time % 6 === 0) crush(sim, unit.x, Math.floor(unit.y), unit.dir, 10, UNIT_STATS.tank.height + climbOf('tank'));
    if (goal !== 'patrol' && unit.kind === 'engineer' && !unit.path && scene.time % 8 === 0) dig(sim, unit.x, Math.floor(unit.y), unit.dir, UNIT_STATS.engineer.height);
  }
  return unit.x !== before || moved;
}

/** Sanitäter: Verwundete aus der Gefahr tragen und gesund pflegen, Leichtverletzte verbinden */
function medic(sim: Sim, scene: Scene, units: CombatUnit[], unit: CombatUnit): boolean {
  const threat = () => {
    let foe: CombatUnit | null = null;
    for (const o of units) if (o.team !== unit.team && !o.down && o.kind !== 'medic' && UNIT_STATS[o.kind].range && Math.abs(o.x - unit.x) < 140 && (!foe || Math.abs(o.x - unit.x) < Math.abs(foe.x - unit.x))) foe = o;
    return foe;
  };
  if (unit.carry !== undefined) {
    const p = units.find((o) => o.id === unit.carry && o.down);
    if (!p) { unit.carry = undefined; return false; }
    const foe = threat();
    unit.dir = foe ? (foe.x < unit.x ? 1 : -1) : unit.team === 1 ? -1 : 1;
    const moved = !!foe && (unit.hauled ?? 0) < 90 && walk(sim, units, unit, 0.5);
    if (moved) { unit.walk = (unit.walk ?? 0) + 1; unit.hauled = (unit.hauled ?? 0) + 0.5; p.x = unit.x; p.y = unit.y; p.dir = unit.dir; }
    else if (!unit.jump) { p.carried = undefined; p.safe = true; p.x = unit.x; p.y = unit.y; unit.carry = undefined; unit.walk = 0; }
    unit.stance = 'stand';
    return true;
  }
  let patient: CombatUnit | null = null, best = Infinity;
  for (const o of units) {
    if (o === unit || o.team !== unit.team || !isSoldier(o.kind) || o.carried !== undefined) continue;
    const d = Math.abs(o.x - unit.x), hurt = o.down ? d < 400 : o.hp < UNIT_STATS[o.kind].hp && d < 120;
    const score = d + (o.down ? 0 : 1000); // Schwerverletzte zuerst
    if (hurt && score < best) { patient = o; best = score; }
  }
  if (!patient) return false;
  unit.dir = patient.x < unit.x ? -1 : 1;
  if (Math.abs(patient.x - unit.x) > 11 || Math.abs(patient.y - unit.y) > 8) {
    unit.walk = goTo(sim, scene, units, unit, patient.x, UNIT_STATS.medic.speed) ? (unit.walk ?? 0) + 1 : 0;
  } else if (patient.down && !patient.safe && threat()) {
    unit.carry = patient.id; patient.carried = unit.id; unit.hauled = 0;
  } else {
    unit.walk = 0; unit.stance = 'crouch';
    if (patient.down) {
      patient.bleed = 0;
      patient.hp += UNIT_STATS[patient.kind].hp / 200; // ~10 s Pflege
      if (patient.hp >= UNIT_STATS[patient.kind].hp) { patient.hp = UNIT_STATS[patient.kind].hp; patient.down = false; patient.safe = false; patient.revived = (patient.revived ?? 0) + 1; patient.stance = 'stand'; }
    } else if (unit.cooldown === 0) { patient.hp = Math.min(UNIT_STATS[patient.kind].hp, patient.hp + 1); unit.cooldown = UNIT_STATS.medic.rate; }
  }
  return true;
}

export const orderOf = (scene: Scene, unit: CombatUnit) => unit.order ?? scene.orders[unit.team];

/** Bunker besetzen (nur beim Befehl „bunker“): höchstens vier schießen aus der Scharte, der Rest sichert dahinter */
function useBunker(sim: Sim, scene: Scene, units: CombatUnit[], unit: CombatUnit, shots: CombatShot[], target: CombatUnit | null, speed: number) {
  if (orderOf(scene, unit) !== 'bunker') {
    if (unit.inside !== undefined) { // hinten heraustreten
      const b = units.find((o) => o.id === unit.inside);
      unit.inside = undefined;
      if (b) unit.x = b.x - b.dir * (16 + (unit.slot ?? 0) * 5);
    }
    return false;
  }
  const squad = unit.squad ?? unit.id!;
  const room = (b: CombatUnit) => unit.inside === b.id || units.filter((o) => o.inside === b.id).length < BUNKER_PLACES;
  let best: CombatUnit | null = null, bestScore = Infinity;
  for (const b of units) {
    if (b.kind !== 'bunker' || b.team !== unit.team || (b.garrison !== undefined && b.garrison !== squad)) continue;
    const score = (room(b) ? 0 : 1e6) + Math.abs(b.x - unit.x);
    if (score < bestScore) { best = b; bestScore = score; }
  }
  if (!best) return false;
  best.garrison = squad;
  const free = room(best), id = unit.id ?? 0;
  // wer keinen Platz mehr findet, stellt sich hinter dem Bunker auf
  const rank = units.filter((o) => (o.squad ?? o.id) === squad && o.inside === undefined && !o.down && (o.id ?? 0) < id).length;
  const spot = free ? best.x : Math.max(8, Math.min(sim.w - 9, best.x - best.dir * (18 + rank * 9)));
  if (Math.abs(spot - unit.x) > (free ? 16 : 4) || Math.abs(best.y - unit.y) > 10) { unit.walk = goTo(sim, scene, units, unit, spot, speed) ? (unit.walk ?? 0) + 1 : 0; return true; }
  unit.walk = 0; unit.dir = best.dir;
  if (free) { unit.inside = best.id; unit.x = best.x; unit.y = best.y; unit.stance = 'stand'; }
  else { if (target) unit.dir = target.x < unit.x ? -1 : 1; unit.stance = target && unit.cooldown <= 6 ? 'stand' : 'crouch'; }
  if (target) fire(sim, scene, unit, target, shots);
  return true;
}

/** Freien Sandsack übernehmen oder einen neuen planen – im Trupp abwechselnd links und rechts der Mitte */
function claimBag(sim: Sim, scene: Scene, units: CombatUnit[], unit: CombatUnit, build: boolean) {
  const free = (b: Bag) => !units.some((o) => o !== unit && o.post === b.id);
  const own = scene.bags.filter((b) => b.team === unit.team && Math.abs(b.y - unit.y) < 20);
  let bag: Bag | undefined;
  for (const b of own) if (free(b) && Math.abs(b.x - unit.x) < 40 && (!bag || Math.abs(b.x - unit.x) < Math.abs(bag.x - unit.x))) bag = b;
  if (!bag && build) {
    if (scene.bags.length >= BAG_LIMIT) return undefined;
    const squad = unit.squad ?? unit.id!;
    const mates = units.filter((o) => (o.squad ?? o.id) === squad && isSoldier(o.kind));
    const anchor = own.find((b) => b.squad === squad && Math.abs(b.anchor - unit.x) < 90)?.anchor ?? Math.round(mates.reduce((sum, o) => sum + o.x, 0) / (mates.length || 1));
    const count = (side: number) => own.filter((b) => b.squad === squad && b.anchor === anchor && b.dir === side).length;
    const first: 1 | -1 = count(-1) <= count(1) ? -1 : 1;
    for (let k = 0; k < 8 && !bag; k++) for (const side of [first, -first as 1 | -1]) {
      const x = anchor + side * (13 + k * 18);
      if (x < 12 || x > sim.w - 13 || own.some((b) => Math.abs(b.x - x) < 17) || standAt(sim, x, Math.floor(unit.y), unit.kind, 10, 10, 8) === null) continue;
      scene.bags.push((bag = { id: scene.ids++, x, y: Math.floor(unit.y), dir: side, team: unit.team, cells: [], squad, anchor, planned: true }));
      break;
    }
  }
  unit.post = bag?.id;
  return bag;
}

/** Seite, aus der die Stellung bedroht wird: nächster Gegner an der Truppmitte, sonst nach außen */
function threatSide(units: CombatUnit[], bag: Bag): 1 | -1 {
  let foe: CombatUnit | null = null;
  for (const o of units) if (o.team !== bag.team && !o.down && o.kind !== 'medic' && !UNIT_STATS[o.kind].air && Math.abs(o.x - bag.anchor) < 320 && (!foe || Math.abs(o.x - bag.anchor) < Math.abs(foe.x - bag.anchor))) foe = o;
  return foe ? (foe.x < bag.x ? -1 : 1) : bag.dir;
}

/** Sandsack besetzen (ein Soldat je Sack): beim Halten oder unter Beschuss; steht immer auf der bedrohungsfreien Seite */
function usePost(sim: Sim, scene: Scene, units: CombatUnit[], unit: CombatUnit, shots: CombatShot[], target: CombatUnit | null, speed: number) {
  const order = orderOf(scene, unit), pressed = (unit.suppression ?? 0) > 25;
  // Pioniere schanzen auch ohne Anlass einmal
  const eager = unit.kind === 'engineer' && !unit.built && unit.age! > 15 && order !== 'retreat';
  // Vormarsch: Deckung wieder verlassen, sobald es ruhig ist
  if (!eager && (order === 'move' || order === 'retreat' || (order === 'attack' && !target && !pressed))) { unit.post = undefined; return false; }
  let bag = unit.post === undefined ? undefined : scene.bags.find((b) => b.id === unit.post);
  if (!bag) {
    unit.post = undefined;
    if (!eager && order !== 'hold' && !pressed) return false;
    // nur unter Beschuss: natürliche Deckung in der Nähe geht vor dem Schanzen
    const natural = !eager && order !== 'hold' && (unit.cover !== undefined || (!!target && findCover(sim, unit, target) !== null));
    bag = claimBag(sim, scene, units, unit, !natural);
    if (!bag) return false;
  }
  const side = threatSide(units, bag), x = bag.x - side * 6;
  if (Math.abs(x - unit.x) > 2) {
    if (goTo(sim, scene, units, unit, x, speed)) { unit.walk = (unit.walk ?? 0) + 1; return true; }
    if (Math.abs(x - unit.x) > 6) { unit.post = undefined; return false; }
  }
  // schanzen dauert (Pioniere sind schneller)
  if (bag.planned && (bag.work = (bag.work ?? 0) + 1) >= (unit.kind === 'engineer' ? 6 : 30)) {
    bag.y = Math.floor(unit.y);
    bag.cells = sandbags(sim, bag.x, bag.y);
    bag.planned = false;
    unit.built = true;
  }
  unit.walk = 0; unit.dir = target ? (target.x < unit.x ? -1 : 1) : side;
  unit.stance = target && unit.cooldown <= 6 ? 'stand' : 'crouch';
  if (target) fire(sim, scene, unit, target, shots);
  return true;
}

/** Ein Denk- und Bewegungsschritt einer Bodeneinheit */
export function think(sim: Sim, scene: Scene, units: CombatUnit[], unit: CombatUnit, shots: CombatShot[]) {
  const stats = UNIT_STATS[unit.kind], soldier = isSoldier(unit.kind);
  if (unit.jump) return;
  const target = findTarget(sim, unit, units);
  unit.aim = !!target;
  if (target) unit.seen = { x: target.x, y: target.y, t: scene.time };
  else for (const n of scene.noise) { // Gehör
    if (n.team !== unit.team && Math.abs(n.x - unit.x) < n.loud && (!unit.seen || scene.time - unit.seen.t > 40)) unit.seen = { x: n.x, y: n.y, t: scene.time };
  }
  unit.stance = 'stand';
  const speed = stats.speed * (soldier && unit.hp === 1 ? 0.35 : soldier && unit.hp < stats.hp ? 0.7 : 1);

  // Ausweichen: Geschosse im Anflug und Feuer haben Vorrang
  const bomb = soldier ? incoming(unit, shots) : null;
  if (bomb !== null || (soldier && unit.fleeing)) {
    if (bomb !== null) unit.dir = bomb > unit.x ? -1 : 1;
    if (!walk(sim, units, unit, speed * 1.4)) unit.dir = unit.dir === 1 ? -1 : 1;
    unit.walk = (unit.walk ?? 0) + 1;
    return;
  }

  if (unit.kind === 'medic' && medic(sim, scene, units, unit)) return;

  if (unit.kind === 'engineer') {
    for (const o of units) if (o.team !== unit.team && !isSoldier(o.kind) && !UNIT_STATS[o.kind].air && Math.abs(o.x - unit.x) < UNIT_STATS[o.kind].width / 2 + 10 && Math.abs(o.y - unit.y) < 8 && unit.cooldown === 0) {
      o.hp -= 12; explode(sim, o.x, o.y - 4, 9, 18); unit.cooldown = 120; unit.dir = o.x < unit.x ? 1 : -1; unit.fleeing = 30;
    }
  }

  const order = orderOf(scene, unit);
  if (soldier && useBunker(sim, scene, units, unit, shots, target, speed)) return;
  if (soldier && usePost(sim, scene, units, unit, shots, target, speed)) return;
  if (target && !(stats.mag && unit.mag === 0)) {
    unit.dir = target.x < unit.x ? -1 : 1;
    unit.up = unit.y - target.y > stats.range * 0.12;
    const pressed = (unit.suppression ?? 0) > 25;
    if (soldier) {
      // Moral: zu viel Beschuss → zurückweichen
      if ((unit.suppression ?? 0) > 80 && unit.hp < stats.hp && order !== 'hold') { unit.dir = unit.dir === 1 ? -1 : 1; unit.walk = walk(sim, units, unit, speed) ? (unit.walk ?? 0) + 1 : 0; return; }
      if (pressed || unit.cover !== undefined) {
        if (unit.cover === undefined && scene.time % 10 === (unit.id ?? 0) % 10) unit.cover = findCover(sim, unit, target) ?? undefined;
        if (unit.cover !== undefined && Math.abs(unit.cover - unit.x) > 2) {
          const look = unit.dir;
          if (goTo(sim, scene, units, unit, unit.cover, speed)) { unit.walk = (unit.walk ?? 0) + 1; return; }
          unit.dir = look; unit.cover = undefined;
        } else if (unit.cover !== undefined) {
          unit.stance = unit.cooldown > 6 ? 'crouch' : 'stand'; // ducken, zum Schießen hochkommen
          if (!pressed && scene.time % 90 === 0) unit.cover = undefined;
        } else unit.stance = 'crouch';
      }
      if (unit.kind === 'sniper' && unit.stance === 'stand') unit.stance = 'prone';
      if (unit.stance === 'prone' && !clearShot(sim, unit.x, unit.y - 3, target.x, aimY(target))) unit.stance = 'crouch';
      // Feuer und Bewegung: die halbe Gruppe rückt vor, während die andere schießt
      const far = Math.abs(target.x - unit.x) > stats.range * 0.75;
      if (order === 'attack' && far && !pressed && unit.hp === stats.hp && (((unit.id ?? 0) + Math.floor(scene.time / 40)) & 1) && unit.cooldown > 8) {
        unit.walk = walk(sim, units, unit, speed) ? (unit.walk ?? 0) + 1 : 0;
        return;
      }
    }
    unit.walk = 0;
    fire(sim, scene, unit, target, shots);
    return;
  }
  unit.up = false;
  // unter Beschuss von etwas, das man nicht knacken kann (Panzer, Bunker): wenigstens in Deckung
  if (!target && soldier && (unit.suppression ?? 0) > 25) {
    let threat: CombatUnit | null = null;
    for (const o of units) if (o.team !== unit.team && !o.down && o.kind !== 'medic' && Math.abs(o.x - unit.x) < 200 && (!threat || Math.abs(o.x - unit.x) < Math.abs(threat.x - unit.x))) threat = o;
    if (threat) {
      if (unit.cover === undefined && scene.time % 10 === (unit.id ?? 0) % 10) unit.cover = findCover(sim, unit, threat) ?? undefined;
      if (unit.cover !== undefined) {
        if (Math.abs(unit.cover - unit.x) > 2 && goTo(sim, scene, units, unit, unit.cover, speed)) { unit.walk = (unit.walk ?? 0) + 1; return; }
        unit.stance = 'crouch'; unit.walk = 0; return;
      }
    }
  }
  if (soldier && (unit.suppression ?? 0) > 40) { unit.stance = 'crouch'; unit.walk = 0; return; }
  const goal = destination(sim, scene, unit, units);
  let moving = goal !== null && goTo(sim, scene, units, unit, goal, speed);
  // angekommen oder wartend: nicht aufeinander stehen, sondern auffächern
  if (!moving && soldier) {
    const near = units.find((o) => o !== unit && o.team === unit.team && isSoldier(o.kind) && Math.abs(o.x - unit.x) < 5 && Math.abs(o.y - unit.y) < 8);
    if (near) {
      unit.dir = near.x > unit.x || (near.x === unit.x && (near.id ?? 0) > (unit.id ?? 0)) ? -1 : 1;
      moving = walk(sim, units, unit, speed);
    }
  }
  unit.walk = moving ? (unit.walk ?? 0) + 1 : 0;
}

/** Nachschub: an Kiste oder eigener Flagge auffüllen; ohne Nachschubpunkt tröpfelt er langsam nach */
export function resupply(scene: Scene, unit: CombatUnit) {
  const stats = UNIT_STATS[unit.kind];
  if (!stats.mag || unit.ammo === undefined) return;
  const near = (o: { x: number; y: number }) => Math.abs(o.x - unit.x) < 16 && Math.abs(o.y - unit.y) < 16;
  if (scene.crates.some((c) => c.team === unit.team && near(c)) || scene.flags.some((f) => f.owner === unit.team && near(f))) {
    if (scene.time % 10 === 0 && (unit.ammo < stats.stock! || unit.mag === 0)) { unit.mag = stats.mag; unit.ammo = stats.stock!; }
    return;
  }
  if (unit.mag === 0 && !scene.crates.some((c) => c.team === unit.team) && (unit.dry = (unit.dry ?? 0) + 1) > 200) { unit.mag = stats.mag; unit.dry = 0; }
}

/** Flaggenpunkte erobern: wer allein dort steht, zieht sie auf seine Seite */
export function captureFlags(scene: Scene, units: CombatUnit[]) {
  for (const f of scene.flags) {
    let a = 0, b = 0;
    for (const u of units) if (!UNIT_STATS[u.kind].air && !u.chute && !u.down && Math.abs(u.x - f.x) < 24 && Math.abs(u.y - f.y) < 24) u.team === 1 ? a++ : b++;
    if (a && !b) f.capture = Math.min(100, f.capture + Math.min(3, a));
    else if (b && !a) f.capture = Math.max(-100, f.capture - Math.min(3, b));
    if (f.capture >= 100) f.owner = 1 as CombatTeam;
    else if (f.capture <= -100) f.owner = 2 as CombatTeam;
    else if (f.owner && Math.sign(f.capture) !== (f.owner === 1 ? 1 : -1)) f.owner = 0;
  }
}

