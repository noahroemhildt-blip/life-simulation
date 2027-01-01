import type { Soldier } from './soldier-art';
import type { Vehicle } from './vehicle-art';

export type CombatKind = Soldier | Vehicle;
export type CombatTeam = 1 | 2;
/** Befehl an ein Team */
export type OrderMode = 'attack' | 'hold' | 'retreat' | 'move' | 'bunker';
export type Orders = Record<CombatTeam, OrderMode>;
export const DEFAULT_ORDERS: Orders = { 1: 'attack', 2: 'attack' };
/** was sich per Klick absetzen lässt */
export type DeployKind = CombatKind | SquadId | 'bunker-l' | 'bunker-r' | 'strike' | 'waypoint' | 'flag' | 'supply';

/** Truppen: Soldaten gibt es nur noch als Trupp, Fahrzeuge einzeln */
export const SQUADS = {
  'sq-rifle': { name: 'Rifle squad', members: ['infantry', 'infantry', 'infantry', 'infantry'] },
  'sq-mg': { name: 'MG team', members: ['machine-gunner', 'infantry'] },
  'sq-rpg': { name: 'RPG team', members: ['rocketeer', 'infantry', 'rocketeer'] },
  'sq-sniper': { name: 'Sniper pair', members: ['sniper', 'sniper'] },
  'sq-grenade': { name: 'Grenade team', members: ['grenadier', 'infantry', 'grenadier'] },
  'sq-medic': { name: 'Medic team', members: ['medic', 'infantry'] },
  'sq-engineer': { name: 'Engineer team', members: ['engineer', 'engineer'] },
  'sq-flame': { name: 'Flame team', members: ['flamer', 'flamer', 'infantry'] },
  'sq-mortar': { name: 'Mortar team', members: ['mortar', 'mortar'] },
  'sq-aa': { name: 'AA team', members: ['aa', 'infantry'] },
  'sq-para': { name: 'Paratroopers', members: ['para', 'para', 'para', 'para'] },
  'sq-shield': { name: 'Shield team', members: ['shield', 'shield', 'infantry'] },
  'sq-command': { name: 'Command team', members: ['officer', 'infantry', 'infantry'] },
} satisfies Record<string, { name: string; members: CombatKind[] }>;
export type SquadId = keyof typeof SQUADS;
export const VEHICLE_NAMES: Partial<Record<CombatKind, string>> = { tank: 'Tank', artillery: 'Artillery', bunker: 'Bunker', drone: 'Drone', helicopter: 'Helicopter', jet: 'Fighter jet', bomber: 'Bomber', jeep: 'Jeep' };
/** ein Trupp für die Oberfläche */
export interface SquadInfo { id: number; team: CombatTeam; name: string; count: number; hp: number; max: number; order: OrderMode }
export type Stance = 'stand' | 'crouch' | 'prone';

export interface CombatUnit {
  kind: CombatKind;
  team: CombatTeam;
  x: number;
  y: number;
  dir: -1 | 1;
  hp: number;
  cooldown: number;
  /** Animation: Alter, gelaufene Schritte, Schritte seit dem letzten Schuss, Gegner im Visier */
  age?: number; walk?: number; shot?: number; aim?: boolean; up?: boolean;
  chute?: boolean; fired?: number;
  /** Zustand und KI */
  id?: number; stance?: Stance; hurt?: number; suppression?: number; fallSpeed?: number; fell?: number;
  ammo?: number; mag?: number; dry?: number; broken?: 'drive' | 'weapon';
  seen?: { x: number; y: number; t: number };
  cover?: number; fleeing?: number; built?: boolean; step?: number;
  /** Trupp: Nummer, Art, Platz im Trupp, eigener Befehl und Zielpunkt */
  squad?: number; group?: SquadId; slot?: number; order?: OrderMode; wp?: number;
  /** im Bunker (Nummer des Bunkers) bzw. besetzender Trupp (am Bunker); Platz hinter Sandsäcken */
  inside?: number; garrison?: number; post?: number;
  /** nach dem Verschmelzen: erst zum neuen Trupp aufschließen; Höhe des Zielklicks für die Karte */
  join?: boolean; wpY?: number;
  /** Aufmerksamkeit (Restschritte): unbegrenzte Sicht und Reichweite */
  alert?: number;
  /** bis zu diesem Schritt führt ein Offizier in der Nähe */
  led?: number;
  /** eigene Zieldauer (Schritte), anvisiertes Ziel, bisherige Wiederbelebungen */
  aimTime?: number; lock?: number; revived?: number;
  /** Fahrzeuge am Hang: Neigung (Bogenmaß) und wie tief die Mitte dabei sitzt */
  tilt?: number; sink?: number;
  /** schwer verwundet: liegt, verblutet; wird vom Sanitäter getragen (carried) bzw. trägt jemanden (carry) */
  down?: boolean; bleed?: number; carried?: number; carry?: number; hauled?: number; safe?: boolean;
  /** Wegsuche, laufender Sprung, Stau hinter Kameraden */
  path?: { x: number; y: number }[]; goal?: number; repath?: number; stuck?: number; track?: { x: number; t: number };
  jump?: { x0: number; y0: number; x1: number; y1: number; t: number };
}

export type Ammo = 'bullet' | 'shell' | 'rocket' | 'arty' | 'bomb' | 'grenade' | 'flame' | 'mortar' | 'missile';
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
  /** Abschussort: so weit reicht die Leuchtspur zurück */
  ox?: number; oy?: number;
  /** Lenkrakete: Nummer des verfolgten Ziels */
  seek?: number;
}

export interface Stats {
  width: number; height: number; speed: number; range: number; rate: number; shotSpeed: number; hp: number; damage: number; blast: number;
  /** Sprengkraft gegen Material (Vergleich mit dessen Festigkeit) */
  power?: number;
  /** Mündung relativ zur Einheit und Höhe der Teamfarbe */
  muzzle?: [number, number]; mark?: number; ammo?: Ammo;
  /** Magazin und Vorrat */
  mag?: number; reload?: number; stock?: number;
  air?: boolean; hitsAir?: boolean; onlyAir?: boolean; turns?: boolean; hold?: boolean; minRange?: number; up?: number; down?: number;
}

export const COMBAT_UNIT_LIMIT = 96;
export const BUNKER_PLACES = 4;
/** Wirkungskreis eines Offiziers und Absprunghöhe der Fallschirmjäger */
export const OFFICER_RANGE = 70, DROP_HEIGHT = 90;
/** Artillerieschlag: Granaten und Nachladezeit (30 s) */
export const STRIKE_SHELLS = 6, STRIKE_RELOAD = 600;
export const COMBAT_SHOT_LIMIT = 384;

const soldier = { width: 7, height: 11, hp: 3, damage: 1, blast: 0, hitsAir: true, up: 0.85 };
export const UNIT_STATS: Record<CombatKind, Stats> = {
  infantry: { ...soldier, speed: 0.7, range: 74, rate: 8, shotSpeed: 11, damage: 0.36, mag: 24, reload: 40, stock: 144 },
  sniper: { ...soldier, speed: 0.55, range: 156, rate: 70, shotSpeed: 18, damage: 3, mag: 5, reload: 70, stock: 20 },
  'machine-gunner': { ...soldier, width: 8, height: 12, speed: 0.5, range: 100, rate: 2, shotSpeed: 12, damage: 0.75, mag: 120, reload: 90, stock: 480 },
  rocketeer: { ...soldier, width: 8, speed: 0.5, range: 180, rate: 64, shotSpeed: 7, damage: 3, blast: 7, power: 15, up: 0.95, muzzle: [6, 8], ammo: 'rocket', mag: 1, reload: 70, stock: 5 },
  grenadier: { ...soldier, speed: 0.6, range: 82, rate: 50, shotSpeed: 4.2, damage: 3, blast: 8, power: 13, muzzle: [5, 9], ammo: 'grenade', hitsAir: false, minRange: 18, mag: 4, reload: 80, stock: 12 },
  medic: { ...soldier, speed: 0.75, range: 0, rate: 30, shotSpeed: 0, damage: 0 },
  engineer: { ...soldier, speed: 0.6, range: 40, rate: 8, shotSpeed: 10, damage: 0.24, mag: 24, reload: 40, stock: 96 },
  flamer: { ...soldier, width: 8, speed: 0.55, range: 44, rate: 2, shotSpeed: 4, damage: 0.4, muzzle: [8, 6], ammo: 'flame', hitsAir: false, mag: 60, reload: 60, stock: 240 },
  mortar: { ...soldier, width: 8, speed: 0.45, range: 240, rate: 70, shotSpeed: 3.6, damage: 3, blast: 9, power: 18, muzzle: [5, 9], ammo: 'mortar', hitsAir: false, minRange: 50, mag: 1, reload: 70, stock: 12 },
  aa: { ...soldier, width: 8, speed: 0.55, range: 260, rate: 80, shotSpeed: 6, damage: 8, blast: 6, power: 10, muzzle: [6, 11], ammo: 'missile', onlyAir: true, up: 1.5, mag: 1, reload: 80, stock: 4 },
  jeep: { width: 20, height: 11, speed: 1.1, range: 95, rate: 3, shotSpeed: 12, hp: 8, damage: 0.75, blast: 0, muzzle: [8, 12], mark: 17, turns: true, hitsAir: true, up: 0.85, mag: 100, reload: 60, stock: 600 },
  para: { ...soldier, speed: 0.85, range: 56, rate: 4, shotSpeed: 11, damage: 0.3, mag: 30, reload: 35, stock: 180 },
  shield: { ...soldier, width: 8, speed: 0.5, range: 42, rate: 14, shotSpeed: 11, damage: 0.36, mag: 12, reload: 30, stock: 72 },
  officer: { ...soldier, speed: 0.7, range: 52, rate: 16, shotSpeed: 11, damage: 0.5, mag: 8, reload: 30, stock: 48 },
  tank: { width: 23, height: 13, speed: 0.42, range: 220, rate: 48, shotSpeed: 14, hp: 12, damage: 4, blast: 8, power: 17, muzzle: [12, 10.5], mark: 18, ammo: 'shell', mag: 1, reload: 48, stock: 30 },
  artillery: { width: 18, height: 12, speed: 0.2, range: 420, rate: 90, shotSpeed: 4.8, hp: 6, damage: 4, blast: 12, power: 26, muzzle: [13, 15], mark: 18, ammo: 'arty', minRange: 40, mag: 1, reload: 90, stock: 16 },
  bunker: { width: 24, height: 12, speed: 0, range: 120, rate: 6, shotSpeed: 12, hp: 24, damage: 1, blast: 0, muzzle: [13, 6], mark: 19, hitsAir: true, turns: true, up: 0.85, mag: 60, reload: 70, stock: 600 },
  drone: { width: 12, height: 8, speed: 0.8, range: 90, rate: 18, shotSpeed: 11, hp: 3, damage: 1, blast: 0, muzzle: [5, 2.5], mark: 10, air: true, hitsAir: true, turns: true, hold: true, up: 0.4, down: 1 },
  helicopter: { width: 30, height: 13, speed: 0.65, range: 125, rate: 10, shotSpeed: 12, hp: 16, damage: 1, blast: 0, muzzle: [13, 3.5], mark: 17, air: true, hitsAir: true, turns: true, hold: true, up: 0.4, down: 0.9 },
  jet: { width: 32, height: 9, speed: 2.2, range: 160, rate: 22, shotSpeed: 13, hp: 10, damage: 3, blast: 7, power: 17, muzzle: [4, 1], mark: 12, ammo: 'rocket', air: true, hitsAir: true, up: 0.4, down: 0.9 },
  bomber: { width: 34, height: 11, speed: 1, range: 0, rate: 9, shotSpeed: 0, hp: 18, damage: 4, blast: 13, power: 28, muzzle: [1, 1], mark: 15, ammo: 'bomb', air: true },
};
const SOLDIERS = new Set<CombatKind>(['infantry', 'sniper', 'machine-gunner', 'rocketeer', 'grenadier', 'medic', 'engineer', 'flamer', 'mortar', 'aa', 'para', 'shield', 'officer']);
/** Gepanzert: Handfeuerwaffen und Handgranaten richten nichts aus */
const ARMORED = new Set<CombatKind>(['tank', 'artillery', 'bunker', 'helicopter', 'jet', 'bomber']);
export const canHarm = (ammo: Ammo | undefined, kind: CombatKind) => !ARMORED.has(kind) || ammo === 'rocket' || ammo === 'shell' || ammo === 'arty' || ammo === 'bomb' || ammo === 'mortar' || ammo === 'missile';
/** Sichtschlitz des Bunkers: Höhe über dem Boden */
export const SLIT = 6;
/** so viele Schritte überlebt ein Verwundeter ohne Hilfe (~10 s) */
export const BLEED_TICKS = 200;
/** so oft kann ein Soldat wiederbelebt werden */
export const MAX_REVIVES = 2;
/** zwei Drittel der Leben verloren: der Soldat bricht zusammen */
export function wound(u: CombatUnit) {
  if (u.down || u.hp <= 0 || !isSoldier(u.kind) || u.hp > UNIT_STATS[u.kind].hp / 3 + 0.01) return;
  if ((u.revived ?? 0) >= MAX_REVIVES) { u.hp = 0; return; } // ein drittes Mal hilft nichts mehr
  Object.assign(u, { down: true, bleed: u.hp / BLEED_TICKS, stance: 'prone', walk: 0, aim: false, safe: false, post: undefined, cover: undefined, path: undefined, jump: undefined, carry: undefined, inside: undefined, suppression: 0, alert: 0 });
}
export const isSoldier = (kind: CombatKind): kind is Soldier => SOLDIERS.has(kind);
