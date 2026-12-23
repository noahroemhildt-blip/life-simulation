/** City Destroy – Rezepte der 8 Gebäudetypen (1 px = 1 m). Der Seed wählt Werte aus den Bereichen; Wände und Decken bleiben 1 px dick. */
export type RoofKind = 'gable' | 'flat' | 'hall' | 'none';
export interface Recipe {
  id: number; key: string; name: string;
  width: [number, number]; storeys: [number, number];
  /** Geschosshöhe in px (inkl. Decke): normal 5 (Decke + 4 lichte); Läden 7 */
  storeyH: number; groundH: number;
  wall: string; slab: string;
  /** Tragende Trennwände (Raumbreite 4–8) aus diesem Zeichen, sonst Gipskarton 'y' */
  bearing?: string;
  /** Stützenraster in px (Skelettbau); 0 = keines */
  grid: number; column: string;
  /** Kerne: Lage als Anteil der Breite (Mitte des Kerns), 'stair' = Treppenhaus (8 breit), 'full' = Treppenhaus + Aufzug (12 breit) */
  cores: { at: number; kind: 'stair' | 'full' }[]; stair: 'conc' | 'wood';
  roof: RoofKind; tank: boolean; antenna: boolean; plant: boolean;
  basement: number; balconies: boolean; shopGround: boolean;
  /** Nutzung je Geschoss */
  use: (s: number, n: number) => string;
  /** Rahmen mit Auslegern: jede n-te Geschoss mit durchlaufendem Stahlträger */
  outrigger?: number;
  /** offene Fassade (Parkhaus) */
  openFacade?: boolean;
}
export const RECIPES: Recipe[] = [
  { id: 1, key: 'altbau', name: 'Old brick apartment house', width: [26, 34], storeys: [4, 5], storeyH: 5, groundH: 5, wall: 'B', slab: 'T', bearing: 'B', grid: 0, column: 'B', cores: [{ at: 0.5, kind: 'stair' }], stair: 'wood', roof: 'gable', tank: false, antenna: false, plant: false, basement: 1, balconies: false, shopGround: false, use: () => 'living' },
  { id: 2, key: 'platte', name: 'Precast panel apartment block', width: [58, 76], storeys: [8, 11], storeyH: 5, groundH: 5, wall: '#', slab: '#', bearing: '#', grid: 0, column: '#', cores: [{ at: 0.28, kind: 'full' }, { at: 0.72, kind: 'full' }], stair: 'conc', roof: 'flat', tank: true, antenna: false, plant: false, basement: 1, balconies: true, shopGround: false, use: () => 'living' },
  { id: 3, key: 'office', name: 'Office tower with concrete core', width: [58, 80], storeys: [20, 30], storeyH: 5, groundH: 5, wall: 'C', slab: '#', grid: 8, column: '#', cores: [{ at: 0.36, kind: 'full' }, { at: 0.74, kind: 'stair' }], stair: 'conc', roof: 'flat', tank: true, antenna: false, plant: true, basement: 2, balconies: false, shopGround: false, use: (s, n) => (s === 0 ? 'hall' : s === n - 1 ? 'tech' : 'office') },
  { id: 4, key: 'glass', name: 'Glass and steel skyscraper', width: [42, 56], storeys: [34, 42], storeyH: 5, groundH: 5, wall: 'C', slab: '#', grid: 7, column: 'S', cores: [{ at: 0.3, kind: 'full' }, { at: 0.76, kind: 'stair' }], stair: 'conc', roof: 'flat', tank: false, antenna: true, plant: true, basement: 3, balconies: false, shopGround: false, outrigger: 12, use: (s, n) => (s === 0 ? 'hall' : s % 12 === 0 || s === n - 1 ? 'tech' : 'office') },
  { id: 5, key: 'warehouse', name: 'Warehouse / industrial hall', width: [60, 90], storeys: [1, 1], storeyH: 10, groundH: 10, wall: 'A', slab: '#', grid: 12, column: 'S', cores: [], stair: 'conc', roof: 'hall', tank: false, antenna: false, plant: false, basement: 0, balconies: false, shopGround: false, use: () => 'store' },
  { id: 6, key: 'parking', name: 'Multi-storey car park', width: [48, 64], storeys: [5, 7], storeyH: 5, groundH: 5, wall: 'A', slab: '#', grid: 8, column: '#', cores: [{ at: 0.12, kind: 'stair' }, { at: 0.88, kind: 'stair' }], stair: 'conc', roof: 'none', tank: false, antenna: false, plant: false, basement: 1, balconies: false, shopGround: false, openFacade: true, use: () => 'park' },
  { id: 7, key: 'mall', name: 'Department store / shopping mall', width: [64, 84], storeys: [3, 4], storeyH: 5, groundH: 5, wall: 'B', slab: '#', grid: 10, column: 'S', cores: [{ at: 0.1, kind: 'stair' }, { at: 0.9, kind: 'stair' }], stair: 'conc', roof: 'hall', tank: false, antenna: false, plant: false, basement: 1, balconies: false, shopGround: true, use: (s) => (s === 0 ? 'shop' : 'shop') },
  { id: 8, key: 'mixed', name: 'Mixed-use residential tower', width: [32, 42], storeys: [12, 16], storeyH: 5, groundH: 5, wall: '#', slab: '#', grid: 0, column: '#', cores: [{ at: 0.5, kind: 'full' }], stair: 'conc', roof: 'flat', tank: true, antenna: false, plant: true, basement: 2, balconies: true, shopGround: true, use: (s) => (s === 0 ? 'shop' : 'living') },
];
