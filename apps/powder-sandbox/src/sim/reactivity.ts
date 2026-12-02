/** Reaktionsfreudigkeit der Alkali- und Erdalkalimetalle mit Wasser und Luft (Daten, ohne Motor).
 *  Die Reihenfolge folgt der Wirklichkeit: Li < Na < K < Rb < Cs (Wasser) und Be < Mg < Ca < Sr < Ba (Luft/Wasser). Werte sind je Kontakt und Bild. */

/** 2 M + 2 H₂O → 2 MOH + H₂ (Alkali) bzw. M + 2 H₂O → M(OH)₂ + H₂ (Erdalkali) */
export interface WaterRx {
  /** Wahrscheinlichkeit je Bild und Wasserkontakt */
  rate: number;
  /** Mindesttemperatur (°C) von Metall oder Wasser, ab der es überhaupt reagiert (Magnesium nur mit heißem Wasser) */
  minT: number;
  /** Erwärmung des Wassers am Kontakt in K */
  dT: number;
  /** Wahrscheinlichkeit, dass sich der entstehende Wasserstoff entzündet (Kalium: sofort, lila Flamme) */
  ignite: number;
  /** Druckstoß in atm bei Rubidium und Cäsium (Dampf- und Wasserstoffexplosion) */
  blast: number;
  /** Produkt: Alkalihydroxid lösen sich (Natronlauge), Erdalkalihydroxide bleiben als Pulver */
  alkali: boolean;
}

export const WATER_RX: Record<string, WaterRx> = {
  Li: { rate: 0.004, minT: -50, dT: 150, ignite: 0.01, blast: 0, alkali: true },
  Na: { rate: 0.012, minT: -50, dT: 320, ignite: 0.15, blast: 0.4, alkali: true },
  K: { rate: 0.05, minT: -50, dT: 500, ignite: 0.9, blast: 1.2, alkali: true },
  Rb: { rate: 0.12, minT: -50, dT: 700, ignite: 1, blast: 5, alkali: true },
  Cs: { rate: 0.25, minT: -50, dT: 900, ignite: 1, blast: 10, alkali: true },
  Fr: { rate: 0.25, minT: -50, dT: 900, ignite: 1, blast: 10, alkali: true },
  Mg: { rate: 0.004, minT: 60, dT: 120, ignite: 0.05, blast: 0, alkali: false },
  Ca: { rate: 0.0015, minT: -50, dT: 90, ignite: 0.01, blast: 0, alkali: false },
  Sr: { rate: 0.008, minT: -50, dT: 130, ignite: 0.03, blast: 0, alkali: false },
  Ba: { rate: 0.02, minT: -50, dT: 220, ignite: 0.12, blast: 0.3, alkali: false },
  Ra: { rate: 0.025, minT: -50, dT: 240, ignite: 0.15, blast: 0.3, alkali: false },
};

/** Oxidation an Luft: unterhalb der Zündtemperatur nur langsames Anlaufen (Oxidhaut), darüber Verbrennung; Rb, Cs, Fr zünden schon bei Raumtemperatur */
export interface AirRx {
  /** Wahrscheinlichkeit je Bild und Kontakt mit Sauerstoff unterhalb der Zündtemperatur */
  room: number;
  /** Zündtemperatur in °C (fein verteilt, also Pulver) */
  ignitC: number;
}

export const AIR_RX: Record<string, AirRx> = {
  Li: { room: 4e-5, ignitC: 180 },
  Na: { room: 1.5e-4, ignitC: 115 },
  K: { room: 1e-3, ignitC: 70 },
  Rb: { room: 0, ignitC: 0 },
  Cs: { room: 0, ignitC: 0 },
  Fr: { room: 0, ignitC: 0 },
  Be: { room: 0, ignitC: 600 },
  Mg: { room: 0, ignitC: 500 },
  Ca: { room: 1e-4, ignitC: 300 },
  Sr: { room: 4e-4, ignitC: 150 },
  Ba: { room: 6e-4, ignitC: 100 },
  Ra: { room: 6e-4, ignitC: 100 },
};
