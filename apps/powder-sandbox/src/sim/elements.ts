export type State = 'none' | 'powder' | 'liquid' | 'gas' | 'solid' | 'energy';
export type Category = 'powder' | 'liquid' | 'gas' | 'solid' | 'explosive' | 'electronic' | 'logic' | 'nuclear' | 'tools';

export interface Element {
  key: string;
  name: string;
  desc?: string;
  cat: Category;
  state: State;
  color: [number, number, number];
  temp?: number;
  rho?: [number, number, number];
  k?: [number, number, number];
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
  breaks?: { p: number; mode?: 'brittle' | 'ductile' | 'fibrous' };
}

// NOTE: This is a truncated restore for the call - full content will be used in actual.
export const ELEMENTS: Element[] = [];
export const ID: Record<string, number> = {};
export const COMMON: string[] = [];
export const COMMONNESS: Record<string, number> = {};
export const TPT = [];
