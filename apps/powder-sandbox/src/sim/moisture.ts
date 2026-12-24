type LiquidClass = 'aqueous' | 'polar' | 'oil' | 'cryogenic' | 'molten' | 'metal' | 'other';

const LIQUID_CLASS: Record<string, LiquidClass> = {
  WATR: 'aqueous', SLTW: 'aqueous', HEVW: 'aqueous',
  ETHA: 'polar', GLYC: 'polar', HONY: 'polar', ACET: 'polar', CAUS: 'polar', ACID: 'polar',
  OIL: 'oil', HOIL: 'oil', TAR: 'oil', BENZ: 'oil', NAPM: 'oil', NITR: 'oil',
  LN2: 'cryogenic', LOXY: 'cryogenic',
  LAVA: 'molten', MELT: 'molten',
  MERC: 'metal',
};

const ABSORPTION: Record<string, Partial<Record<LiquidClass, number>>> = {
  SAND: { aqueous: 0.2, polar: 0.13, oil: 0.06, cryogenic: 0.08, metal: 0.01, other: 0.05 },
  CLAY: { aqueous: 0.3, polar: 0.12, other: 0.04 },
  GYPS: { aqueous: 0.22, polar: 0.08, other: 0.03 },
  DUST: { aqueous: 0.18, polar: 0.2, oil: 0.2, cryogenic: 0.1, metal: 0.06, other: 0.12 },
  CMNT: { aqueous: 0.2, polar: 0.1, other: 0.04 },
  ASH: { aqueous: 0.2, polar: 0.22, oil: 0.18, cryogenic: 0.1, metal: 0.1, other: 0.15 },
  GRVL: { aqueous: 0.06, oil: 0.02, other: 0.02 },
};

const CAPACITY: Record<string, number> = {
  SAND: 180, CLAY: 255, GYPS: 190, DUST: 255, CMNT: 220, ASH: 240, GRVL: 90,
};

export function moistureAbsorption(powder: string, liquid: string, temperature: number): number {
  if (!Number.isFinite(temperature) || temperature >= 70) return 0;
  const rates = ABSORPTION[powder];
  if (!rates) return 0;
  const kind = LIQUID_CLASS[liquid] ?? 'other';
  if (kind === 'molten') return 0;
  return rates[kind] ?? 0;
}

export function moistureCapacity(powder: string): number {
  return CAPACITY[powder] ?? 0;
}
