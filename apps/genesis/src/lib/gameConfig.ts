// ─── Species Tiers ───
export type SpeciesTier = 'plant' | 'herbivore' | 'carnivore' | 'decomposer';

export interface SpeciesDef {
  id: string;
  name: string;
  tier: SpeciesTier;
  /** What it eats — 'light' for plants, tier ids for animals, 'corpse' for decomposers */
  eats: string;
  biomassPerSec: number;
  /** 0 = immobile */
  speed: number;
  /** Ticks without food before death, 0 = never starves (plants) */
  hungerLimit: number;
  /** Ticks between reproduction */
  reproduceEvery: number;
  /** DNA cost to place */
  placeCost: number;
  /** Max evolution stage (1-3) — start at 1 */
  maxStage: number;
  /** Max ticks a creature lives (0 = immortal, e.g. plants) */
  maxAge: number;
  /** color class for the grid */
  color: string;
  /** Emoji/icon for display */
  icon: string;
}

export const SPECIES: SpeciesDef[] = [
  // ─── Plants ───
  { id: 'alge', name: 'Alge', tier: 'plant', eats: 'corpse', biomassPerSec: 0.2, speed: 0, hungerLimit: 0, reproduceEvery: 20, placeCost: 15, maxStage: 3, maxAge: 40, color: 'bg-emerald-500', icon: '🌿' },
  { id: 'moos', name: 'Moos', tier: 'plant', eats: 'corpse', biomassPerSec: 0.4, speed: 0, hungerLimit: 0, reproduceEvery: 25, placeCost: 40, maxStage: 3, maxAge: 40, color: 'bg-emerald-600', icon: '🍀' },
  { id: 'farn', name: 'Farn', tier: 'plant', eats: 'corpse', biomassPerSec: 1.0, speed: 0, hungerLimit: 0, reproduceEvery: 35, placeCost: 120, maxStage: 3, maxAge: 40, color: 'bg-emerald-700', icon: '🌱' },
  { id: 'baum', name: 'Baum', tier: 'plant', eats: 'corpse', biomassPerSec: 3.0, speed: 0, hungerLimit: 0, reproduceEvery: 60, placeCost: 500, maxStage: 3, maxAge: 40, color: 'bg-green-800', icon: '🌳' },

  // ─── Herbivores ───
  { id: 'schnecke', name: 'Schnecke', tier: 'herbivore', eats: 'plant', biomassPerSec: 1.5, speed: 1, hungerLimit: 40, reproduceEvery: 30, placeCost: 140, maxStage: 3, maxAge: 30, color: 'bg-amber-500', icon: '🐌' },
  { id: 'insekt', name: 'Insekt', tier: 'herbivore', eats: 'plant', biomassPerSec: 2.5, speed: 2, hungerLimit: 20, reproduceEvery: 15, placeCost: 250, maxStage: 3, maxAge: 20, color: 'bg-amber-600', icon: '🦗' },
  { id: 'kaninchen', name: 'Kaninchen', tier: 'herbivore', eats: 'plant', biomassPerSec: 4.0, speed: 3, hungerLimit: 25, reproduceEvery: 20, placeCost: 400, maxStage: 3, maxAge: 25, color: 'bg-amber-400', icon: '🐇' },
  { id: 'huftier', name: 'Huftier', tier: 'herbivore', eats: 'plant', biomassPerSec: 8.0, speed: 2, hungerLimit: 30, reproduceEvery: 40, placeCost: 900, maxStage: 3, maxAge: 35, color: 'bg-orange-600', icon: '🦌' },

  // ─── Carnivores ───
  { id: 'spinne', name: 'Spinne', tier: 'carnivore', eats: 'herbivore', biomassPerSec: 9.0, speed: 2, hungerLimit: 50, reproduceEvery: 45, placeCost: 600, maxStage: 3, maxAge: 40, color: 'bg-red-500', icon: '🕷️' },
  { id: 'fuchs', name: 'Fuchs', tier: 'carnivore', eats: 'herbivore', biomassPerSec: 16.0, speed: 3, hungerLimit: 35, reproduceEvery: 50, placeCost: 1200, maxStage: 3, maxAge: 35, color: 'bg-red-600', icon: '🦊' },
  { id: 'wolf', name: 'Wolf', tier: 'carnivore', eats: 'herbivore', biomassPerSec: 28.0, speed: 4, hungerLimit: 35, reproduceEvery: 60, placeCost: 2500, maxStage: 3, maxAge: 40, color: 'bg-red-700', icon: '🐺' },

  // ─── Decomposer ───
  { id: 'pilz', name: 'Pilz', tier: 'decomposer', eats: 'corpse', biomassPerSec: 5.0, speed: 0, hungerLimit: 0, reproduceEvery: 30, placeCost: 300, maxStage: 3, maxAge: 0, color: 'bg-purple-500', icon: '🍄' },
];

export function getSpecies(id: string) {
  return SPECIES.find(s => s.id === id);
}

// ─── Evolution / Tech Tree ───
export interface TechNode {
  id: string;
  name: string;
  description: string;
  category: 'plants' | 'herbivores' | 'carnivores' | 'cycle';
  cost: number;
  /** Node id that must be researched first, or null */
  requires: string | null;
  /** Effect: unlock a species, or upgrade stage */
  effect:
    | { type: 'unlockSpecies'; speciesId: string }
    | { type: 'upgradeStage'; speciesId: string; toStage: number }
    | { type: 'modifier'; description: string };
}

export const TECH_TREE: TechNode[] = [
  // ─── Plants ───
  { id: 'blaualge', name: 'Blaualge', description: 'Alge Stufe II — doppelte Vermehrungsrate', category: 'plants', cost: 200, requires: null, effect: { type: 'upgradeStage', speciesId: 'alge', toStage: 2 } },
  { id: 'riesenalge', name: 'Riesenalge', description: 'Alge Stufe III — +100% Biomasse', category: 'plants', cost: 1500, requires: 'blaualge', effect: { type: 'upgradeStage', speciesId: 'alge', toStage: 3 } },
  { id: 'unlock_moos', name: 'Sporenpflanzen', description: 'Neue Art: Moos', category: 'plants', cost: 300, requires: null, effect: { type: 'unlockSpecies', speciesId: 'moos' } },
  { id: 'wurzelwerk', name: 'Wurzelwerk', description: 'Farn Stufe II — +60% Biomasse', category: 'plants', cost: 800, requires: 'unlock_moos', effect: { type: 'upgradeStage', speciesId: 'farn', toStage: 2 } },
  { id: 'unlock_farn', name: 'Farnwälder', description: 'Neue Art: Farn', category: 'plants', cost: 500, requires: 'unlock_moos', effect: { type: 'unlockSpecies', speciesId: 'farn' } },
  { id: 'baumkronen', name: 'Baumkronen', description: 'Neue Art: Baum — hohe Biomasse, langsame Vermehrung', category: 'plants', cost: 3500, requires: 'wurzelwerk', effect: { type: 'unlockSpecies', speciesId: 'baum' } },

  // ─── Herbivores ───
  { id: 'unlock_schnecke', name: 'Weichtiere', description: 'Neue Art: Schnecke — langsam aber robust', category: 'herbivores', cost: 250, requires: null, effect: { type: 'unlockSpecies', speciesId: 'schnecke' } },
  { id: 'unlock_insekt', name: 'Schwärme', description: 'Neue Art: Insekt — schnelle Vermehrung', category: 'herbivores', cost: 600, requires: 'unlock_schnecke', effect: { type: 'unlockSpecies', speciesId: 'insekt' } },
  { id: 'unlock_kaninchen', name: 'Weidetiere', description: 'Neue Art: Kaninchen — hoher Ertrag', category: 'herbivores', cost: 1400, requires: 'unlock_insekt', effect: { type: 'unlockSpecies', speciesId: 'kaninchen' } },
  { id: 'herdentrieb', name: 'Herdentrieb', description: 'Pflanzenfresser nebeneinander verhungern 50% langsamer', category: 'herbivores', cost: 2000, requires: 'unlock_kaninchen', effect: { type: 'modifier', description: 'Hungerzeit +50% bei Nachbarn' } },
  { id: 'unlock_huftier', name: 'Huftiere', description: 'Neue Art: Huftier — Spitzenertrag', category: 'herbivores', cost: 4000, requires: 'herdentrieb', effect: { type: 'unlockSpecies', speciesId: 'huftier' } },

  // ─── Carnivores ───
  { id: 'unlock_spinne', name: 'Lauerjäger', description: 'Neue Art: Spinne', category: 'carnivores', cost: 800, requires: null, effect: { type: 'unlockSpecies', speciesId: 'spinne' } },
  { id: 'jagdinstinkt', name: 'Jagdinstinkt', description: 'Jäger steuern gezielt auf nächste Beute zu', category: 'carnivores', cost: 1900, requires: 'unlock_spinne', effect: { type: 'modifier', description: 'Zielgerichtete Jagd' } },
  { id: 'unlock_fuchs', name: 'Schleichjäger', description: 'Neue Art: Fuchs', category: 'carnivores', cost: 3000, requires: 'jagdinstinkt', effect: { type: 'unlockSpecies', speciesId: 'fuchs' } },
  { id: 'rudel', name: 'Rudel', description: 'Neue Art: Wolf — stärkster Jäger', category: 'carnivores', cost: 6000, requires: 'unlock_fuchs', effect: { type: 'unlockSpecies', speciesId: 'wolf' } },

  // ─── Cycle ───
  { id: 'unlock_pilz', name: 'Zersetzung', description: 'Neue Art: Pilz — frisst Kadaver', category: 'cycle', cost: 500, requires: null, effect: { type: 'unlockSpecies', speciesId: 'pilz' } },
  { id: 'naehrstoff', name: 'Nährstoffkreislauf', description: 'Pilze lassen Nachbarpflanzen doppelt wachsen', category: 'cycle', cost: 2600, requires: 'unlock_pilz', effect: { type: 'modifier', description: 'Pflanzen-Nachbarbuff' } },
  { id: 'symbiose', name: 'Symbiose', description: 'Alle Lebewesen erzeugen +20% Biomasse', category: 'cycle', cost: 5000, requires: 'naehrstoff', effect: { type: 'modifier', description: '+20% globale Biomasse' } },
];

export function getTechNode(id: string) {
  return TECH_TREE.find(n => n.id === id);
}

// ─── Clicker ───
export function clickerDnaPerClick(level: number): number {
  return Math.floor(1 + level * 2);
}

export function clickerUpgradeCost(level: number): number {
  return Math.floor(500 * Math.pow(1.4, level - 1));
}

// ─── Grid ───
export const GRID_COLS = 100;
export const GRID_ROWS = 100;
export const GRID_SIZE = GRID_COLS * GRID_ROWS; // 10000

// Stage multipliers
export function stageMultiplier(stage: number): number {
  return 1 + (stage - 1) * 0.6;
}
