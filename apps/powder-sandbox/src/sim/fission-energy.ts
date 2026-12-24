export const FISSION_ENERGY_EV = 200e6;
export const TNT_SPECIFIC_ENERGY_J_PER_KG = 4.6e6;
export const FISSION_SPECIFIC_ENERGY_J_PER_KG = 80e12;
export const FISSION_TO_TNT_RATIO = FISSION_SPECIFIC_ENERGY_J_PER_KG / TNT_SPECIFIC_ENERGY_J_PER_KG;

const MAX_PRESSURE = 4096;

export function fissionPressure(chemicalPressure: number, maxPressure = MAX_PRESSURE): number {
  if (!Number.isFinite(chemicalPressure) || chemicalPressure <= 0 || !Number.isFinite(maxPressure) || maxPressure <= 0) return 0;
  return Math.min(maxPressure, chemicalPressure * Math.pow(FISSION_TO_TNT_RATIO, 0.25));
}
