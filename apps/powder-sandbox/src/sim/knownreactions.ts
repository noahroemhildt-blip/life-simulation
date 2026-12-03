/** Bekannte Reaktionen zwischen zwei Elementen (Lehrbuchwerte), die das allgemeine Valenzmodell (valence.ts) überschreiben.
 *  Je Eintrag: Formel der Verbindung, Bildungsenthalpie in kJ/mol Formeleinheit (positiv = endotherm), Zündtemperatur in °C
 *  (fein verteilt, also Pulver), optional Mindestdruck in atm, Ratenfaktor (langsame Reaktionen wie Silber + Schwefel) und ein vorhandener
 *  Spielstoff als Produkt. `none`: die beiden Elemente reagieren nicht (Graphit mit Chlor, Gold mit Sauerstoff, Stickstoff mit Halogenen).
 *  Quellen: Standardbildungsenthalpien (CRC Handbook / NIST), Zündtemperaturen aus Lehrbuch und Versuchsvorschriften; XeF₄: 400 °C, −251 kJ/mol
 *  (Wikipedia), Haber-Bosch: 400–450 °C, ca. 200 atm, Eisenkatalysator. Nicht aufgeführte Paare rechnet das Valenzmodell. */
import { BY_SYM } from './periodic';

export interface Known {
  formula: string; dH: number; tact: number;
  /** Mindestdruck in atm (absolut) */
  minP?: number; rate?: number;
  /** Schlüssel eines vorhandenen Spielstoffs, der das Produkt ist */
  product?: string;
  none?: boolean;
}

const SUB = '₀₁₂₃₄₅₆₇₈₉';
/** Formel mit tiefgestellten Ziffern (Fe2O3 → Fe₂O₃) */
export const prettyFormula = (f: string) => f.replace(/\d/g, (d) => SUB[+d]);
/** Molmasse einer Formel wie "Fe2O3" in g/mol */
export function formulaMass(f: string): number {
  let m = 0;
  for (const [, sym, n] of f.matchAll(/([A-Z][a-z]?)(\d*)/g)) m += (BY_SYM.get(sym)?.mass ?? 0) * (n ? +n : 1);
  return m;
}

const TABLE = new Map<string, Known>();
const key = (a: string, b: string) => (a < b ? a + '+' + b : b + '+' + a);
const R = (a: string, b: string, formula: string, dH: number, tact: number, o: Partial<Known> = {}) => { TABLE.set(key(a, b), { formula, dH, tact, ...o }); };
const NO = (a: string, b: string) => { TABLE.set(key(a, b), { formula: '', dH: 0, tact: 0, none: true }); };

// ── Wasserstoff ──
R('H', 'O', 'H2O', -286, 550, { product: 'WATR' });
R('H', 'F', 'HF', -273, -200);
R('H', 'Cl', 'HCl', -92, 250, { product: 'HCL' });
R('H', 'Br', 'HBr', -36, 300);
R('H', 'S', 'H2S', -20, 350, { product: 'H2S' });
R('H', 'C', 'CH4', -75, 500, { product: 'GAS' });
R('H', 'N', 'NH3', -46, 425, { minP: 100, product: 'AMMO' }); // Haber-Bosch: 400–450 °C, ca. 200 atm, Eisenkatalysator
for (const [m, f, d, t] of [['Li', 'LiH', -91, 600], ['Na', 'NaH', -56, 300], ['K', 'KH', -58, 250], ['Rb', 'RbH', -52, 250], ['Cs', 'CsH', -54, 250], ['Ca', 'CaH2', -186, 350], ['Sr', 'SrH2', -180, 350], ['Ba', 'BaH2', -178, 350], ['Mg', 'MgH2', -75, 400], ['Ti', 'TiH2', -144, 400], ['Zr', 'ZrH2', -169, 400]] as const) R('H', m, f, d, t);
// ── Sauerstoff: Nichtmetalle ──
R('C', 'O', 'CO2', -394, 700, { product: 'CO2' });
R('O', 'S', 'SO2', -297, 250, { product: 'SO2' });
R('O', 'P', 'P2O5', -1492, 34); // weißer Phosphor entzündet sich an Luft bei ca. 34 °C
R('O', 'B', 'B2O3', -1274, 600);
R('O', 'Si', 'SiO2', -910, 900, { product: 'SAND' });
R('N', 'O', 'NO', 91, 2200); // endotherm: nur im Blitz oder Lichtbogen
R('O', 'As', 'As2O3', -657, 200); R('O', 'Sb', 'Sb2O3', -708, 500); R('O', 'Ge', 'GeO2', -580, 600);
// ── Sauerstoff: Metalle (Pulver; Alkali-/Erdalkalimetalle zusätzlich in reactivity.ts) ──
for (const [m, f, d, t] of [
  ['Li', 'Li2O', -598, 180], ['Na', 'Na2O', -418, 115], ['K', 'K2O', -363, 70], ['Rb', 'Rb2O', -339, 0], ['Cs', 'Cs2O', -346, 0],
  ['Be', 'BeO', -609, 600], ['Mg', 'MgO', -602, 500], ['Ca', 'CaO', -635, 300], ['Sr', 'SrO', -592, 150], ['Ba', 'BaO', -548, 100],
  ['Al', 'Al2O3', -1676, 600], ['Ti', 'TiO2', -945, 600], ['Zr', 'ZrO2', -1100, 250], ['Hf', 'HfO2', -1118, 300],
  ['Zn', 'ZnO', -348, 500], ['Cu', 'CuO', -157, 300], ['Ni', 'NiO', -240, 500], ['Co', 'CoO', -237, 500], ['Mn', 'MnO2', -520, 400],
  ['Cr', 'Cr2O3', -1140, 600], ['Sn', 'SnO2', -578, 600], ['Pb', 'PbO', -217, 330], ['Hg', 'HgO', -91, 350], ['Pd', 'PdO', -85, 400],
  ['U', 'UO2', -1085, 200], ['Th', 'ThO2', -1226, 400], ['Pu', 'PuO2', -1056, 150], ['W', 'WO3', -843, 600], ['Mo', 'MoO3', -745, 500],
  ['V', 'V2O5', -1551, 600], ['Nb', 'Nb2O5', -1900, 600], ['Ta', 'Ta2O5', -2046, 600], ['Ce', 'CeO2', -1089, 150], ['La', 'La2O3', -1794, 200],
  ['Y', 'Y2O3', -1905, 400], ['Bi', 'Bi2O3', -574, 600], ['Ga', 'Ga2O3', -1089, 500], ['In', 'In2O3', -926, 500], ['Os', 'OsO4', -394, 400],
] as const) R('O', m, f, d, t);
R('O', 'Fe', 'Fe2O3', -824, 350, { product: 'RUST' });
for (const m of ['Au', 'Pt', 'Ag', 'Ir', 'Rh']) NO('O', m); // Edelmetalle verbrennen nicht
// ── Halogene ──
R('F', 'Xe', 'XeF4', -251, 400, { minP: 5 }); // direkte Synthese 400 °C, Xe : F₂ = 1 : 5 (Nickelgefäß)
R('F', 'Rn', 'RnF2', -150, 400);
R('F', 'S', 'SF6', -1220, 20); R('F', 'P', 'PF5', -1595, 20); R('F', 'Si', 'SiF4', -1615, 20); R('F', 'B', 'BF3', -1137, 20);
R('F', 'C', 'CF4', -933, 500); R('F', 'I', 'IF5', -840, 250); R('F', 'Br', 'BrF3', -300, 20); R('F', 'Cl', 'ClF', -50, 250); R('F', 'Au', 'AuF3', -300, 300);
R('Cl', 'Na', 'NaCl', -411, 0, { product: 'SALT' });
for (const [m, f, d, t, o] of [
  ['K', 'KCl', -437, 0], ['Li', 'LiCl', -409, 50], ['Fe', 'FeCl3', -399, 250], ['Cu', 'CuCl2', -220, 150], ['Al', 'AlCl3', -704, 100], ['Sb', 'SbCl3', -382, 25],
  ['As', 'AsCl3', -305, 25], ['P', 'PCl5', -444, 25], ['S', 'SCl2', -50, 100], ['Mg', 'MgCl2', -641, 100], ['Zn', 'ZnCl2', -415, 200], ['Sn', 'SnCl4', -511, 100],
  ['Ti', 'TiCl4', -804, 400], ['Si', 'SiCl4', -687, 400], ['Ni', 'NiCl2', -305, 400], ['Co', 'CoCl2', -312, 400], ['Mn', 'MnCl2', -481, 300], ['Cr', 'CrCl3', -556, 500],
  ['Pb', 'PbCl2', -359, 200], ['Hg', 'HgCl2', -224, 100], ['Ag', 'AgCl', -127, 25, { rate: 0.05 }], ['Au', 'AuCl3', -118, 200], ['Pt', 'PtCl4', -231, 300], ['B', 'BCl3', -404, 400],
  ['Ge', 'GeCl4', -531, 100], ['Bi', 'BiCl3', -379, 150], ['Be', 'BeCl2', -490, 500], ['Ca', 'CaCl2', -796, 200], ['Sr', 'SrCl2', -829, 150], ['Ba', 'BaCl2', -859, 150],
  ['W', 'WCl6', -603, 600], ['U', 'UCl4', -1019, 300],
] as const) R('Cl', m, f, d, t, (o ?? {}) as Partial<Known>);
for (const [m, f, d, t, o] of [
  ['Al', 'AlBr3', -527, 20], ['Fe', 'FeBr3', -268, 200], ['Mg', 'MgBr2', -524, 50], ['Zn', 'ZnBr2', -329, 100], ['Hg', 'HgBr2', -170, 25], ['P', 'PBr3', -139, 20],
  ['Ag', 'AgBr', -100, 50, { rate: 0.1 }], ['Cu', 'CuBr2', -142, 150], ['Sn', 'SnBr4', -377, 100], ['Na', 'NaBr', -361, 20], ['K', 'KBr', -394, 0],
] as const) R('Br', m, f, d, t, (o ?? {}) as Partial<Known>);
for (const [m, f, d, t, o] of [
  ['Al', 'AlI3', -302, 100], ['Fe', 'FeI2', -24, 300], ['Zn', 'ZnI2', -208, 50], ['Mg', 'MgI2', -364, 100], ['Hg', 'HgI2', -105, 25], ['Cu', 'CuI', -68, 100],
  ['Ag', 'AgI', -62, 50, { rate: 0.1 }], ['P', 'PI3', -46, 30], ['Sn', 'SnI4', -145, 100], ['Pb', 'PbI2', -175, 200], ['Na', 'NaI', -288, 100], ['K', 'KI', -328, 50],
] as const) R('I', m, f, d, t, (o ?? {}) as Partial<Known>);
// ── Schwefel ──
for (const [m, f, d, t, o] of [
  ['Fe', 'FeS', -100, 150], ['Zn', 'ZnS', -206, 250], ['Cu', 'CuS', -53, 300], ['Mg', 'MgS', -346, 400], ['Al', 'Al2S3', -724, 500], ['Hg', 'HgS', -58, 20],
  ['Ag', 'Ag2S', -32, 25, { rate: 0.05 }], ['Pb', 'PbS', -100, 300], ['Sn', 'SnS', -100, 300], ['Na', 'Na2S', -366, 100], ['K', 'K2S', -381, 100], ['Li', 'Li2S', -447, 150],
  ['Ca', 'CaS', -482, 300], ['Ba', 'BaS', -460, 250], ['Ni', 'NiS', -82, 400], ['Co', 'CoS', -82, 400], ['Mn', 'MnS', -214, 500], ['Ti', 'TiS2', -407, 500],
  ['Sb', 'Sb2S3', -175, 300], ['Bi', 'Bi2S3', -143, 300], ['As', 'As2S3', -169, 250], ['P', 'P4S3', -154, 100],
] as const) R('S', m, f, d, t, (o ?? {}) as Partial<Known>);
R('S', 'C', 'CS2', 88, 800); // endotherm: Schwefeldampf über glühender Kohle
NO('S', 'Au'); NO('S', 'Pt'); NO('S', 'N');
// ── Stickstoff ──
for (const [m, f, d, t, o] of [
  ['Li', 'Li3N', -165, 25, { rate: 0.002 }], ['Mg', 'Mg3N2', -461, 600], ['Ca', 'Ca3N2', -439, 450], ['Sr', 'Sr3N2', -391, 400], ['Ba', 'Ba3N2', -342, 400],
  ['Al', 'AlN', -318, 800], ['Ti', 'TiN', -338, 800], ['Zr', 'ZrN', -365, 800], ['Hf', 'HfN', -370, 900], ['B', 'BN', -254, 1200], ['Si', 'Si3N4', -745, 1300],
  ['U', 'UN', -290, 700], ['Cr', 'CrN', -118, 900], ['V', 'VN', -217, 900],
] as const) R('N', m, f, d, t, (o ?? {}) as Partial<Known>);
for (const h of ['Cl', 'Br', 'I', 'C', 'P']) NO('N', h); // NCl₃ usw. sind endotherm und nicht direkt herstellbar
for (const m of ['Au', 'Pt', 'Ag', 'Cu', 'Fe']) NO('N', m);
// ── Kohlenstoff (Carbide, Lichtbogenofen) ──
for (const [m, f, d, t] of [['Ca', 'CaC2', -60, 2000], ['Si', 'SiC', -65, 1500], ['W', 'WC', -40, 1400], ['Ti', 'TiC', -184, 1700], ['B', 'B4C', -71, 2000], ['Al', 'Al4C3', -209, 1400],
  ['Zr', 'ZrC', -196, 1800], ['Mo', 'Mo2C', -46, 1400], ['V', 'VC', -100, 1400], ['Ta', 'TaC', -144, 1800], ['Cr', 'Cr3C2', -81, 1400], ['U', 'UC', -98, 1500], ['Be', 'Be2C', -117, 1800]] as const) R('C', m, f, d, t);
R('C', 'Fe', 'Fe3C', -5, 1400, { product: 'STEL' }); // Stahl
for (const h of ['Cl', 'Br', 'I']) NO('C', h);
// ── Legierungen ──
R('Cu', 'Sn', 'CuSn', -3, 900, { product: 'BRNZ' });
R('Ni', 'Cr', 'NiCr', -3, 1400, { product: 'NICR' });

/** Bekannte Reaktion des Paares (Reihenfolge egal), sonst undefined */
export function knownReaction(a: string, b: string): (Known & { mass: number }) | undefined {
  const k = TABLE.get(key(a, b));
  return k ? { ...k, mass: k.none ? 0 : formulaMass(k.formula) } : undefined;
}
/** Anzahl der Einträge (ohne „keine Reaktion“) und alle Paare, für Tests und Info */
export const KNOWN_PAIRS: string[] = [...TABLE.keys()];
export const knownCount = () => [...TABLE.values()].filter((k) => !k.none).length;
