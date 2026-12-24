export type FractureClass = 0 | 1 | 2;

export interface FractureProfile {
  cls: FractureClass;
  strength: number;
  threshold: number;
  damageRate: number;
  recovery: boolean;
  crackRate: number;
  heatRate: number;
}

export const FRACTURE_STRENGTH_SCALE = 0.5;

export function fractureClass(mode: 'brittle' | 'ductile' | 'fibrous' | undefined, key: string): FractureClass {
  if (mode === 'brittle') return 0;
  if (mode === 'ductile') return 1;
  if (mode === 'fibrous') return 2;
  if (key === 'WOOD' || key === 'PLNT' || key === 'ALGA' || key === 'TBUD' || key === 'TREE') return 2;
  if (['METL', 'ALUM', 'TITN', 'STEL', 'BRNZ', 'GOLD', 'SLVR', 'TUNG', 'NICR', 'LEAD', 'CADM', 'ZINC', 'TIN', 'WIRE', 'LITH', 'SODM', 'URAN', 'PLUT', 'THOR'].includes(key)) return 1;
  return 0;
}

export function fractureStrength(explicit: number | undefined, density: number, explosive: boolean, shade = 128): number {
  const base = explicit !== undefined ? explicit * (explosive ? 1 : 2.5) : 12 + density / 500;
  const boundedDensity = Math.max(0, Math.min(255, shade));
  return Math.max(0.95, base * (0.8 + 0.4 * (boundedDensity / 255)) * FRACTURE_STRENGTH_SCALE);
}

export function fractureProfile(cls: FractureClass | number, strength: number): FractureProfile {
  const normalized: FractureClass = cls === 1 ? 1 : cls === 2 ? 2 : 0;
  if (normalized === 1) return { cls: normalized, strength, threshold: 0.72, damageRate: 40, recovery: true, crackRate: 0.4, heatRate: 0.12 };
  if (normalized === 2) return { cls: normalized, strength, threshold: 0.66, damageRate: 150, recovery: true, crackRate: 0.75, heatRate: 0.01 };
  return { cls: normalized, strength, threshold: 0.58, damageRate: 255, recovery: false, crackRate: 1, heatRate: 0 };
}

export function fractureDamage(profile: FractureProfile, ratio: number, current: number): number {
  if (ratio <= profile.threshold) return current;
  const overload = Math.max(0, ratio - profile.threshold);
  const thresholdKick = current === 0 ? 1 : 0;
  return Math.min(255, current + profile.damageRate * overload + thresholdKick);
}

export function fractureCrackDamage(profile: FractureProfile, alignment: number): number {
  const perpendicular = 1 - Math.max(0, Math.min(1, alignment));
  return (30 + 100 * perpendicular) * profile.crackRate;
}

export function fracturePressureTake(p: number, strength: number): number {
  if (!Number.isFinite(p) || !Number.isFinite(strength)) return 0;
  return Math.min(Math.abs(p), 0.02 * Math.max(0.95, strength));
}
