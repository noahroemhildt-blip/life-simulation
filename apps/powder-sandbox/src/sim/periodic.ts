/** Periodensystem: alle 118 Elemente mit Messwerten (periodicdata.ts) und daraus abgeleiteten Feldern.
 *  Gemessene Werte gehen vor; was fehlt, wird aus Formeln oder Faustregeln gefüllt und in `est` benannt. */
import { PRAW, PRaw } from './periodicdata';

export type Kind = 'alkali' | 'alkaline' | 'transition' | 'post' | 'metalloid' | 'nonmetal' | 'halogen' | 'noble' | 'lanthanide' | 'actinide';
/** Werte je Zustand: [fest, flüssig, gasförmig] */
export type Tri3 = [number, number, number];

export interface PElement {
  z: number; sym: string; name: string;
  /** Atommasse in u */
  mass: number;
  group: number | null; period: number; block: 's' | 'p' | 'd' | 'f';
  kind: Kind;
  metal: boolean;
  /** Zustand bei 20 °C, aus Schmelz- und Siedepunkt */
  phase20: 'solid' | 'liquid' | 'gas';
  color: [number, number, number];
  /** Elektronenkonfiguration (Kurzform) */
  cfg: string;
  /** Valenzelektronen: äußere s/p-Elektronen; d-/f-Block: s plus nicht gefüllte d (bzw. d und f) */
  valence: number;
  /** übliche Oxidationsstufen (grobe Regel, siehe oxidationStates) */
  ox: number[];
  /** Elektronegativität nach Pauling (null: unbekannt, z. B. leichte Edelgase) */
  en: number | null;
  /** Elektronenaffinität in kJ/mol */
  ea: number | null;
  /** erste Ionisierungsenergie in kJ/mol */
  ie1: number | null;
  /** Kovalenz- und van-der-Waals-Radius in pm */
  rCov: number | null; rVdw: number | null;
  /** Schmelz- und Siedepunkt in °C (null: unbekannt) */
  meltC: number | null; boilC: number | null;
  /** Dichte in kg/m³: fest, flüssig, gas (Gase auf 20 °C, 1 atm umgerechnet; nicht gemessene Zustände geschätzt, siehe est) */
  rho: Tri3;
  /** Wärmeleitfähigkeit in W/(m·K): fest, flüssig, gas */
  k: Tri3;
  /** spezifische Wärmekapazität in J/(kg·K) */
  cp: number;
  /** Halbwertszeit des langlebigsten Isotops in s (null: stabil oder praktisch stabil) */
  halfLife: number | null;
  radioactive: boolean;
  /** Namen der Felder, die geschätzt statt gemessen sind */
  est: string[];
}

const R = 8.314462618, NA = 6.02214076e23, YEAR = 3.15576e7, DAY = 86400;
const T20 = 293.15, P0 = 101325;
const DIATOMIC = new Set(['H', 'N', 'O', 'F', 'Cl', 'Br', 'I']);

/** Halbwertszeit des langlebigsten Isotops in Sekunden. Quelle: NUBASE2020 (Kondev u. a., Chin. Phys. C 45, 030001) bzw. Wikipedia-Isotopentabellen,
 *  geprüft in tests/checks/halbwertszeiten.cjs. Ab Z 104 sind nur wenige Atome gemessen: Werte auf etwa einen Faktor 2 unsicher. */
const HALF_LIFE: Record<number, number> = {
  43: 4.21e6 * YEAR /* Tc-97 */, 61: 17.7 * YEAR /* Pm-145 */, 84: 124 * YEAR /* Po-209 */, 85: 8.1 * 3600 /* At-210 */, 86: 3.82 * DAY /* Rn-222 */,
  87: 22.0 * 60 /* Fr-223 */, 88: 1600 * YEAR /* Ra-226 */, 89: 21.77 * YEAR /* Ac-227 */, 90: 1.405e10 * YEAR /* Th-232 */, 91: 32760 * YEAR /* Pa-231 */,
  92: 4.468e9 * YEAR /* U-238 */, 93: 2.144e6 * YEAR /* Np-237 */, 94: 8.13e7 * YEAR /* Pu-244 */, 95: 7370 * YEAR /* Am-243 */, 96: 1.56e7 * YEAR /* Cm-247 */,
  97: 1380 * YEAR /* Bk-247 */, 98: 898 * YEAR /* Cf-251 */, 99: 471.7 * DAY /* Es-252 */, 100: 100.5 * DAY /* Fm-257 */, 101: 51.5 * DAY /* Md-258 */,
  102: 58 * 60 /* No-259 */, 103: 11 * 3600 /* Lr-266 */,
  // superschwere Elemente (wenige Atome gemessen)
  104: 1.3 * 3600 /* Rf-267 */, 105: 16 * 3600 /* Db-268 */, 106: 14 * 60 /* Sg-269 */, 107: 2.4 * 60 /* Bh-270 */, 108: 16 /* Hs-269 */, 109: 4.5 /* Mt-278 */,
  110: 14 /* Ds-281 */, 111: 100 /* Rg-282 */, 112: 30 /* Cn-285 */, 113: 9.5 /* Nh-286 */, 114: 1.9 /* Fl-289 */, 115: 0.65 /* Mc-290 */,
  116: 0.06 /* Lv-293 */, 117: 0.05 /* Ts-294 */, 118: 0.0007 /* Og-294 */,
};

function kindOf(r: PRaw): Kind {
  const c = r.cat;
  if (c.includes('alkali metal')) return 'alkali';
  if (c.includes('alkaline earth')) return 'alkaline';
  if (c.includes('noble gas')) return 'noble';
  if (c.includes('lanthanide')) return 'lanthanide';
  if (c.includes('actinide')) return 'actinide';
  if (c.includes('metalloid')) return 'metalloid';
  if (c.includes('post-transition')) return 'post';
  if (c.includes('transition')) return 'transition';
  return r.group === 17 ? 'halogen' : 'nonmetal';
}

interface Sub { n: number; l: string; e: number }
function subshells(cfg: string): Sub[] {
  const out: Sub[] = [];
  for (const m of cfg.matchAll(/(\d)([spdf])(\d+)/g)) out.push({ n: +m[1], l: m[2], e: +m[3] });
  return out;
}

/** Valenzelektronen aus der Konfiguration (Regel siehe PElement.valence) */
export function valenceElectrons(block: string, cfg: string, kind: Kind): number {
  const sh = subshells(cfg);
  if (kind === 'lanthanide') return 3;
  if (block === 's' || block === 'p') {
    const nmax = Math.max(...sh.filter((x) => x.l === 's' || x.l === 'p').map((x) => x.n));
    return sh.filter((x) => x.n === nmax && (x.l === 's' || x.l === 'p')).reduce((a, x) => a + x.e, 0);
  }
  const nmax = Math.max(...sh.filter((x) => x.l === 's').map((x) => x.n));
  const s = sh.filter((x) => x.l === 's' && x.n === nmax).reduce((a, x) => a + x.e, 0);
  const d = sh.filter((x) => x.l === 'd' && x.n === nmax - 1 && x.e < 10).reduce((a, x) => a + x.e, 0);
  if (block === 'd') return s + d;
  const dd = sh.filter((x) => x.l === 'd' && x.n === nmax - 1).reduce((a, x) => a + x.e, 0);
  const f = sh.filter((x) => x.l === 'f' && x.n === nmax - 2 && x.e < 14).reduce((a, x) => a + x.e, 0);
  return s + dd + f;
}

/** Übliche Oxidationsstufen: Hauptgruppen aus der Valenzregel (v, v−2, … und −(8−v)), Nebengruppen und f-Block aus kleinen Tabellen */
export function oxidationStates(r: PRaw, kind: Kind, valence: number): number[] {
  const sym = r.sym;
  if (sym === 'F') return [-1];
  if (sym === 'O') return [-2, -1];
  if (sym === 'H') return [-1, 1];
  const g = r.group ?? 0;
  if (kind === 'alkali') return [1];
  if (kind === 'alkaline') return [2];
  if (kind === 'noble') return sym === 'He' || sym === 'Ne' || sym === 'Ar' ? [0] : sym === 'Kr' ? [0, 2] : [0, 2, 4, 6, 8];
  if (kind === 'lanthanide') return sym === 'Ce' ? [3, 4] : sym === 'Eu' || sym === 'Yb' || sym === 'Sm' ? [2, 3] : [3];
  if (kind === 'actinide') {
    const t: Record<string, number[]> = { Ac: [3], Th: [4], Pa: [5, 4], U: [6, 4, 3, 5], Np: [5, 4, 6, 3], Pu: [4, 3, 6, 5], Am: [3, 4, 5, 6], Cm: [3, 4] };
    return t[sym] ?? [3];
  }
  if (r.block === 'd') {
    if (g === 3) return [3];
    if (g === 11) return sym === 'Cu' ? [2, 1] : sym === 'Ag' ? [1] : [3, 1];
    if (g === 12) return sym === 'Hg' ? [2, 1] : [2];
    const byGroup: Record<number, number[]> = { 4: [4, 3], 5: [5, 4], 6: [6, 3], 7: [7, 4, 2], 8: r.period >= 5 ? [8, 4, 3] : [3, 2], 9: [3, 2], 10: r.period >= 5 ? [2, 4] : [2] };
    return byGroup[g] ?? [2];
  }
  // p-Block
  const metal = kind === 'post' || ((kind === 'metalloid') && g === 13);
  if (metal) return r.period <= 3 ? [valence] : [valence, valence - 2];
  const pos: number[] = [];
  for (let v = valence; v >= 1; v -= 2) pos.push(v);
  if (valence >= 4) pos.push(-(8 - valence));
  return pos;
}

/** Zustand bei 20 °C aus Schmelz- und Siedepunkt (K); ohne Messwerte gilt die Angabe der Quelle */
function phaseAt20(r: PRaw): 'solid' | 'liquid' | 'gas' {
  if (r.melt != null && r.boil != null) return T20 < r.melt ? 'solid' : T20 < r.boil ? 'liquid' : 'gas';
  return r.phase === 'Gas' ? 'gas' : r.phase === 'Liquid' ? 'liquid' : 'solid';
}

const PACK_LIQUID = 0.6, PACK_METAL = 0.68;
/** Dichte aus Atomvolumen: ρ = Packungsdichte · M / (N_A · 4/3 π r³) in kg/m³ */
function rhoFromRadius(M: number, rpm: number, pack: number): number {
  const v = (4 / 3) * Math.PI * Math.pow(rpm * 1e-12, 3) * NA * 1000; // m³ je kmol
  return (pack * M) / v;
}

/** Wärmeleitfähigkeit fest (W/(m·K)) als grobe Faustregel je Gruppe – gemessene Werte gibt es in der Quelle nicht */
const K_SOLID: Record<Kind, number> = { alkali: 80, alkaline: 150, transition: 60, post: 40, metalloid: 30, nonmetal: 5, halogen: 0.2, noble: 0.05, lanthanide: 15, actinide: 15 };

const SORTED = [...PRAW].sort((a, b) => a.z - b.z);

function build(r: PRaw): PElement {
  const est: string[] = [];
  const kind = kindOf(r);
  const metal = kind === 'alkali' || kind === 'alkaline' || kind === 'transition' || kind === 'post' || kind === 'lanthanide' || kind === 'actinide';
  const block = r.block as PElement['block'];
  const phase20 = phaseAt20(r);
  const valence = valenceElectrons(block, r.cfg, kind);
  const mEff = DIATOMIC.has(r.sym) ? r.mass * 2 : r.mass;
  const rad = r.rVdw ?? (r.rCov != null ? r.rCov * 1.4 : null);

  // Dichte je Zustand
  let dens = r.dens;
  if (dens == null) {
    // Dichte unbekannt: gleiches Atomvolumen wie das Element darüber in der Gruppe
    const above = SORTED.find((e) => e.group === r.group && e.period === r.period - 1 && e.dens != null);
    if (above && above.dens != null) dens = (above.dens * r.mass) / above.mass; else dens = rad != null ? rhoFromRadius(r.mass, rad, PACK_METAL) : 5000;
    est.push('rho');
  }
  const gasIdeal = (P0 * mEff) / (1000 * R * T20) * 1; // kg/m³ aus p·M/(R·T), M in kg/mol → (P·M[g/mol]/1000)/(R·T)
  let rs: number, rl: number, rg: number;
  if (phase20 === 'gas') {
    rg = (dens * 273.15) / T20; rl = rad != null ? rhoFromRadius(r.mass, rad, PACK_LIQUID) : dens * 700; rs = rl * 1.1; est.push('rho(fl,fest)');
  } else if (phase20 === 'liquid') {
    rl = dens; rs = rl * (metal ? 1.05 : 1.2); rg = gasIdeal; est.push('rho(fest,gas)');
  } else {
    rs = dens; rl = rs * (metal ? 0.95 : 0.9); rg = gasIdeal; est.push('rho(fl,gas)');
  }

  // Wärmeleitfähigkeit
  const ks = K_SOLID[kind];
  const kg = Math.max(0.01, Math.min(0.2, 0.026 * Math.sqrt(29 / mEff))); // kinetische Gastheorie, grob
  const k: Tri3 = [ks, metal ? ks * 0.5 : Math.max(0.05, ks * 0.3), kg];
  est.push('k');

  // Wärmekapazität: molare Messwerte, sonst Dulong-Petit (3R)
  const cpMolar = r.cm ?? 3 * R;
  if (r.cm == null) est.push('cp');
  const cp = (cpMolar / r.mass) * 1000;

  const hl = HALF_LIFE[r.z] ?? null;
  if (r.z >= 104) est.push('halfLife'); // wenige Atome gemessen
  const ox = oxidationStates(r, kind, valence); est.push('ox');
  if (r.en == null) est.push('en(unbekannt)');

  const hex = r.cpk ?? 'b0b0b0';
  return {
    z: r.z, sym: r.sym, name: r.name, mass: r.mass, group: r.group, period: r.period, block, kind, metal, phase20,
    color: [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)],
    cfg: r.cfg, valence, ox, en: r.en, ea: r.ea, ie1: r.ie1, rCov: r.rCov, rVdw: r.rVdw,
    meltC: r.melt != null ? r.melt - 273.15 : null, boilC: r.boil != null ? r.boil - 273.15 : null,
    rho: [rs, rl, rg], k, cp, halfLife: hl, radioactive: hl != null, est,
  };
}

export const PERIODIC: PElement[] = SORTED.map(build);
export const BY_Z = new Map<number, PElement>(PERIODIC.map((e) => [e.z, e]));
export const BY_SYM = new Map<string, PElement>(PERIODIC.map((e) => [e.sym, e]));
export const PERIODIC_SOURCE = 'Periodic-Table-JSON (Bowserinator), CC BY-SA 3.0, Daten aus Wikipedia';
