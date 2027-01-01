import type { Sim } from './engine';
import { UNIT_STATS, isSoldier, type CombatTeam, type CombatUnit, type DeployKind } from './combat-types';
import { sceneOf } from './combat-scene';
import { clearCombat, commandSquad, listSquads, spawnCombatUnit, type OrderMode } from './warfare';
import type { CombatShot } from './combat-types';

/** Schlacht: fertige Aufstellung, Punktestand und ein Kommandeur für Team 2 */
export interface TeamStats { fit: number; wounded: number; lost: number; flags: number }
export interface BattleStats { teams: Record<CombatTeam, TeamStats>; winner?: CombatTeam | 0 }

/** Aufstellung von hinten nach vorn: Anteil der Kartenbreite (Team 2 gespiegelt) */
const ARMY: [DeployKind, number][] = [
  ['sq-medic', 0.05], ['sq-mortar', 0.07], ['sq-sniper', 0.09], ['sq-command', 0.12], ['tank', 0.14], ['sq-mg', 0.19], ['sq-rpg', 0.23], ['sq-engineer', 0.26], ['sq-rifle', 0.29], ['jeep', 0.31], ['sq-flame', 0.36], ['sq-shield', 0.41], ['sq-para', 0.45], ['sq-rifle', 0.33],
];

/** oberste freie Stelle über festem Boden */
function surface(sim: Sim, x: number) {
  let y = 1;
  while (y < sim.h - 1 && !sim.type[y * sim.w + x]) y++;
  return y;
}

/** räumt das Gefecht ab und stellt beide Armeen mit Bunkern und drei Flaggen auf */
export function startBattle(sim: Sim, units: CombatUnit[], shots: CombatShot[]) {
  clearCombat(units, shots);
  const put = (kind: DeployKind, team: CombatTeam, share: number) => {
    const x = Math.round(sim.w * (team === 1 ? share : 1 - share));
    spawnCombatUnit(sim, units, kind, team, x, surface(sim, x));
  };
  for (const share of [0.38, 0.5, 0.62]) put('flag', 1, share);
  for (const team of [1, 2] as const) {
    put(team === 1 ? 'bunker-r' : 'bunker-l', team, 0.17);
    for (const [kind, share] of ARMY) put(kind, team, share);
  }
  const count = (team: CombatTeam) => units.filter((u) => u.team === team && u.kind !== 'bunker').length;
  sceneOf(units).battle = { start: { 1: count(1), 2: count(2) }, orders: {} };
}

export function battleStats(units: CombatUnit[]): BattleStats | undefined {
  const scene = sceneOf(units), battle = scene.battle;
  if (!battle) return undefined;
  const stats = (team: CombatTeam): TeamStats => {
    const own = units.filter((u) => u.team === team && u.kind !== 'bunker');
    const wounded = own.filter((u) => u.down).length;
    return { fit: own.length - wounded, wounded, lost: Math.max(0, battle.start[team] - own.length), flags: scene.flags.filter((f) => f.owner === team).length };
  };
  // entschieden, wenn eine Seite niemanden mehr hat, der noch kämpfen kann
  if (battle.winner === undefined) {
    const fights = (team: CombatTeam) => units.some((u) => u.team === team && !u.down && u.kind !== 'bunker' && UNIT_STATS[u.kind].range > 0);
    const one = fights(1), two = fights(2);
    if (!one || !two) battle.winner = one ? 1 : two ? 2 : 0;
  }
  return { teams: { 1: stats(1), 2: stats(2) }, winner: battle.winner };
}

/** Kommandeur von Team 2: alle 5 s Trupps auf Flaggen, in den Bunker oder zurück schicken */
export function battleTick(units: CombatUnit[]) {
  const scene = sceneOf(units), battle = scene.battle;
  if (!battle || battle.winner !== undefined || scene.time < (battle.next ?? 0)) return;
  battle.next = scene.time + 100;
  for (const squad of listSquads(units)) {
    if (squad.team !== 2) continue;
    const men = units.filter((u) => (u.squad ?? u.id) === squad.id);
    const health = men.reduce((sum, u) => sum + u.hp / UNIT_STATS[u.kind].hp, 0) / (men.length || 1);
    const x = men.reduce((sum, u) => sum + u.x, 0) / (men.length || 1);
    let order: OrderMode = 'attack', goal: number | undefined;
    const flag = scene.flags.filter((f) => f.owner !== 2).sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0];
    const few = units.filter((u) => u.team === 2 && u.kind !== 'bunker').length <= 8; // letzte Reste greifen an
    if (few) order = 'attack';
    else if (health < 0.4 && men.some((u) => isSoldier(u.kind))) order = 'retreat';
    else if (men.some((u) => u.group === 'sq-mg') && units.some((u) => u.kind === 'bunker' && u.team === 2)) order = 'bunker';
    else if (flag) { if (Math.abs(flag.x - x) > 30) { order = 'move'; goal = flag.x; } else order = 'hold'; }
    const key = `${order}:${goal ?? ''}`;
    if (battle.orders[squad.id] === key) continue;
    battle.orders[squad.id] = key;
    commandSquad(units, squad.id, order, goal, goal === undefined ? undefined : flag!.y);
  }
}
