/** Reaktionsmodell nach Valenzelektronen: aus zwei Elementen werden Bindungsart, Formel, Reaktionswärme und Zündtemperatur abgeleitet.
 *  Reines Datenmodul ohne Motor. Die Zahlen sind Faustregeln (Pauling), keine Quantenchemie: Vorzeichen stimmen, Beträge liegen meist
 *  innerhalb von ±50 % der Messwerte (siehe tests/checks/valenz.cjs).
 *
 *  Ablauf: Das elektronegativere Element ist das Anion und nimmt Elektronen bis zur Oktettregel auf (Ladung a = −kleinste Oxidationsstufe),
 *  das andere gibt seine Valenzelektronen ab (Ladung c = erste positive Oxidationsstufe). Formel: c·nKat = a·nAn (kleinste ganze Zahlen).
 *  Bindungsenergie je Bindung nach Pauling: 96,485 kJ/mol · ΔEN² (ab ΔEN 1,9 nur noch mit 30 % Steigung, weil Ionengitter kaum weiter zunehmen),
 *  Bindungen = nAn · a. Korrekturen: Übergangs- und schwere Metalle bilden schwächere Oxide (×0,5), Silber/Quecksilber ×0,2, Stickstoff
 *  (N₂-Dreifachbindung) ×0,25; Edelmetalle bilden mit Sauerstoff, Schwefel und Stickstoff nichts.
 *  Zündtemperatur: Arrhenius mit Evans-Polanyi-Näherung Ea = ¼·(Atomisierungs- bzw. Dissoziationsenergien) − 0,15·|ΔH|, T = Ea/(R·25);
 *  feste Metalle reagieren erst ab 0,4·Schmelztemperatur (Tammann: Platzwechsel im Gitter). */
import { BY_SYM, PElement } from './periodic';

export type Bond = 'ionic' | 'polar' | 'covalent' | 'none';
/** Verbindungsklasse für das Spiel: Anionenart bzw. Molekül */
export type Cls = 'oxide' | 'halide' | 'sulfide' | 'nitride' | 'hydride' | 'carbide' | 'molecular';

export interface Reaction {
  cation: PElement; anion: PElement;
  /** Ladungen (Valenzelektronen, die abgegeben bzw. aufgenommen werden) */
  c: number; a: number;
  /** Formeleinheit: nCat · Kation + nAn · Anion */
  nCat: number; nAn: number;
  formula: string;
  bond: Bond;
  /** Elektronegativitätsdifferenz */
  dEN: number;
  /** Reaktionsenthalpie je Formeleinheit in kJ/mol (negativ: gibt Wärme ab) */
  dH: number;
  /** Aktivierungsenergie in kJ/mol und Zündtemperatur in °C */
  ea: number; tact: number;
  cls: Cls;
  /** Molmasse der Formeleinheit in g/mol */
  molMass: number;
}

const R = 8.314462618;
/** Atomisierungsenthalpie je Atom in kJ/mol, wo die Siedepunkt-Regel schlecht ist (zweiatomige Gase, Nichtmetalle) */
const ATOMIZE: Record<string, number> = { H: 218, N: 473, O: 249, F: 79, Cl: 121, Br: 112, I: 107, C: 717, S: 277, P: 315, Si: 450, B: 565, Se: 227, As: 302 };
/** Dissoziationsenergie zweiatomiger Moleküle in kJ/mol */
const DISSOC: Record<string, number> = { H: 436, N: 945, O: 498, F: 159, Cl: 243, Br: 193, I: 151 };
const NOBLE_METAL = new Set(['Au', 'Pt', 'Pd', 'Ir', 'Rh', 'Os', 'Ru']);
const WEAK_METAL = new Set(['Ag', 'Hg']);
const SUBSCRIPT = '₀₁₂₃₄₅₆₇₈₉';

export function bondType(dEN: number): Bond {
  return dEN > 1.7 ? 'ionic' : dEN >= 0.4 ? 'polar' : 'covalent';
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
const sub = (n: number) => (n === 1 ? '' : String(n).split('').map((d) => SUBSCRIPT[+d]).join(''));

/** Atomisierungsenthalpie (kJ/mol): Tabelle, sonst Trouton-Näherung aus dem Siedepunkt */
export function atomization(e: PElement): number {
  return ATOMIZE[e.sym] ?? (e.boilC != null ? Math.max(30, 0.095 * (e.boilC + 273.15)) : 200);
}
/** Energie, die das Aufbrechen des Elements kostet: Dissoziationsenergie bei zweiatomigen Gasen, sonst Atomisierung */
function breakEnergy(e: PElement) { return DISSOC[e.sym] ?? atomization(e); }

function chargeOf(e: PElement, anion: boolean): number {
  if (anion) { const neg = e.ox.filter((x) => x < 0); return neg.length ? -Math.min(...neg) : 0; }
  // 3d-Metalle: Stufen über +4 (Mn₂O₇, CrO₃) sind instabil – dort gilt die erste Stufe ≤ +4
  const pos = e.ox.filter((x) => x > 0);
  if (e.block === 'd' && e.period === 4) return pos.find((x) => x <= 4) ?? pos[0] ?? 0;
  if (e.kind === 'post' && e.period === 6 && pos.length > 1) return pos[1]; // Inertpaar-Effekt: Tl⁺, Pb²⁺, Bi³⁺
  return pos[0] ?? 0;
}

function classOf(cat: PElement, an: PElement): Cls {
  if (!cat.metal && cat.kind !== 'metalloid') return 'molecular';
  const s = an.sym;
  if (s === 'O') return 'oxide';
  if (an.kind === 'halogen') return 'halide';
  if (s === 'H') return 'hydride';
  if (s === 'S' || s === 'Se' || s === 'Te') return 'sulfide';
  if (s === 'N' || s === 'P' || s === 'As' || s === 'Sb') return 'nitride';
  return 'carbide';
}

/** Reaktion zweier Elemente (Symbole). `solid`: ein Reaktionspartner ist fest (Tammann-Grenze). null: keine exotherme Verbindung. */
export function reaction(symA: string, symB: string, solid = true): Reaction | null {
  const A = BY_SYM.get(symA), B = BY_SYM.get(symB);
  if (!A || !B || A === B || A.en == null || B.en == null || A.kind === 'noble' || B.kind === 'noble') return null;
  const [cat, an] = A.en <= B.en ? [A, B] : [B, A];
  const c = chargeOf(cat, false), a = chargeOf(an, true);
  if (!c || !a) return null;
  if (cat.sym === 'N' || (an.sym === 'N' && !cat.metal && cat.kind !== 'metalloid' && cat.sym !== 'H')) return null; // Stickstoffverbindungen mit Nichtmetallen sind endotherm
  if (NOBLE_METAL.has(cat.sym) && (an.sym === 'O' || an.sym === 'S' || an.sym === 'N')) return null;
  const g = gcd(c, a), nCat = a / g, nAn = c / g;
  const dEN = Math.abs(A.en - B.en);
  const bonds = nAn * a;
  let f = (cat.kind === 'transition' || cat.kind === 'post') && cat.period >= 4 ? 0.5 : 1;
  if (WEAK_METAL.has(cat.sym)) f = 0.2;
  if (an.sym === 'N' || cat.sym === 'N') f *= 0.25;
  const eff = dEN <= 1.9 ? dEN : 1.9 + 0.3 * (dEN - 1.9); // Ionengitter gewinnen jenseits ΔEN 1,9 nur noch langsam an Bindungsenergie
  const dH = -bonds * 96.485 * eff * eff * f;
  if (dH >= -1) return null;
  const ea = Math.min(400, Math.max(0, 0.25 * (breakEnergy(cat) + breakEnergy(an)) - 0.15 * -dH));
  let tact = (ea * 1000) / (R * 25) - 273.15;
  if (solid) {
    const s = [cat, an].filter((e) => e.metal && e.phase20 === 'solid' && e.meltC != null);
    if (s.length) tact = Math.max(tact, 0.4 * (Math.min(...s.map((e) => e.meltC!)) + 273.15) - 273.15);
  }
  const hFirst = cat.sym === 'H' && ['C', 'N', 'P', 'As', 'Si', 'B'].includes(an.sym); // Schreibweise NH₃, CH₄ statt H₃N, H₄C
  const molMass = nCat * cat.mass + nAn * an.mass;
  return { cation: cat, anion: an, c, a, nCat, nAn, formula: hFirst ? an.sym + sub(nAn) + cat.sym + sub(nCat) : cat.sym + sub(nCat) + an.sym + sub(nAn), bond: bondType(dEN), dEN, dH, ea, tact, cls: classOf(cat, an), molMass };
}

/** Verbindungsklasse und Kation eines Paares ohne Energierechnung (für Reaktionen aus knownreactions.ts, die das Modell nicht kennt, z. B. XeF₄) */
export function pairClass(symA: string, symB: string): { cls: Cls; cation: PElement } | null {
  const A = BY_SYM.get(symA), B = BY_SYM.get(symB);
  if (!A || !B) return null;
  const [cat, an] = (A.en ?? 99) <= (B.en ?? 99) ? [A, B] : [B, A];
  return { cls: classOf(cat, an), cation: cat };
}
