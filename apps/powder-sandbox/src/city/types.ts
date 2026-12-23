/** City Destroy – Rezepte der 8 Gebäudetypen (1 px = 1 m). Der Seed wählt Werte aus den Bereichen; Wände und Decken bleiben 1 px dick. */
export type RoofKind = 'gable' | 'flat' | 'hall' | 'none';
export interface Recipe {
  id: number; key: string; name: string;
  width: [number, number]; storeys: [number, number];
  /** Geschosshöhe in px (inkl. Decke): normal 4; Läden 6 */
  storeyH: number; groundH: number;
  wall: string; slab: string;
  /** Tragende Trennwände (Raumbreite 4–8) aus diesem Zeichen, sonst Gipskarton 'y' */
  bearing?: string;
  /** Stützenraster in px (Skelettbau); 0 = keines */
  grid: number; column: string;
  /** Kern mit Treppe und Aufzug in der Mitte (Breite 12) */
  core: boolean; stair: 'conc' | 'wood';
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
  { id: 1, key: 'altbau', name: 'Old brick apartment house', width: [16, 24], storeys: [4, 5], storeyH: 4, groundH: 4, wall: 'B', slab: 'T', bearing: 'B', grid: 0, column: 'B', core: false, stair: 'wood', roof: 'gable', tank: false, antenna: false, plant: false, basement: 1, balconies: false, shopGround: false, use: () => 'living' },
  { id: 2, key: 'platte', name: 'Precast panel apartment block', width: [30, 44], storeys: [8, 11], storeyH: 4, groundH: 4, wall: '#', slab: '#', bearing: '#', grid: 0, column: '#', core: false, stair: 'conc', roof: 'flat', tank: true, antenna: false, plant: false, basement: 1, balconies: true, shopGround: false, use: () => 'living' },
  { id: 3, key: 'office', name: 'Office tower with concrete core', width: [24, 36], storeys: [20, 30], storeyH: 4, groundH: 4, wall: 'C', slab: '#', grid: 8, column: '#', core: true, stair: 'conc', roof: 'flat', tank: true, antenna: false, plant: true, basement: 2, balconies: false, shopGround: false, use: (s, n) => (s === 0 ? 'hall' : s === n - 1 ? 'tech' : 'office') },
  { id: 4, key: 'glass', name: 'Glass and steel skyscraper', width: [20, 28], storeys: [34, 42], storeyH: 4, groundH: 4, wall: 'C', slab: '#', grid: 7, column: 'S', core: true, stair: 'conc', roof: 'flat', tank: false, antenna: true, plant: true, basement: 3, balconies: false, shopGround: false, outrigger: 12, use: (s, n) => (s === 0 ? 'hall' : s % 12 === 0 || s === n - 1 ? 'tech' : 'office') },
  { id: 5, key: 'warehouse', name: 'Warehouse / industrial hall', width: [36, 60], storeys: [1, 1], storeyH: 10, groundH: 10, wall: 'A', slab: '#', grid: 12, column: 'S', core: false, stair: 'conc', roof: 'hall', tank: false, antenna: false, plant: false, basement: 0, balconies: false, shopGround: false, use: () => 'store' },
  { id: 6, key: 'parking', name: 'Multi-storey car park', width: [32, 40], storeys: [5, 7], storeyH: 4, groundH: 4, wall: 'A', slab: '#', grid: 8, column: '#', core: false, stair: 'conc', roof: 'none', tank: false, antenna: false, plant: false, basement: 1, balconies: false, shopGround: false, openFacade: true, use: () => 'park' },
  { id: 7, key: 'mall', name: 'Department store / shopping mall', width: [40, 60], storeys: [3, 4], storeyH: 6, groundH: 6, wall: 'B', slab: '#', grid: 10, column: 'S', core: false, stair: 'conc', roof: 'hall', tank: false, antenna: false, plant: false, basement: 1, balconies: false, shopGround: true, use: (s) => (s === 0 ? 'shop' : 'shop') },
  { id: 8, key: 'mixed', name: 'Mixed-use residential tower', width: [16, 24], storeys: [12, 16], storeyH: 4, groundH: 6, wall: '#', slab: '#', grid: 6, column: '#', core: true, stair: 'conc', roof: 'flat', tank: true, antenna: false, plant: true, basement: 2, balconies: true, shopGround: true, use: (s) => (s === 0 ? 'shop' : 'living') },
];
