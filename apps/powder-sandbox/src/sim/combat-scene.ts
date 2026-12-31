/** Alles, was zum Gefecht gehört, aber keine Einheit ist: Gefallene, Wracks, Flaggen, Nachschub, Wegpunkte, Lärm. */
import type { Soldier } from './soldier-art';
import type { Vehicle } from './vehicle-art';
import type { CombatTeam, CombatUnit, Orders } from './combat-types';
import { DEFAULT_ORDERS } from './combat-types';

/** Gefallene Soldaten: nur Darstellung (Sturz, liegen, verblassen) */
export interface Fallen { kind: Soldier; team: CombatTeam; x: number; y: number; dir: -1 | 1; age: number }
/** Wracks: Fluggeräte stürzen erst ab, dann brennen sie aus */
export interface Wreck { kind: Vehicle; team: CombatTeam; x: number; y: number; dir: -1 | 1; age: number; vx: number; vy: number; falling: boolean }
/** capture: -100 (Team 2) … 100 (Team 1) */
export interface Flag { x: number; y: number; capture: number; owner: 0 | CombatTeam }
export interface Crate { x: number; y: number; team: CombatTeam }
/** Sandsack für genau einen Soldaten; dir = Blickrichtung ohne Bedrohung, anchor = Mitte der Trupp-Stellung */
export interface Bag { id: number; x: number; y: number; dir: -1 | 1; team: CombatTeam; cells: { x: number; y: number }[]; squad: number; anchor: number; planned?: boolean; work?: number }
export interface Noise { x: number; y: number; team: CombatTeam; loud: number }
export interface Scene {
  fallen: Fallen[]; wrecks: Wreck[]; flags: Flag[]; crates: Crate[]; noise: Noise[];
  /** Querschläger an Panzerung */
  sparks: { x: number; y: number; t: number }[];
  waypoint: Partial<Record<CombatTeam, number>>;
  /** Sandsackstellungen der Pioniere (Pixel, die noch stehen) und der angetippte Trupp */
  bags: Bag[]; selected?: number; waypointY: Partial<Record<CombatTeam, number>>; orders: Orders; time: number; ids: number;
  /** laufende Schlacht und angeforderte Artilleriegranaten (je Team mit Nachladezeit) */
  battle?: { start: Record<CombatTeam, number>; orders: Record<number, string>; next?: number; winner?: CombatTeam | 0 };
  salvo?: { x: number; team: CombatTeam; at: number }[]; reload?: Partial<Record<CombatTeam, number>>;
}

const scenes = new WeakMap<CombatUnit[], Scene>();
export const sceneOf = (units: CombatUnit[]) => {
  let s = scenes.get(units);
  if (!s) scenes.set(units, (s = { fallen: [], wrecks: [], flags: [], crates: [], noise: [], sparks: [], bags: [], waypointY: {}, waypoint: {}, orders: { ...DEFAULT_ORDERS }, time: 0, ids: 1 }));
  return s;
};
export const dropScene = (units: CombatUnit[]) => { scenes.delete(units); };
