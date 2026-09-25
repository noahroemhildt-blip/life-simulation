import { SPECIES, TECH_TREE, GRID_COLS, GRID_ROWS, stageMultiplier } from './gameConfig';

// ─── Types ───
export interface Creature {
  speciesId: string;
  stage: number;
  hunger: number;
  age: number;
  reproTimer: number;
}

export type Cell = Creature | 'corpse' | null;

export interface GameState {
  grid: Cell[];
  biomass: number;
  dna: number;
  clickerLevel: number;
  totalClicks: number;
  peakPopulation: number;
  researched: string[];
  tickCount: number;
}

export function createInitialState(): GameState {
  return {
    grid: new Array(GRID_COLS * GRID_ROWS).fill(null),
    biomass: 0,
    dna: 50,
    clickerLevel: 1,
    totalClicks: 0,
    peakPopulation: 0,
    researched: [],
    tickCount: 0,
  };
}

// ─── Helpers ───
function neighbors(idx: number): number[] {
  const x = idx % GRID_COLS;
  const y = Math.floor(idx / GRID_COLS);
  const out: number[] = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && nx < GRID_COLS && ny >= 0 && ny < GRID_ROWS) {
        out.push(ny * GRID_COLS + nx);
      }
    }
  }
  return out;
}

function shuffle<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function canEat(predEats: string, prey: Cell): boolean {
  if (prey === null) return false;
  if (prey === 'corpse') return predEats === 'corpse';
  const sp = SPECIES.find(s => s.id === prey.speciesId);
  if (!sp) return false;
  if (predEats === 'plant') return sp.tier === 'plant';
  if (predEats === 'herbivore') return sp.tier === 'herbivore';
  return false;
}

// ─── Tick ───
export function tick(state: GameState): { events: string[] } {
  const events: string[] = [];
  const { grid } = state;
  const size = GRID_COLS * GRID_ROWS;
  const indices = shuffle(Array.from({ length: size }, (_, i) => i));

  let biomassGain = 0;

  for (const idx of indices) {
    const cell = grid[idx];
    if (!cell || cell === 'corpse') continue;

    const species = SPECIES.find(s => s.id === cell.speciesId);
    if (!species) continue;

    const mult = stageMultiplier(cell.stage);
    biomassGain += species.biomassPerSec * mult;
    cell.age++;

    // Plants absorb adjacent corpses and duplicate into them
    if (species.tier === 'plant' && species.eats === 'corpse') {
      const nbrs = shuffle(neighbors(idx));
      for (const ni of nbrs) {
        if (grid[ni] === 'corpse') {
          grid[ni] = {
            speciesId: cell.speciesId,
            stage: cell.stage,
            hunger: 0,
            age: 0,
            reproTimer: species.reproduceEvery,
          };
          break;
        }
      }
    }

    // Movement & Eating (non-plants)
    if (species.speed > 0 && species.eats !== 'light') {
      const nbrs = shuffle(neighbors(idx));
      let ate = false;

      for (const ni of nbrs) {
        if (canEat(species.eats, grid[ni])) {
          // Eating duplicates: prey cell becomes a clone of the eater
          grid[ni] = {
            speciesId: cell.speciesId,
            stage: cell.stage,
            hunger: 0,
            age: 0,
            reproTimer: species.reproduceEvery,
          };
          cell.hunger = 0;
          ate = true;
          break;
        }
      }

      if (!ate) {
        const emptyNbrs = nbrs.filter(n => grid[n] === null);
        if (emptyNbrs.length > 0) {
          const dest = emptyNbrs[Math.floor(Math.random() * emptyNbrs.length)];
          grid[dest] = cell;
          grid[idx] = null;
        }
        cell.hunger++;
      }
    }

    // Decomposer eating corpses — also duplicates
    if (species.eats === 'corpse') {
      const nbrs = neighbors(idx);
      for (const ni of nbrs) {
        if (grid[ni] === 'corpse') {
          grid[ni] = {
            speciesId: cell.speciesId,
            stage: cell.stage,
            hunger: 0,
            age: 0,
            reproTimer: species.reproduceEvery,
          };
          cell.hunger = 0;
          break;
        }
      }
    }

    // Age death — every creature has a limited lifespan
    if (species.maxAge > 0 && cell.age >= species.maxAge) {
      grid[idx] = 'corpse';
      continue;
    }

    // Hunger death
    if (species.hungerLimit > 0) {
      let limit = species.hungerLimit;
      if (state.researched.includes('herdentrieb') && species.tier === 'herbivore') {
        const nbrs = neighbors(idx);
        const hasNeighbor = nbrs.some(ni => {
          const c = grid[ni];
          return c && c !== 'corpse' && SPECIES.find(s => s.id === c.speciesId)?.tier === 'herbivore';
        });
        if (hasNeighbor) limit = Math.floor(limit * 1.5);
      }
      if (cell.hunger >= limit) {
        grid[idx] = 'corpse';
        continue;
      }
    }

    // Reproduction
    cell.reproTimer--;
    if (cell.reproTimer <= 0) {
      let interval = species.reproduceEvery;
      // Nährstoffkreislauf: plants near fungi reproduce faster
      if (state.researched.includes('naehrstoff') && species.tier === 'plant') {
        const nbrs = neighbors(idx);
        const nearFungus = nbrs.some(ni => {
          const c = grid[ni];
          return c && c !== 'corpse' && c.speciesId === 'pilz';
        });
        if (nearFungus) interval = Math.floor(interval * 0.5);
      }
      cell.reproTimer = interval;
      const nbrs = shuffle(neighbors(idx));
      const emptyNbr = nbrs.find(n => grid[n] === null);
      if (emptyNbr !== undefined) {
        grid[emptyNbr] = {
          speciesId: cell.speciesId,
          stage: cell.stage,
          hunger: 0,
          age: 0,
          reproTimer: interval,
        };
      }
    }
  }

  // Corpse decay
  for (let i = 0; i < size; i++) {
    if (grid[i] === 'corpse' && Math.random() < 0.1) {
      grid[i] = null;
    }
  }

  if (state.researched.includes('symbiose')) {
    biomassGain *= 1.2;
  }

  state.biomass += biomassGain;

  const pop = grid.filter(c => c !== null && c !== 'corpse').length;
  if (pop > state.peakPopulation) state.peakPopulation = pop;
  state.tickCount++;

  return { events };
}

// ─── Unlocked species ───
export function getUnlockedSpecies(researched: string[]): Set<string> {
  const unlocked = new Set<string>(['alge']);
  for (const nodeId of researched) {
    const tech = TECH_TREE.find(t => t.id === nodeId);
    if (tech?.effect?.type === 'unlockSpecies') {
      unlocked.add(tech.effect.speciesId);
    }
  }
  return unlocked;
}

export function getSpeciesStage(speciesId: string, researched: string[]): number {
  let stage = 1;
  for (const nodeId of researched) {
    const tech = TECH_TREE.find(t => t.id === nodeId);
    if (tech?.effect?.type === 'upgradeStage' && tech.effect.speciesId === speciesId) {
      if (tech.effect.toStage > stage) stage = tech.effect.toStage;
    }
  }
  return stage;
}

// ─── Serialization ───
export function serializeState(state: GameState): { gridState: string; researchedNodes: string } {
  return {
    gridState: JSON.stringify(state.grid),
    researchedNodes: JSON.stringify(state.researched),
  };
}

export function deserializeState(
  gridState: string | null,
  researchedNodes: string | null,
  biomass: number,
  dna: number,
  clickerLevel: number,
  totalClicks: number,
  peakPopulation: number,
): GameState {
  return {
    grid: gridState ? JSON.parse(gridState) : new Array(GRID_COLS * GRID_ROWS).fill(null),
    biomass: biomass ?? 0,
    dna: dna ?? 50,
    clickerLevel: clickerLevel ?? 1,
    totalClicks: totalClicks ?? 0,
    peakPopulation: peakPopulation ?? 0,
    researched: researchedNodes ? JSON.parse(researchedNodes) : [],
    tickCount: 0,
  };
}
