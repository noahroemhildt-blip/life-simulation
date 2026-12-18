/** Kampagne: Kapitel, Aufgaben, Freischaltungen und Forschung. Reine Daten – ohne Browser- oder Simulationsabhängigkeit (testbar in Node). */

export type GameEvent = 'paste' | 'undo' | 'view_heat' | 'view_pressure' | 'view_wind' | 'saved' | 'generate' | 'zoom';

export type Cond =
  | { t: 'have'; key: string; n: number }          // so viele Pixel dieses Stoffs in der Welt
  | { t: 'event'; name: GameEvent; label: string } // einmal etwas getan (Ansicht gewechselt, eingefügt …)
  | { t: 'villagers'; n: number }                  // so viele lebende Dorfbewohner
  | { t: 'temp'; n: number }                       // heißestes Pixel mindestens n °C
  | { t: 'all'; of: Cond[] };

export interface Mission {
  id: string; chapter: number; title: string;
  /** Was zu tun ist (kurz) und ein Tipp, wie */
  goal: string; hint: string;
  cond: Cond;
  /** Stoffe, die der Spieler selbst platzieren muss – müssen vor der Aufgabe freigeschaltet sein (Test) */
  need: string[];
  rp: number;           // Forschungspunkte
  unlock: string[];     // freigeschaltete Stoffe
}

export interface Chapter {
  id: number; title: string; intro: string;
  /** So viele Aufgaben des vorherigen Kapitels müssen erledigt sein */
  requires: number;
  /** Beim Öffnen des Kapitels frei: Startausrüstung dieses Kapitels */
  gift: string[];
  /** Sind alle Aufgaben des Kapitels erledigt, werden diese Kategorien ganz frei (ohne die Forschungs-Bündel) */
  completeCats: string[];
}

/** Startausrüstung (Kampagne) */
export const START: string[] = ['SAND', 'STNE', 'WALL', 'ERAS', 'HEAT'];

const have = (key: string, n: number): Cond => ({ t: 'have', key, n });
const ev = (name: GameEvent, label: string): Cond => ({ t: 'event', name, label });
const all = (...of: Cond[]): Cond => ({ t: 'all', of });

export const CHAPTERS: Chapter[] = [
  { id: 1, title: 'First steps', intro: 'Learn the basics: paint, build, heat and cool. This chapter is the tutorial.', requires: 0, gift: [], completeCats: [] },
  { id: 2, title: 'Fire & earth', intro: 'Fire, ash, lava and glass – the first materials that change each other.', requires: 4, gift: ['COAL', 'ASH', 'SMKE', 'OIL', 'LAVA', 'METL', 'GLAS', 'SLTW'], completeCats: [] },
  { id: 3, title: 'Life', intro: 'Grow trees, grass and wheat. Villagers build houses and farm.', requires: 4, gift: ['TREE', 'GRAS', 'WSED', 'VILG', 'WAX', 'HONY'], completeCats: ['life'] },
  { id: 4, title: 'Chemistry', intro: 'Acids, gases and reactions. Pressure and wind become visible.', requires: 4, gift: ['ACID', 'GAS', 'CO2', 'RUST'], completeCats: ['liquid', 'gas', 'powder'] },
  { id: 5, title: 'Electronics', intro: 'Wires, batteries, lamps, fans and logic.', requires: 4, gift: ['WIRE', 'BTRY', 'SPRK', 'GOLD', 'SWCH'], completeCats: ['electronic', 'logic', 'solid', 'tools'] },
  { id: 6, title: 'Explosives', intro: 'Gunpowder, TNT and big bangs. Handle with care.', requires: 3, gift: ['TNT', 'NITR'], completeCats: ['explosive'] },
  { id: 7, title: 'The atom', intro: 'Radioactive matter and chain reactions.', requires: 2, gift: ['URAN'], completeCats: ['nuclear'] },
];

export const MISSIONS: Mission[] = [
  // ── 1 · First steps (Tutorial)
  { id: 'sand', chapter: 1, title: 'First grains', goal: 'Paint a pile of sand', hint: 'Pick Sand in the bar at the bottom and drag over the world. The mouse wheel changes the brush size, the right button erases.',
    cond: have('SAND', 150), need: ['SAND'], rp: 5, unlock: ['WATR', 'COOL'] },
  { id: 'pond', chapter: 1, title: 'A pond', goal: 'Build a stone basin and fill it with water', hint: 'Draw walls with Stone (the line tool makes straight edges), then pour Water into the basin.',
    cond: all(have('STNE', 40), have('WATR', 80)), need: ['STNE', 'WATR'], rp: 8, unlock: ['SNOW', 'ICE'] },
  { id: 'steam', chapter: 1, title: 'Steam', goal: 'Boil the pond into steam', hint: 'Select Heat and hold it under the water. Press 2 to see the temperatures.',
    cond: have('STEM', 15), need: ['HEAT'], rp: 8, unlock: ['FIRE'] },
  { id: 'ice', chapter: 1, title: 'Ice age', goal: 'Freeze water into ice', hint: 'Select Cool and hold it on a pool of water.',
    cond: have('ICE', 30), need: ['WATR', 'COOL'], rp: 8, unlock: ['SALT', 'CLAY'] },
  { id: 'paste', chapter: 1, title: 'Copy and paste', goal: 'Copy a part of your world and paste it', hint: 'Press S, drag a rectangle, Ctrl+C, then Ctrl+V and click in the world. Ctrl+Z undoes.',
    cond: ev('paste', 'Paste an area'), need: [], rp: 10, unlock: ['GRVL', 'DUST'] },

  // ── 2 · Fire & earth
  { id: 'fire', chapter: 2, title: 'Fire!', goal: 'Light a fire', hint: 'Fire needs fuel: put Coal on a stone floor, then touch it with Fire or Heat.',
    cond: have('FIRE', 5), need: ['COAL'], rp: 10, unlock: ['GUNP'] },
  { id: 'ash', chapter: 2, title: 'Bonfire', goal: 'Light a big bonfire', hint: 'Stack Wood in a thick block and set it alight with Fire.',
    cond: have('FIRE', 150), need: ['WOOD'], rp: 12, unlock: ['FUSE'] },
  { id: 'lava', chapter: 2, title: 'Lava lake', goal: 'Make a lake of lava', hint: 'Pour Lava into a stone basin. Do not add water – it turns into steam and shatters hot stone.',
    cond: all(have('LAVA', 60), have('STNE', 40)), need: ['LAVA', 'STNE'], rp: 15, unlock: ['TAR'] },
  { id: 'glass', chapter: 2, title: 'Glass maker', goal: 'Melt sand', hint: 'Pour Sand onto lava or heat a sand pile strongly with Heat until it glows molten.',
    cond: have('MELT', 20), need: ['SAND', 'HEAT'], rp: 15, unlock: ['CMNT', 'GYPS'] },
  { id: 'brine', chapter: 2, title: 'Salt marsh', goal: 'Dissolve salt in water', hint: 'Drop Salt into a pool of Water until it turns into salt water.',
    cond: have('SLTW', 40), need: ['SALT', 'WATR'], rp: 12, unlock: ['ETHA'] },

  // ── 3 · Life
  { id: 'grass', chapter: 3, title: 'Green fields', goal: 'Grow a meadow', hint: 'Grass spreads on moist sand. Wet the ground with Water first, then plant Grass.',
    cond: have('GRAS', 40), need: ['GRAS', 'WATR', 'SAND'], rp: 15, unlock: ['MGNS'] },
  { id: 'forest', chapter: 3, title: 'A small forest', goal: 'Grow trees with a crown of leaves', hint: 'Plant Tree seeds on moist ground. Different seeds grow oaks, pines and birches.',
    cond: have('LEAF', 150), need: ['TREE', 'WATR'], rp: 18, unlock: ['ALUM'] },
  { id: 'villager', chapter: 3, title: 'Neighbours', goal: 'Place two villagers', hint: 'Select Villager and click on the ground. They wander, chop wood and farm on their own.',
    cond: { t: 'villagers', n: 2 }, need: ['VILG'], rp: 15, unlock: ['BRCK'] },
  { id: 'house', chapter: 3, title: 'A roof over their heads', goal: 'Let the villagers build a house', hint: 'Villagers need 42 wood blocks (7 chopped wood). Put a forest next to them and wait.',
    cond: have('HROF', 21), need: ['VILG', 'TREE'], rp: 25, unlock: ['PLST'] },
  { id: 'harvest', chapter: 3, title: 'Harvest time', goal: 'Grow ripe wheat', hint: 'Plant Wheat seeds on wet sand. Wheat turns yellow for about 30 seconds, then it can be harvested.',
    cond: have('WRIP', 3), need: ['WSED', 'WATR'], rp: 20, unlock: ['DRYI'] },
  { id: 'village', chapter: 3, title: 'A real village', goal: 'Reach four villagers and two houses', hint: 'Villagers build another house whenever they have enough wood. Give them forests and space.',
    cond: all({ t: 'villagers', n: 4 }, have('HROF', 42)), need: ['VILG'], rp: 30, unlock: ['TITN'] },

  // ── 4 · Chemistry
  { id: 'acid', chapter: 4, title: 'Acid bath', goal: 'Pour a basin of acid', hint: 'Pour Acid into a stone basin. It eats metal, so keep it away from Metal.',
    cond: have('ACID', 60), need: ['ACID', 'STNE'], rp: 20, unlock: ['CAUS', 'SULF'] },
  { id: 'co2', chapter: 4, title: 'Smoke stack', goal: 'Make lots of smoke', hint: 'Burn Wood or Coal in a closed room and watch the smoke rise.',
    cond: have('SMKE', 50), need: ['WOOD'], rp: 20, unlock: ['PROP', 'BUTN'] },
  { id: 'pressure', chapter: 4, title: 'Pressure view', goal: 'Look at the pressure view and the wind view', hint: 'Press 3 for pressure and 4 for wind, then heat a closed room.',
    cond: all(ev('view_pressure', 'Open the pressure view (3)'), ev('view_wind', 'Open the wind view (4)')), need: [], rp: 15, unlock: ['OXYG', 'HYDR'] },
  { id: 'hot', chapter: 4, title: 'Furnace', goal: 'Heat something above 1000 °C', hint: 'Burn Coal or Oil in a stone furnace, or use the Heat tool on Metal.',
    cond: { t: 'temp', n: 1000 }, need: ['HEAT'], rp: 20, unlock: ['NITG', 'AMMO'] },

  // ── 5 · Electronics
  { id: 'wire', chapter: 5, title: 'First circuit', goal: 'Lay a wire, a battery and a spark', hint: 'Wire connects things, Battery powers it, Spark carries the signal.',
    cond: all(have('WIRE', 15), have('BTRY', 1), have('SPRK', 1)), need: ['WIRE', 'BTRY'], rp: 20, unlock: ['LAMP'] },
  { id: 'lamp', chapter: 5, title: 'Let there be light', goal: 'Power a lamp', hint: 'Connect the Lamp to the circuit with Wire.',
    cond: all(have('LAMP', 1), have('SPRK', 1)), need: ['LAMP', 'WIRE', 'BTRY'], rp: 20, unlock: ['FAN'] },
  { id: 'fan', chapter: 5, title: 'Wind machine', goal: 'Build a fan and see the wind', hint: 'Place a Fan, power it, and open the wind view (4).',
    cond: all(have('FAN', 1), ev('view_wind', 'Open the wind view (4)')), need: ['FAN', 'WIRE', 'BTRY'], rp: 20, unlock: ['TIMR', 'IF'] },
  { id: 'logic', chapter: 5, title: 'Logic', goal: 'Use a timer and a logic block', hint: 'Place a Timer and an IF block (Logic tab) and wire them up.',
    cond: all(have('TIMR', 1), have('IF', 1)), need: ['TIMR', 'IF'], rp: 25, unlock: ['PELT'] },

  // ── 6 · Explosives
  { id: 'boom', chapter: 6, title: 'Controlled blast', goal: 'Blow something up inside a stone bunker', hint: 'Fill a closed stone room with Gunpowder, add a fuse and light it from outside. Stay back!',
    cond: all(have('GUNP', 1), { t: 'temp', n: 1500 }), need: ['GUNP', 'STNE', 'FUSE'], rp: 30, unlock: ['C4'] },
  { id: 'tnt', chapter: 6, title: 'Demolition', goal: 'Place TNT', hint: 'TNT is in the explosive tab. Use the pressure view to watch the shock wave.',
    cond: have('TNT', 5), need: ['TNT'], rp: 30, unlock: ['THRM'] },

  // ── 7 · The atom
  { id: 'uranium', chapter: 7, title: 'Radioactive', goal: 'Place uranium', hint: 'Find Uranium in the nuclear tab. Keep it in a lead or stone box.',
    cond: have('URAN', 10), need: ['URAN'], rp: 35, unlock: ['NEUT'] },
  { id: 'chain', chapter: 7, title: 'Chain reaction', goal: 'Release neutrons', hint: 'Fire neutrons at Uranium, or let a big pile start on its own.',
    cond: have('NEUT', 5), need: ['URAN', 'NEUT'], rp: 40, unlock: ['PLUT'] },
];

/** Forschung: Bündel von Stoffen gegen Forschungspunkte (alles, was keine Aufgabe und kein Kapitel verschenkt) */
export interface Bundle { id: string; name: string; desc: string; cost: number; keys: string[]; cats: string[]; requires: number }
export const BUNDLES: Bundle[] = [
  { id: 'metals', name: 'Metals & alloys', desc: 'Sodium, zinc, tin, bronze, steel …', cost: 25, keys: ['SODM', 'ZINC', 'TIN', 'STEL', 'BRNZ', 'NICR', 'LITH', 'CADM', 'LEAD'], cats: [], requires: 2 },
  { id: 'stone', name: 'Fine stone', desc: 'Granite, marble, basalt, obsidian, asphalt', cost: 20, keys: ['GRNT', 'MARB', 'BASL', 'OBSD', 'ASPH', 'PLST'], cats: [], requires: 2 },
  { id: 'noble', name: 'Noble gases', desc: 'Neon, argon, chlorine, molten gas', cost: 20, keys: ['NEON', 'ARGN', 'CHLR', 'MOLG'], cats: [], requires: 4 },
  { id: 'cryo', name: 'Cryogenics', desc: 'Liquid nitrogen and liquid oxygen', cost: 25, keys: ['LN2', 'LOXY'], cats: [], requires: 4 },
  { id: 'periodic', name: 'The periodic table', desc: 'All 86 further elements', cost: 80, keys: [], cats: ['element'], requires: 5 },
];

export const RANKS: [number, string][] = [[0, 'Novice'], [40, 'Apprentice'], [120, 'Tinkerer'], [250, 'Alchemist'], [420, 'Engineer'], [600, 'Scientist'], [760, 'Grand master']];
export const rankOf = (xp: number) => { let r = RANKS[0][1]; for (const [n, name] of RANKS) if (xp >= n) r = name; return r; };
export const nextRank = (xp: number) => RANKS.find(([n]) => n > xp) ?? null;
