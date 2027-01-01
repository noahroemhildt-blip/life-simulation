/** Gefecht in der Sandbox: absetzen, Schritt für Schritt rechnen, zeichnen. */
import type { Sim } from './engine';
import { drawSoldier, type Pose } from './soldier-art';
import { drawChute, drawVehicle, IDLE } from './vehicle-art';
import { isSolid, explode, chip, put, smoke, fire as flames } from './combat-world';
import { ID } from './elements';
import { UNIT_STATS, SQUADS, VEHICLE_NAMES, SLIT, isSoldier, canHarm, COMBAT_UNIT_LIMIT, type SquadId, type SquadInfo, type OrderMode, type CombatKind, type CombatShot, type CombatTeam, type CombatUnit, type DeployKind, type Orders, wound, STRIKE_SHELLS, STRIKE_RELOAD, OFFICER_RANGE, DROP_HEIGHT } from './combat-types';
import { sceneOf, dropScene, type Scene } from './combat-scene';
import { standAt } from './combat-path';
import { isClear, occupied, midY, heightOf, bombRun, flyUnit, environment, findTarget, fire, think, resupply, captureFlags, orderOf } from './combat-ai';

export * from './combat-types';

const FALLEN_TICKS = 60, WRECK_TICKS = 160, WRECK_LIMIT = 24, FLAG_LIMIT = 6;

/** Alle Einheiten, Geschosse, Gefallenen, Wracks, Flaggen und Nachschub entfernen */
export function clearCombat(units: CombatUnit[], shots: CombatShot[]) {
  units.length = 0; shots.length = 0; dropScene(units);
}

function openFeet(sim: Sim, x: number, y: number, kind: CombatKind, units: CombatUnit[]): number | null {
  const { height } = UNIT_STATS[kind];
  for (let d = 0; d <= 12; d++) {
    for (const feet of d === 0 ? [y] : [y - d, y + d]) {
      if (feet <= height || feet >= sim.h || standAt(sim, x, feet, kind, 0, 0) === null) continue;
      if (!occupied(units, x, feet, { kind }, -1)) return feet;
    }
  }
  return null;
}

function teamDir(units: CombatUnit[], team: CombatTeam): -1 | 1 {
  let right = 0, left = 0;
  for (const other of units) if (other.team === team) other.dir > 0 ? right++ : left++;
  return right === left ? (team === 1 ? 1 : -1) : right > left ? 1 : -1;
}

/** erste feste Oberfläche unter (x, y) */
function ground(sim: Sim, x: number, y: number) {
  let feet = Math.max(1, Math.min(sim.h - 1, Math.round(y)));
  while (feet < sim.h - 1 && !isSolid(sim, Math.round(x), feet)) feet++;
  while (feet > 1 && isSolid(sim, Math.round(x), feet - 1)) feet--;
  return feet;
}

export function spawnCombatUnit(sim: Sim, units: CombatUnit[], kind: DeployKind, team: CombatTeam, x: number, y: number): boolean {
  const scene = sceneOf(units);
  x = Math.max(6, Math.min(sim.w - 7, Math.round(x)));
  if (kind === 'waypoint') {
    // ist ein Trupp angetippt, gilt der Zielpunkt nur für ihn
    if (scene.selected !== undefined && units.some((u) => u.squad === scene.selected)) commandSquad(units, scene.selected, 'move', x, y);
    else { scene.waypoint[team] = x; scene.waypointY[team] = y; for (const u of units) if (u.team === team) { u.wp = undefined; u.wpY = undefined; } }
    return true;
  }
  if (kind === 'flag') {
    if (scene.flags.length >= FLAG_LIMIT) return false;
    scene.flags.push({ x, y: ground(sim, x, y), capture: 0, owner: 0 });
    return true;
  }
  if (kind === 'supply') {
    if (scene.crates.length >= FLAG_LIMIT) scene.crates.shift();
    scene.crates.push({ x, y: ground(sim, x, y), team });
    return true;
  }
  if (kind === 'strike') {
    if ((scene.reload?.[team] ?? 0) > scene.time) return false;
    (scene.reload ??= {})[team] = scene.time + STRIKE_RELOAD;
    scene.salvo ??= [];
    for (let i = 0; i < STRIKE_SHELLS; i++) scene.salvo.push({ x: Math.max(2, Math.min(sim.w - 3, x + Math.round((Math.random() - 0.5) * 60))), team, at: scene.time + 30 + i * 6 });
    return true;
  }
  if (kind === 'bunker-l' || kind === 'bunker-r') {
    if (!spawnOne(sim, units, 'bunker', team, x, y)) return false;
    units[units.length - 1].dir = kind === 'bunker-l' ? -1 : 1;
    return true;
  }
  if (kind in SQUADS) return spawnSquad(sim, units, kind as SquadId, team, x, y);
  return spawnOne(sim, units, kind as CombatKind, team, x, y);
}

/** einen ganzen Trupp nebeneinander absetzen */
function spawnSquad(sim: Sim, units: CombatUnit[], group: SquadId, team: CombatTeam, x: number, y: number) {
  const members = SQUADS[group].members;
  if (units.length + members.length > COMBAT_UNIT_LIMIT) return false;
  const squad = sceneOf(units).ids++;
  let placed = 0;
  members.forEach((kind, slot) => {
    if (!spawnOne(sim, units, kind, team, x + (slot - (members.length - 1) / 2) * 10, y)) return;
    Object.assign(units[units.length - 1], { squad, group, slot }); placed++;
  });
  return placed > 0;
}

/** Trupps für die Oberfläche (Fahrzeuge zählen als eigener Trupp) */
export function listSquads(units: CombatUnit[]): SquadInfo[] {
  const scene = sceneOf(units), map = new Map<number, SquadInfo>();
  for (const u of units) {
    if (u.kind === 'bunker') continue; // Bauwerk, keine Einheit
    const id = u.squad ?? u.id!;
    let s = map.get(id);
    if (!s) map.set(id, (s = { id, team: u.team, name: u.group ? SQUADS[u.group].name : VEHICLE_NAMES[u.kind] ?? u.kind, count: 0, hp: 0, max: 0, order: orderOf(scene, u) }));
    if (u.group) s.name = SQUADS[u.group].name; // angeschlossene Fahrzeuge benennen den Trupp nicht
    s.count++; s.hp += Math.max(0, u.hp); s.max += UNIT_STATS[u.kind].hp;
  }
  return [...map.values()];
}

export function selectSquad(units: CombatUnit[], id: number | null) { sceneOf(units).selected = id ?? undefined; }
export const selectedSquad = (units: CombatUnit[]) => sceneOf(units).selected ?? null;

const BANNER_W = 13, BANNER_H = 13;
/** 3×5-Zeichen je Trupp bzw. Fahrzeug */
const GLYPHS: Record<string, string> = {
  'sq-rifle': '110101110101101', 'sq-mg': '101111111101101', 'sq-rpg': '110101110100100', 'sq-sniper': '011100010001110', 'sq-grenade': '011100101101011',
  'sq-medic': '000010111010000', 'sq-engineer': '111100110100111', tank: '111010010010010', artillery: '010101111101101', bunker: '110101110101110',
  'sq-flame': '010011111111010', 'sq-mortar': '001011010100111', 'sq-aa': '010111010010101', 'sq-para': '010111101010010', 'sq-shield': '111101101101010', 'sq-command': '010111010111101', jeep: '000011111111101',
  drone: '110101101101110', helicopter: '101101111101101', jet: '001001001101010', bomber: '101101010101101',
};
/** Banner je Trupp: (x, y) = Spitze unten, sie schwebt über dem Trupp; Banner weichen einander nach oben aus */
export function banners(units: CombatUnit[]) {
  const map = new Map<number, CombatUnit[]>();
  for (const u of units) { const id = u.squad ?? u.id; if (id === undefined || u.kind === 'bunker') continue; const list = map.get(id); if (list) list.push(u); else map.set(id, [u]); }
  const out: { id: number; team: CombatTeam; x: number; y: number; glyph: string; count: number }[] = [];
  for (const [id, list] of [...map].sort((a, b) => a[0] - b[0])) {
    const x = Math.round(list.reduce((sum, u) => sum + u.x, 0) / list.length);
    let y = Math.round(Math.min(...list.map((u) => u.y - (UNIT_STATS[u.kind].mark ?? UNIT_STATS[u.kind].height))) - 5);
    y = Math.max(BANNER_H + 1, y);
    for (let tries = 0; tries < 6; tries++) {
      const hit = out.find((b) => Math.abs(b.x - x) < BANNER_W + 1 && Math.abs(b.y - y) < BANNER_H + 1);
      if (!hit || hit.y - BANNER_H - 1 < BANNER_H) break;
      y = hit.y - BANNER_H - 1;
    }
    out.push({ id, team: list[0].team, x, y, glyph: GLYPHS[list.find((u) => u.group)?.group ?? list[0].kind] ?? '', count: list.length });
  }
  return out;
}
export function bannerAt(units: CombatUnit[], x: number, y: number): number | null {
  const hit = banners(units).find((b) => Math.abs(x - b.x) <= BANNER_W / 2 + 1 && y <= b.y + 1 && y >= b.y - BANNER_H - 1);
  return hit?.id ?? null;
}

/** nach unten spitzes Fünfeck in Teamfarbe mit Zeichen und einem Punkt je Mann */
function drawBanners(ctx: CanvasRenderingContext2D, units: CombatUnit[], selected?: number) {
  for (const b of banners(units)) {
    const top = b.y - BANNER_H;
    const shape = (grow: number, color: string) => {
      box(ctx, b.x - BANNER_W / 2 - grow, top - grow, BANNER_W + grow * 2, 8 + grow, color);
      for (let i = 0; i < 5; i++) { const half = (BANNER_W / 2) * (1 - (i + 1) / 6) + grow; box(ctx, b.x - half, top + 8 + i, half * 2, 1, color); }
    };
    shape(1, b.id === selected ? '#ffe866' : '#11130f');
    shape(0, teamColor(b.team));
    for (let i = 0; i < 15; i++) if (b.glyph[i] === '1') box(ctx, b.x - 1.5 + (i % 3), top + 1.5 + Math.floor(i / 3), 1, 1, '#11130f');
    for (let i = 0; i < Math.min(4, b.count); i++) box(ctx, b.x - Math.min(4, b.count) + i * 2 + 0.5, top + 7.5, 1, 1, '#ffffff');
  }
}

/** Befehl an einen einzelnen Trupp */
export function commandSquad(units: CombatUnit[], id: number, order: OrderMode, x?: number, y?: number) {
  const inBunker = new Set<number>();
  for (const u of units) {
    if ((u.squad ?? u.id) !== id) continue;
    u.order = order; u.wp = x; u.wpY = y; u.join = false; u.path = undefined; u.post = undefined; u.cover = undefined; u.seen = undefined;
    if (order === 'hold') u.built = false; // Pioniere bauen an der neuen Stelle
    if (u.inside !== undefined && order !== 'hold' && order !== 'bunker') { inBunker.add(u.inside); leaveBunker(units, u); }
  }
  for (const b of units) if (inBunker.has(b.id!)) b.garrison = undefined;
}

/**
 * Trupp auflösen: Soldaten füllen Lücken anderer Trupps, ein Fahrzeug schließt sich dem nächsten
 * anderen Trupp an (am liebsten einem mit Soldaten) und folgt dessen Befehlen. Bunker bleiben stehen.
 */
export function mergeSquad(units: CombatUnit[], id: number): boolean {
  const members = units.filter((u) => (u.squad ?? u.id) === id && u.kind !== 'bunker');
  if (!members.length) return false;
  const team = members[0].team;
  const squads = (keep: (u: CombatUnit) => boolean) => {
    const map = new Map<number, CombatUnit[]>();
    for (const u of units) {
      const key = u.squad ?? u.id;
      if (u.team === team && key !== undefined && key !== id && keep(u)) map.set(key, [...(map.get(key) ?? []), u]);
    }
    return [...map.entries()];
  };
  const follow = (unit: CombatUnit, squad: number, lead: CombatUnit) =>
    Object.assign(unit, { squad, order: lead.order, wp: lead.wp, wpY: lead.wpY, join: true, path: undefined, post: undefined, cover: undefined });
  const inBunker = new Set<number>();
  let moved = 0;
  for (const unit of members) {
    if (!isSoldier(unit.kind)) {
      let best: { squad: number; list: CombatUnit[]; score: number } | null = null;
      for (const [squad, list] of squads((u) => u.kind !== 'bunker')) {
        const score = (list.some((u) => isSoldier(u.kind)) ? 0 : 1e6) + Math.abs(list[0].x - unit.x);
        if (!best || score < best.score) best = { squad, list, score };
      }
      if (!best) continue;
      for (const mate of best.list) mate.squad = best.squad; // einzelnes Fahrzeug wird zum Trupp
      follow(unit, best.squad, best.list.find((u) => u.group) ?? best.list[0]);
      moved++;
      continue;
    }
    let best: { squad: number; list: CombatUnit[]; slot: number; score: number } | null = null;
    for (const [squad, list] of squads((u) => isSoldier(u.kind) && u.squad !== undefined)) {
      const plan: CombatKind[] = list[0].group ? SQUADS[list[0].group].members : [];
      const taken = new Set(list.map((u) => u.slot));
      const gaps = plan.map((_, slot) => slot).filter((slot) => !taken.has(slot));
      const same = gaps.find((slot) => plan[slot] === unit.kind);
      // Lücke mit gleicher Waffe vor anderer Lücke, sonst der kleinste (dann nächste) Trupp
      const rank = same !== undefined ? 0 : gaps.length ? 1 : 2;
      const score = rank * 1e6 + list.length * 1e4 + Math.abs(list[0].x - unit.x);
      if (!best || score < best.score) best = { squad, list, slot: same ?? gaps[0] ?? Math.max(...list.map((u) => u.slot ?? 0)) + 1, score };
    }
    if (!best) continue;
    if (unit.inside !== undefined) { inBunker.add(unit.inside); leaveBunker(units, unit); }
    follow(unit, best.squad, best.list[0]);
    Object.assign(unit, { group: best.list[0].group, slot: best.slot });
    moved++;
  }
  if (!moved) return false;
  for (const b of units) if (inBunker.has(b.id!)) b.garrison = undefined;
  const scene = sceneOf(units);
  if (scene.selected === id && !units.some((u) => (u.squad ?? u.id) === id)) scene.selected = undefined;
  return true;
}

/** Zielpunkte aller Trupps (Bewegen, Bunker, Rückzug) */
export function targets(units: CombatUnit[], width: number) {
  const scene = sceneOf(units), out: { squad: number; team: CombatTeam; x: number; y: number }[] = [], seen = new Set<number>();
  for (const u of units) {
    const squad = u.squad ?? u.id;
    if (squad === undefined || seen.has(squad)) continue;
    seen.add(squad);
    const order = orderOf(scene, u), wp = u.wp ?? scene.waypoint[u.team];
    if (order === 'move' && wp !== undefined) out.push({ squad, team: u.team, x: wp, y: u.wpY ?? scene.waypointY[u.team] ?? u.y });
    else if (order === 'retreat') out.push({ squad, team: u.team, x: u.team === 1 ? 10 : width - 10, y: u.y });
    else if (order === 'bunker') {
      let bunker: CombatUnit | null = null;
      for (const b of units) if (b.kind === 'bunker' && b.team === u.team && (b.garrison === undefined || b.garrison === squad) && (!bunker || b.garrison === squad || Math.abs(b.x - u.x) < Math.abs(bunker.x - u.x))) bunker = b;
      if (bunker && u.inside === undefined) out.push({ squad, team: u.team, x: bunker.x, y: bunker.y });
    }
  }
  return out;
}

/** dünne Linie vom Banner zum Zielpunkt, dort ein Kreuz */
function drawTargets(ctx: CanvasRenderingContext2D, units: CombatUnit[], width: number) {
  const flags = banners(units);
  for (const t of targets(units, width)) {
    const from = flags.find((b) => b.id === t.squad);
    if (!from) continue;
    const color = teamColor(t.team), y = t.y - 1, steps = Math.ceil(Math.hypot(t.x - from.x, y - from.y) * 2);
    for (let i = 0; i <= steps; i++) box(ctx, Math.round((from.x + ((t.x - from.x) * i) / (steps || 1)) * 2) / 2, Math.round((from.y + ((y - from.y) * i) / (steps || 1)) * 2) / 2, 0.5, 0.5, color);
    for (let d = -3; d <= 3; d += 0.5) { box(ctx, t.x + d, y + d, 1, 1, color); box(ctx, t.x + d, y - d, 1, 1, color); }
  }
}

/** hinten aus dem Bunker treten */
function leaveBunker(units: CombatUnit[], u: CombatUnit) {
  const bunker = units.find((b) => b.id === u.inside);
  u.inside = undefined;
  if (bunker) u.x = bunker.x - bunker.dir * (16 + (u.slot ?? 0) * 5);
}

function spawnOne(sim: Sim, units: CombatUnit[], kind: CombatKind, team: CombatTeam, x: number, y: number): boolean {
  const scene = sceneOf(units);
  x = Math.max(6, Math.min(sim.w - 7, Math.round(x)));
  if (units.length >= COMBAT_UNIT_LIMIT) return false;
  const { width, height, air, hp } = UNIT_STATS[kind];
  const add = (ux: number, uy: number, extra?: Partial<CombatUnit>) => {
    const id = scene.ids++;
    units.push({ kind, team, x: ux, y: uy, dir: teamDir(units, team), hp, cooldown: 0, id, squad: id, ...extra });
    if (!air && !extra?.chute) smoke(sim, ux, uy - 1, width / 2, 6, 0.3, -0.1, 40);
    return true;
  };

  if (air) {
    x = Math.max(Math.ceil(width / 2) + 2, Math.min(sim.w - Math.ceil(width / 2) - 3, x));
    const from = Math.max(height + 1, Math.min(sim.h - 1, Math.round(y + height / 2)));
    for (let feet = from; feet > height && feet > from - 60; feet--) if (isClear(sim, x, feet, width, height)) return add(x, feet);
    return false;
  }

  x = Math.max(width, Math.min(sim.w - width - 1, x));
  if (kind === 'para') { // Fallschirmjäger springen immer über dem Klickpunkt ab, wenn dort Himmel ist
    const drop = Math.max(height + 1, Math.round(y) - DROP_HEIGHT);
    if (drop + 12 < sim.h && isClear(sim, x, drop, width, height) && isClear(sim, x, drop + 12, width, 12)) return add(x, drop, { chute: true });
  }
  let feet: number | null = null, spawnX = x;
  for (let d = 0; d < 24 && feet === null; d++) {
    for (const nx of d === 0 ? [x] : [x + d, x - d]) {
      if (nx < width || nx >= sim.w - width) continue;
      feet = openFeet(sim, nx, Math.max(height + 1, Math.round(y)), kind, units);
      if (feet !== null) { spawnX = nx; break; }
    }
  }
  if (feet !== null) return add(spawnX, feet);
  // Soldaten, die hoch in der Luft abgesetzt werden, kommen am Fallschirm
  const top = Math.max(height + 1, Math.round(y));
  if (isSoldier(kind) && top + 12 < sim.h && isClear(sim, x, top, width, height) && isClear(sim, x, top + 12, width, 12)) return add(x, top, { chute: true });
  return false;
}

function fallChute(sim: Sim, unit: CombatUnit) {
  const x = Math.round(unit.x), next = unit.y + 0.6;
  if (next < sim.h - 1 && !isSolid(sim, x, Math.floor(next))) { unit.y = next; return; }
  unit.y = ground(sim, x, next); unit.chute = false;
}

/** Fahrzeuge legen sich an den Hang */
function lean(sim: Sim, u: CombatUnit) {
  if (u.kind !== 'tank' && u.kind !== 'artillery' && u.kind !== 'jeep') return;
  const half = UNIT_STATS[u.kind].width * 0.4, feet = Math.floor(u.y);
  const floor = (x: number) => { let y = feet - 10; while (y < Math.min(sim.h - 1, feet + 10) && !isSolid(sim, Math.round(x), y)) y++; return y; };
  const l = floor(u.x - half), r = floor(u.x + half);
  const angle = Math.max(-0.55, Math.min(0.55, Math.atan2(r - l, half * 2)));
  u.tilt = (u.tilt ?? 0) + (angle - (u.tilt ?? 0)) * 0.3;
  u.sink = Math.max(0, Math.min(5, (l + r) / 2 - feet));
}

/** um den Fußpunkt gedreht zeichnen */
function tilted(ctx: CanvasRenderingContext2D, u: CombatUnit, draw: () => void) {
  if ((!u.tilt && !u.sink) || !ctx.rotate) return draw();
  ctx.save();
  ctx.translate(u.x, u.y + (u.sink ?? 0)); ctx.rotate(u.tilt ?? 0); ctx.translate(-u.x, -u.y);
  draw();
  ctx.restore();
}

/** Treffer: Schmerz, Unterdrückung; bei Fahrzeugen fällt ab halbem Zustand Antrieb oder Waffe aus */
function harm(unit: CombatUnit, damage: number) {
  unit.hp -= damage;
  unit.hurt = 3;
  unit.suppression = Math.min(120, (unit.suppression ?? 0) + 30);
  unit.alert = 120;
  wound(unit);
  const stats = UNIT_STATS[unit.kind];
  if (!isSoldier(unit.kind) && !unit.broken && unit.hp > 0 && unit.hp <= stats.hp / 2) unit.broken = (unit.id ?? Math.round(unit.x)) % 2 ? 'drive' : 'weapon';
}

function damageAt(units: CombatUnit[], shot: CombatShot, x: number, y: number) {
  const radius = Math.max(1, shot.radius);
  for (const unit of units) {
    if (unit.inside !== undefined || unit.down) continue;
    const stats = UNIT_STATS[unit.kind];
    const dx = Math.max(0, Math.abs(unit.x - x) - stats.width * 0.35);
    const dy = Math.max(0, Math.abs(midY(unit) - y) - stats.height * 0.35);
    const d2 = dx * dx + dy * dy;
    if (unit.team !== shot.team && d2 <= radius * radius && canHarm(shot.ammo, unit.kind)) harm(unit, shot.damage);
    else if (d2 <= radius * radius * 9) { unit.suppression = Math.min(120, (unit.suppression ?? 0) + 45); unit.alert = 120; }
  }
}

/** echte Stoffe an Fahrzeugen: Rauch bei Schaden, Feuer bei schwerem Schaden */
function damageSmoke(sim: Sim, scene: Scene, u: CombatUnit) {
  const stats = UNIT_STATS[u.kind];
  if (isSoldier(u.kind) || scene.time % 3 || u.hp > stats.hp * 0.7) return;
  const x = u.x - u.dir * stats.width * 0.25, y = u.y - stats.height - 1;
  smoke(sim, x, y, 1.5, u.hp > stats.hp * 0.35 ? 2 : 4, 0.2, -0.4, 90);
  if (u.hp <= stats.hp * 0.35) flames(sim, x, y, 1.5, 2, 0.3, 14, 600);
}

/** Gefallene und Wracks weiterbewegen */
function tickScene(sim: Sim, scene: Scene) {
  scene.time++;
  scene.sparks = scene.sparks.filter((k) => ++k.t < 3);
  scene.fallen = scene.fallen.filter((f) => {
    if (f.y < sim.h - 1 && !isSolid(sim, Math.round(f.x), Math.floor(f.y))) f.y += 1; // in der Luft Getroffene fallen
    return ++f.age < FALLEN_TICKS;
  });
  scene.wrecks = scene.wrecks.filter((w) => {
    if (!w.falling) {
      const strength = 1 - w.age / WRECK_TICKS, size = w.kind === 'drone' ? 1.5 : 4;
      if (scene.time % 2 === 0) {
        flames(sim, w.x - w.dir * size, w.y - size - 1, size, Math.round(size * strength), 0.3, 18, 700);
        smoke(sim, w.x, w.y - size * 2, size, Math.round(size * strength), 0.2, -0.5, 160);
      }
      // Wrack sackt ab, wenn der Boden darunter weggesprengt wird
      if (w.y < sim.h - 1 && !isSolid(sim, Math.round(w.x), Math.floor(w.y))) w.y += 1;
      return ++w.age < WRECK_TICKS;
    }
    w.age++; w.vy += 0.12; w.x += w.vx; w.y += w.vy;
    smoke(sim, w.x - w.dir * 6, w.y - 6, 1.5, 3, 0.2, -0.2, 110);
    flames(sim, w.x - w.dir * 5, w.y - 5, 1, 1, 0.2, 10, 600);
    if (w.x < 0 || w.x >= sim.w) return false;
    if (w.y >= sim.h - 1 || isSolid(sim, Math.round(w.x), Math.floor(w.y))) {
      w.y = ground(sim, w.x, w.y - 6); w.falling = false; w.age = 0;
      explode(sim, w.x, w.y - 2, w.kind === 'drone' ? 5 : 13, w.kind === 'drone' ? 10 : 20);
    }
    return true;
  });
}

export function tickCombat(sim: Sim, units: CombatUnit[], shots: CombatShot[], orders?: Orders) {
  const scene = sceneOf(units);
  if (orders) scene.orders = orders;
  tickScene(sim, scene);
  const heard = scene.noise.length;

  for (const unit of units) {
    const stats = UNIT_STATS[unit.kind];
    unit.id ??= scene.ids++;
    if (unit.cooldown > 0) unit.cooldown--;
    if (unit.fleeing) unit.fleeing--;
    if (unit.hurt) unit.hurt--;
    if (unit.suppression) unit.suppression--;
    unit.age = (unit.age ?? 0) + 1;
    if (unit.shot !== undefined) unit.shot++;
    if (unit.alert) unit.alert--;
    if (unit.chute) { fallChute(sim, unit); continue; }
    if (unit.down) {
      if (unit.carried !== undefined && !units.some((m) => m.id === unit.carried && m.carry === unit.id && !m.down && m.hp > 0)) unit.carried = undefined;
      if (unit.carried === undefined) { environment(sim, unit, scene); unit.hp -= unit.bleed ?? 0; }
      continue;
    }
    if (unit.inside !== undefined) {
      // Bunker zerstört: herausgeschleudert und verletzt
      const bunker = units.find((b) => b.id === unit.inside && b.hp > 0);
      if (!bunker) { unit.inside = undefined; harm(unit, 1); continue; }
      unit.x = bunker.x; unit.y = bunker.y;
      resupply(scene, unit);
      think(sim, scene, units, unit, shots);
      continue;
    }
    const before = unit.hp, free = environment(sim, unit, scene);
    if (unit.hp < before) wound(unit);
    if (!free || unit.down) continue;
    resupply(scene, unit);
    damageSmoke(sim, scene, unit);
    lean(sim, unit);
    if (unit.kind === 'bunker') continue; // schießt nicht selbst, nur die Besatzung
    if (unit.kind === 'bomber') { bombRun(unit, units, shots); flyUnit(sim, unit); }
    else if (stats.air) {
      const target = findTarget(sim, unit, units);
      unit.aim = !!target;
      if (target) { unit.dir = target.x < unit.x ? -1 : 1; fire(sim, scene, unit, target, shots); }
      if (!target || !stats.hold) flyUnit(sim, unit);
    } else think(sim, scene, units, unit, shots);
    // lahmer Rotor: sinkt langsam und zerschellt
    if (stats.air && unit.broken === 'drive' && unit.age % 4 === 0) { unit.y += 1; if (isSolid(sim, Math.round(unit.x), Math.round(unit.y))) unit.hp = 0; }
  }
  // Aufmerksamkeit springt auf alle in der Nähe über (ohne sich selbst zu verlängern)
  if (scene.time % 5 === 0) {
    const awake = units.filter((u) => (u.alert ?? 0) > 1 && !u.down).map((u) => ({ x: u.x, a: u.alert! }));
    for (const o of units) if (!o.down) for (const s of awake) if (s.a - 1 > (o.alert ?? 0) && Math.abs(s.x - o.x) < 140) o.alert = s.a - 1;
  }
  // Offiziere führen die Soldaten um sich herum
  if (scene.time % 10 === 0) for (const o of units) if (o.kind === 'officer' && !o.down && !o.chute) {
    for (const u of units) if (u.team === o.team && isSoldier(u.kind) && Math.abs(u.x - o.x) < OFFICER_RANGE && Math.abs(u.y - o.y) < OFFICER_RANGE) u.led = scene.time + 15;
  }
  // angeforderte Granaten fallen nacheinander vom Himmel
  if (scene.salvo?.length) scene.salvo = scene.salvo.filter((s) => {
    if (s.at > scene.time) return true;
    const { damage, blast } = UNIT_STATS.artillery;
    shots.push({ x: s.x, y: 2, ox: s.x, oy: 2, vx: 0, vy: 5, g: 0.1, ammo: 'arty', team: s.team, damage, radius: blast, life: 400 });
    return false;
  });
  for (const b of units) if (b.garrison !== undefined && !units.some((u) => (u.squad ?? u.id) === b.garrison && orderOf(scene, u) === 'bunker')) b.garrison = undefined;
  // zerschossene Sandsäcke verschwinden
  for (const bag of scene.bags) bag.cells = bag.cells.filter((c) => isSolid(sim, c.x, c.y));
  scene.bags = scene.bags.filter((bag) => (bag.planned ? units.some((u) => u.post === bag.id) : bag.cells.length > 6));
  for (const u of units) if (u.shot === 0 && MUZZLE[u.kind]) {
    const [forward, height] = MUZZLE[u.kind]!, heavy = u.kind === 'tank' || u.kind === 'artillery';
    if (heavy || scene.time % 3 === 0) smoke(sim, u.x + u.dir * (forward + 2), u.y - height, heavy ? 2 : 0.5, heavy ? 8 : 1, 0.3, -0.2, heavy ? 60 : 18);
  }
  scene.noise.splice(0, heard); // jedes Geräusch ist für alle genau einen Schritt hörbar
  captureFlags(scene, units);

  const buckets = new Map<number, number[]>(), cols = Math.ceil(sim.w / 16);
  for (let i = 0; i < units.length; i++) {
    const u = units[i], key = (Math.floor(u.y / 16) * cols) + Math.floor(u.x / 16);
    const bucket = buckets.get(key); if (bucket) bucket.push(i); else buckets.set(key, [i]);
  }

  for (let i = shots.length - 1; i >= 0; i--) {
    const shot = shots[i];
    if (shot.g) shot.vy += shot.g;
    // Rauchfahne aus echtem Rauch
    if (shot.seek !== undefined) { // Lenkrakete dreht auf ihr Ziel ein
      const t = units.find((u) => u.id === shot.seek);
      if (t) {
        const dx = t.x - shot.x, dy = midY(t) - shot.y, d = Math.hypot(dx, dy) || 1, v = Math.hypot(shot.vx, shot.vy);
        const vx = shot.vx * 0.6 + dx / d * v * 0.4, vy = shot.vy * 0.6 + dy / d * v * 0.4, n = v / (Math.hypot(vx, vy) || 1);
        shot.vx = vx * n; shot.vy = vy * n;
      }
    }
    if (shot.ammo === 'flame' && shot.life % 3 === 0) put(sim, ID.FIRE, shot.x, shot.y, 14, 850); // echtes Feuer
    if (shot.ammo === 'rocket' || shot.ammo === 'missile') put(sim, ID.SMKE, shot.x - shot.vx, shot.y - shot.vy, 30, 70);
    else if (shot.ammo === 'arty' && scene.time % 2 === 0) put(sim, ID.SMKE, shot.x, shot.y, 24, 70);
    const distance = Math.max(1, Math.ceil(Math.max(Math.abs(shot.vx), Math.abs(shot.vy))));
    let hit = false;
    const boom = () => {
      const power = shot.ammo === 'bomb' ? 28 : shot.ammo === 'arty' ? 26 : shot.ammo === 'shell' ? 17 : shot.ammo === 'grenade' ? 13 : shot.ammo === 'mortar' ? 18 : shot.ammo === 'missile' ? 10 : 16;
      damageAt(units, shot, shot.x, shot.y);
      explode(sim, shot.x, shot.y, shot.radius, power);
      scene.noise.push({ x: shot.x, y: shot.y, team: shot.team, loud: 90 });
    };
    for (let step = 0; step < distance; step++) {
      shot.x += shot.vx / distance; shot.y += shot.vy / distance;
      const gx = Math.round(shot.x), gy = Math.round(shot.y);
      // breite Einheiten: auch Nachbarfelder absuchen
      for (let cy = Math.max(0, Math.floor((gy - 12) / 16)); cy <= Math.min(Math.floor((sim.h - 1) / 16), Math.floor((gy + 12) / 16)) && !hit; cy++) {
        for (let cx = Math.max(0, Math.floor((gx - 20) / 16)); cx <= Math.min(cols - 1, Math.floor((gx + 20) / 16)) && !hit; cx++) {
          for (const j of buckets.get(cy * cols + cx) ?? []) {
            const target = units[j], ts = UNIT_STATS[target.kind];
            if (target.team === shot.team || target.down || target.inside !== undefined || (!shot.radius && target.kind === 'medic')) continue;
            // Trefferfläche ist der Körper (Bodeneinheiten: von den Füßen bis zum Kopf)
            const h = heightOf(target), adx = Math.abs(target.x - shot.x), ady = Math.abs((ts.air ? midY(target) : target.y - h / 2) - shot.y);
            // Soldaten nur bei echtem Körpertreffer, Fahrzeuge in ganzer Breite
            const person = isSoldier(target.kind) && !shot.radius;
            if (adx <= (person ? (shot.ammo === 'flame' ? 4 : 2) : ts.width * 0.55) && ady <= (ts.air ? h * 0.6 : h / 2 + 0.5)) {
              if (shot.radius) boom();
              // der Schild fängt Kugeln von vorn ab, Scharfschützen schlagen durch
              else if (target.kind === 'shield' && shot.ammo === 'bullet' && shot.damage < 2 && shot.vx * target.dir < 0) scene.sparks.push({ x: shot.x, y: shot.y, t: 0 });
              else if (canHarm(shot.ammo, target.kind)) harm(target, shot.damage);
              // Treffer von vorn in die Sichtspalte dringt durch
              else if (target.kind === 'bunker' && shot.vx * target.dir < 0 && Math.abs(shot.y - (target.y - SLIT)) <= 1.5) harm(target, shot.damage);
              else if (shot.ammo !== 'flame') scene.sparks.push({ x: shot.x, y: shot.y, t: 0 });
              hit = true; break;
            }
            // knapp vorbei: in Deckung zwingen
            if (!shot.radius && adx < 9 && ady < ts.height + 4) { target.suppression = Math.min(120, (target.suppression ?? 0) + 3); target.alert = 120; }
          }
        }
      }
      // Bogengeschosse dürfen oben aus dem Bild fliegen
      if (!hit && !(shot.g && gy < 0) && isSolid(sim, gx, gy)) {
        if (shot.radius) boom(); else if (shot.ammo !== 'flame') chip(sim, gx, gy, shot.vx, shot.vy, shot.damage * 2);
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
      explode(sim, u.x, u.y - stats.height / 2, stats.air ? 7 : 9, 12);
    }
    units.splice(i, 1);
  }
}

/** Haltung und Bildnummer eines Soldaten (ein Kampfschritt = 1/20 s) */
export function soldierPose(u: CombatUnit): [Pose, number] {
  const firing = u.shot !== undefined && u.shot < 2;
  if (u.down) return ['down', Math.floor((u.age ?? 0) / 14)];
  if (u.stance === 'prone') return firing ? ['pronefire', u.shot!] : ['prone', u.walk ? Math.floor(u.walk / 4) : 0];
  if (firing) return ['fire', u.shot!];
  if (u.stance === 'crouch') return ['crouch', 0];
  if (u.walk) return ['walk', Math.floor(u.walk / 2)];
  if (u.aim) return ['aim', 0];
  return ['idle', Math.floor((u.age ?? 0) / 12)];
}

const teamColor = (team: CombatTeam) => team === 1 ? '#53cfff' : '#ff4a4a';

function drawShot(ctx: CanvasRenderingContext2D, shot: CombatShot, time: number) {
  const len = Math.hypot(shot.vx, shot.vy) || 1, ux = shot.vx / len, uy = shot.vy / len;
  /** Punkt d Pixel hinter der Spitze, side quer dazu */
  const dot = (d: number, color: string, size = 0.5, side = 0) => {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round((shot.x - ux * d - uy * side - size / 2) * 2) / 2, Math.round((shot.y - uy * d + ux * side - size / 2) * 2) / 2, size, size);
  };
  const flicker = (time & 1) === 0;
  if (shot.ammo === 'shell') {
    for (let d = 4; d >= 0; d -= 0.5) dot(d, d < 1.5 ? '#fff6c8' : '#ffb13b', d < 2 ? 1.5 : 0.5);
  } else if (shot.ammo === 'flame') {
    const age = Math.max(0, 1 - shot.life / 13);
    for (let d = 0; d <= 6; d += 1) dot(d, d < 2 ? '#ff5a14' : d < 4 ? '#ff9a1f' : '#ffe066', 1 + age * 2.5 * (1 - d / 8), Math.sin(d * 2 + time) * age * 2);
  } else if (shot.ammo === 'mortar') {
    dot(1, '#4a515b', 1); dot(0, '#23262b', 1.5);
  } else if (shot.ammo === 'rocket' || shot.ammo === 'missile') {
    for (let d = 3.5; d <= (flicker ? 5 : 6); d += 0.5) dot(d, '#ffd54a', 1);
    for (let d = 3; d >= 0; d -= 0.5) dot(d, '#9aa3ae', 1);
    dot(-0.5, '#d8452f', 1); dot(3, '#4a515b', 0.5, 1); dot(3, '#4a515b', 0.5, -1);
  } else if (shot.ammo === 'arty') {
    for (let d = 2; d >= 0; d -= 0.5) dot(d, '#23262b', 2);
    dot(-0.5, '#9aa3ae');
  } else if (shot.ammo === 'grenade') {
    dot(0, '#2f3b28', 2); dot(-0.5, flicker ? '#ffd54a' : '#9aa3ae', 0.5);
  } else if (shot.ammo === 'bomb') {
    dot(4.5, '#9aa3ae', 0.5, 1.2); dot(4.5, '#9aa3ae', 0.5, -1.2); dot(4, '#4a515b', 1);
    for (let d = 3; d >= 0; d -= 0.5) dot(d, '#23262b', d > 2.5 || d < 0.5 ? 1 : 2);
    dot(-1, '#d8452f', 1); dot(1.5, '#767f8c', 0.5, -0.5);
  } else {
    // Leuchtspur: hellgelbe Linie mit fast weißer Spitze
    const tail = Math.min(18, Math.hypot(shot.x - (shot.ox ?? shot.x - ux * 18), shot.y - (shot.oy ?? shot.y - uy * 18)));
    const base = ctx.globalAlpha;
    for (let d = tail; d >= 0; d -= 0.5) {
      ctx.globalAlpha = base * (d < 7 ? 1 : 0.5);
      dot(d, d < 2 ? '#fffde0' : '#ffee55', d < 7 ? 1 : 0.5);
    }
    ctx.globalAlpha = base;
  }
}

/** Mündung im Bild: vorwärts und über den Füßen */
const MUZZLE: Partial<Record<CombatKind, [number, number]>> = {
  infantry: [6.5, 7.5], sniper: [10.5, 7], 'machine-gunner': [8, 7], engineer: [5.5, 5], rocketeer: [6.5, 8.5], grenadier: [5.5, 8], mortar: [6, 13], aa: [8, 12], para: [5, 7], shield: [6, 7], officer: [5, 7], jeep: [9, 12],
  tank: [18, 10.5], artillery: [14, 16], bunker: [14, 6], helicopter: [14, 3.5], drone: [6, 2.5], jet: [5, 1],
};

/** Mündungsfeuer: heller Kern, Flammenzunge nach vorn, Seitenzacken und Lichtschein; bei Kanonen viel größer */
function drawFlash(ctx: CanvasRenderingContext2D, unit: CombatUnit) {
  const muzzle = MUZZLE[unit.kind];
  if (!muzzle || unit.shot === undefined || unit.shot > 1) return;
  let [forward, height] = muzzle;
  if (unit.inside !== undefined) { forward = 14; height = 6; }
  else if (unit.stance === 'prone') height = 2.5; else if (unit.stance === 'crouch') height -= 2;
  if (unit.kind === 'tank' && unit.up) height = 14;
  const x = unit.x + unit.dir * forward, y = unit.y - height;
  const size = (unit.kind === 'artillery' ? 3 : unit.kind === 'tank' ? 2.6 : unit.kind === 'machine-gunner' || unit.kind === 'bunker' ? 1.4 : 1) * (unit.shot === 0 ? 1 : 0.55);
  const half = (v: number) => Math.round(v * 2) / 2;
  const bar = (from: number, length: number, up: number, thick: number, color: string) =>
    box(ctx, half(unit.dir > 0 ? x + from : x - from - length), half(y + up - thick / 2), Math.max(0.5, half(length)), Math.max(0.5, half(thick)), color);
  const base = ctx.globalAlpha;
  ctx.globalAlpha = base * 0.18; // Lichtschein, abgerundet aus zwei Lagen
  bar(-size, 7 * size, 0, 3.5 * size, '#ffd54a');
  bar(0, 4.5 * size, 0, 5.5 * size, '#ffd54a');
  ctx.globalAlpha = base;
  bar(0, 6 * size, 0, 1.5 * size, '#ff9a1f');
  bar(0, 4 * size, 0, 2.5 * size, '#ffd54a');
  bar(0.5 * size, 1.5 * size, -1.8 * size, 1, '#ffee55');
  bar(0.5 * size, 1.5 * size, 1.8 * size, 1, '#ffee55');
  bar(0, 2 * size, 0, 1.5 * size, '#ffffff');
}

const box = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string) => { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); };

function drawMarks(ctx: CanvasRenderingContext2D, scene: Scene) {
  // Sandsäcke: über jedes noch stehende Pixel ein Stück Sack mit Naht
  for (const bag of scene.bags) for (const c of bag.cells) {
    const row = bag.y - c.y, seam = (c.x + (row >> 1) * 2) % 4 === 0;
    box(ctx, c.x, c.y, 1, 1, seam ? '#6f5a37' : '#b89a66');
    if (!seam && row % 2 === 0) box(ctx, c.x, c.y, 1, 0.5, '#d8bd86');
    else box(ctx, c.x, c.y + 0.5, 1, 0.5, '#94794c');
  }
  for (const f of scene.flags) {
    const color = f.owner ? teamColor(f.owner) : '#d8d8d0';
    // das Tuch steigt mit dem Fortschritt der Eroberung am Mast
    const lift = f.owner ? 1 : Math.abs(f.capture) / 100, top = f.y - 22 + (1 - lift) * 10;
    box(ctx, f.x - 0.5, f.y - 23, 1, 23, '#767f8c'); box(ctx, f.x - 0.5, f.y - 24, 1, 1, '#ffd54a');
    const cloth = f.owner ? color : f.capture ? teamColor(f.capture > 0 ? 1 : 2) : color;
    for (let i = 0; i < 10; i += 0.5) box(ctx, f.x + 0.5 + i, Math.round((top + Math.sin((i - scene.time / 3) / 1.6) * Math.min(1, i / 4)) * 2) / 2, 0.5, 6, cloth);
    box(ctx, f.x - 3, f.y - 1, 6, 1, '#5c5e58');
  }
  for (const c of scene.crates) {
    box(ctx, c.x - 5, c.y - 7, 10, 7, '#11130f'); box(ctx, c.x - 4.5, c.y - 6.5, 9, 6, '#7a5230');
    box(ctx, c.x - 4.5, c.y - 4, 9, 1, '#b59a64'); box(ctx, c.x - 1.5, c.y - 5.5, 3, 4, teamColor(c.team));
    box(ctx, c.x - 3.5, c.y - 8.5, 1, 1.5, '#ffd54a'); box(ctx, c.x - 1.5, c.y - 8.5, 1, 1.5, '#ffd54a');
  }
  for (const team of [1, 2] as const) {
    const x = scene.waypoint[team];
    if (x === undefined || scene.orders[team] !== 'move') continue;
    for (let y = 2; y < 40; y += 5) box(ctx, x - 0.5, y, 1, 2, teamColor(team));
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
    const phase = kind === 'tank' || kind === 'jeep' ? unit.walk ?? 0 : kind === 'artillery' ? Math.floor((unit.walk ?? 0) / 3) : kind === 'bunker' ? Math.floor(age / 3) : age;
    const bob = stats.hold ? Math.round(Math.sin(age / 4)) / 2 : 0; // Schwebende wippen leicht
    drawVehicle(ctx, kind, unit.team, {
      ...IDLE, phase, fire: kind === 'bomber' ? -1 : shooting, up: !!unit.up, bay: kind === 'bomber' && !!unit.aim,
      noTrack: unit.broken === 'drive' && kind === 'tank', droop: unit.broken === 'weapon',
    }, unit.x, unit.y + bob, unit.dir);
  }
  if (unit.kind === 'bunker') return;
  const top = Math.round(unit.y - (stats.mark ?? stats.height));
  box(ctx, Math.round(unit.x) - 1, top - 2, 3, 1, teamColor(unit.team));
}

function glow(ctx: CanvasRenderingContext2D, unit: CombatUnit, time: number) {
  const { width, height } = UNIT_STATS[unit.kind], base = ctx.globalAlpha, pulse = (time % 20) / 20;
  for (let ring = 3; ring >= 1; ring--) {
    ctx.globalAlpha = base * (0.12 + 0.06 * (1 - pulse));
    box(ctx, Math.round(unit.x - width / 2 - ring), Math.round(unit.y - height - ring), width + ring * 2, height + ring * 2, '#ffe866');
  }
  ctx.globalAlpha = base;
  box(ctx, Math.round(unit.x - width / 2), Math.round(unit.y), width, 1, '#fff27a');
}

/** Zeichnet in Weltkoordinaten (die Zeichenfläche ist doppelt so fein). true = es ist etwas zu sehen */
export function drawCombat(ctx: CanvasRenderingContext2D, units: CombatUnit[], shots: CombatShot[], showBanners = false): boolean {
  const scene = sceneOf(units);
  ctx.save();
  drawMarks(ctx, scene);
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
  }
  ctx.globalAlpha = 1;
  for (const unit of units) {
    // angetippter Trupp leuchtet (im Bunker: der Bunker)
    if (scene.selected !== undefined && (unit.squad === scene.selected || unit.garrison === scene.selected) && unit.inside === undefined) glow(ctx, unit, scene.time);
    if (unit.inside === undefined && unit.carried === undefined) tilted(ctx, unit, () => drawUnit(ctx, unit));
  }
  for (const unit of units) if (unit.carried !== undefined) drawUnit(ctx, { ...unit, y: unit.y - 9 }); // auf den Schultern
  // Gewehrkugeln sind unsichtbar (nur Mündungsfeuer), Geschosse mit Sprengkraft sieht man fliegen
  for (const shot of shots) if (shot.ammo && shot.ammo !== 'bullet') drawShot(ctx, shot, scene.time);
  for (const unit of units) tilted(ctx, unit, () => drawFlash(ctx, unit));
  for (const k of scene.sparks) for (const [dx, dy] of [[0, 0], [-1, -1], [1, -1.5], [1.5, 0.5]]) box(ctx, Math.round((k.x + dx * k.t) * 2) / 2, Math.round((k.y + dy * k.t) * 2) / 2, 0.5, 0.5, k.t < 2 ? '#fff6a0' : '#ff9a1f');
  if (showBanners) { drawTargets(ctx, units, ctx.canvas?.width ? ctx.canvas.width / 2 : 0); drawBanners(ctx, units, scene.selected); }
  ctx.restore();
  return units.length > 0 || shots.length > 0 || scene.fallen.length > 0 || scene.wrecks.length > 0 || scene.flags.length > 0 || scene.crates.length > 0 || scene.bags.length > 0
    || scene.waypoint[1] !== undefined || scene.waypoint[2] !== undefined;
}
