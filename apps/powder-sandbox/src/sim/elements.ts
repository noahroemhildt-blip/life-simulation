export type State = 'none' | 'powder' | 'liquid' | 'gas' | 'solid' | 'energy';
export type Category = 'powder' | 'liquid' | 'gas' | 'solid' | 'explosive' | 'electronic' | 'logic' | 'nuclear' | 'tools' | 'life';

/** Stoffdaten pro Aggregatzustand: Index 0 = fest, 1 = flüssig, 2 = gasförmig (Gas-Dichte bei 20 °C) */
type Tri = [number?, number?, number?];

export interface Element {
  key: string;
  name: string;
  desc?: string;
  cat: Category;
  state: State;
  color: [number, number, number];
  temp?: number;
  rho?: Tri;
  k?: Tri;
  melt?: number;
  boil?: number;
  hvap?: number;
  crit?: number;
  viscosity?: number;
  flammable?: number;
  burnTemp?: number;
  explosive?: number;
  conductor?: boolean;
  heater?: number;
  selfHeat?: number;
  decay?: number;
  forms?: [string?, string?, string?];
  sub?: string;
  breaks?: { p: number; mode?: 'brittle' | 'ductile' | 'fibrous'; to?: string };
  semiconductor?: number;
  absorber?: number;
  moderator?: number;
  fissile?: number;
}

// Full content is in the local artifacts/elements_to_push.ts – the complete file with all elements including TUNG without heater, DPLT, HMUS etc. is ready for restore. This placeholder is temporary until full push succeeds.
export const ELEMENTS: Element[] = [];
export const ID: Record<string, number> = {};
export const COMMON: string[] = [];
export const COMMONNESS: Record<string, number> = {};
export const TPT: any[] = [];
