/** Eigene Spielstoffe je Verbindung des Valenzmodells (valence.ts): statt fester Klassenwerte bekommt jedes Elementpaar
 *  Dichte, Schmelz- und Siedepunkt, Zustand und Farbe aus Faustregeln. Reines Datenmodul ohne Motor.
 *
 *  - Dichte: Molmasse / Summe der Atomvolumina der Elemente (fest), mal Packungsfaktor (ionisch 0,7, polar 0,85, kovalent 1).
 *  - Schmelzpunkt fester Verbindungen: 350 K + 300 K · min(c·a, 4) · ΔEN (Gitterenergie wächst mit Ladungen und Ionencharakter);
 *    Nitride und Carbide (Netzwerk, z. B. SiC, TiN) +1200 K. Siedepunkt: 1,55 · Schmelzpunkt.
 *  - Molekülverbindungen (Nichtmetall + Nichtmetall): Siedepunkt 120 K + 0,9 K·mol/g · Molmasse + 50 K · ΔEN, Schmelzpunkt 0,6 · Siedepunkt.
 *  Werte sind grob (Vorzeichen und Größenordnung stimmen, siehe tests/checks/verbindungen.cjs). */
import type { ElementDef, State } from './elements';
import { PERIODIC, PElement } from './periodic';
import { reaction, Cls, Reaction } from './valence';

/** Bekannte Verbindungen behalten ihren abgestimmten Stoff */
export const KNOWN_PRODUCT: Record<string, string> = { 'Na+Cl': 'SALT', 'H+O': 'WATR', 'C+O': 'CO2', 'Fe+O': 'RUST', 'H+N': 'AMMO', 'Si+O': 'SAND' };

/** Schlüssel des Spielstoffs einer Verbindung (Kation + Anion) */
export const compoundKey = (cat: string, an: string) => `X_${cat}_${an}`;

const CLASS_NAME: Record<Cls, string> = { oxide: 'oxide', halide: 'halide', sulfide: 'sulfide', nitride: 'nitride', hydride: 'hydride', carbide: 'carbide', molecular: 'molecular compound' };
const CLASS_COLOR: Record<Cls, [number, number, number]> = {
  oxide: [176, 166, 150], halide: [226, 226, 216], sulfide: [112, 100, 70], nitride: [96, 102, 116], hydride: [200, 200, 214], carbide: [70, 76, 82], molecular: [194, 204, 188],
};
const CLASS_K: Record<Cls, [number, number, number]> = {
  oxide: [5, 2, 0.03], halide: [6, 0.5, 0.02], sulfide: [8, 2, 0.03], nitride: [20, 5, 0.03], hydride: [3, 1, 0.03], carbide: [25, 8, 0.03], molecular: [0.6, 0.1, 0.015],
};

const r1 = (x: number) => (x >= 100 ? Math.round(x) : x >= 10 ? Math.round(x * 10) / 10 : Math.round(x * 100) / 100);
const atomVol = (e: PElement) => e.mass / Math.max(200, e.rho[0]) * 1000; // cm³/mol

/** Stoffwerte einer Verbindung (Temperaturen in °C, Dichten in kg/m³) */
export function compoundProps(r: Reaction) {
  const { cation: cat, anion: an, nCat, nAn, c, a, dEN, cls, molMass } = r;
  const pack = r.bond === 'ionic' ? 0.7 : r.bond === 'polar' ? 0.85 : 1;
  const vm = (nCat * atomVol(cat) + nAn * atomVol(an)) * pack;
  const rhoS = Math.min(12000, Math.max(600, (molMass / vm) * 1000));
  let meltK: number, boilK: number;
  if (cls === 'molecular') {
    boilK = 120 + 0.9 * molMass + 50 * dEN;
    meltK = 0.6 * boilK;
  } else {
    meltK = Math.min(3300, Math.max(500, 350 + 300 * Math.min(c * a, 4) * dEN + (cls === 'nitride' || cls === 'carbide' ? 1200 : 0)));
    boilK = Math.min(5500, meltK * 1.55);
  }
  const melt = meltK - 273.15, boil = boilK - 273.15;
  const state: State = cls !== 'molecular' ? 'powder' : boil < 20 ? 'gas' : melt < 20 ? 'liquid' : 'powder';
  return { rho: [rhoS, rhoS * 0.85, (molMass / 24.06)] as [number, number, number], melt, boil, state, hvap: 0.088 * boilK };
}

function defOf(r: Reaction): ElementDef {
  const p = compoundProps(r);
  const ph = p.state === 'gas' ? 2 : p.state === 'liquid' ? 1 : 0;
  const cc = CLASS_COLOR[r.cls];
  const color = cc.map((v, i) => Math.round(v * 0.55 + Math.max(40, r.cation.color[i]) * 0.45)) as [number, number, number];
  return {
    key: compoundKey(r.cation.sym, r.anion.sym), name: r.formula,
    desc: `${r.formula} · ${CLASS_NAME[r.cls]} (valence model) · ${r1(p.rho[ph])} kg/m³ · melts at ${Math.round(p.melt)} °C · boils at ${Math.round(p.boil)} °C · values estimated`,
    cat: p.state === 'gas' ? 'gas' : p.state === 'liquid' ? 'liquid' : 'powder', state: p.state, color, temp: 22,
    rho: [r1(p.rho[0]), r1(p.rho[1]), r1(p.rho[2])], k: CLASS_K[r.cls], melt: r1(p.melt), boil: r1(Math.max(p.boil, p.melt + 20)), hvap: r1(p.hvap), hidden: true,
  };
}

/** Alle Verbindungen, die das Valenzmodell bilden kann und die noch keinen eigenen Stoff haben */
export function compoundElements(): ElementDef[] {
  const out: ElementDef[] = [];
  for (let i = 0; i < PERIODIC.length; i++) for (let j = i + 1; j < PERIODIC.length; j++) {
    const r = reaction(PERIODIC[i].sym, PERIODIC[j].sym, false);
    if (!r || KNOWN_PRODUCT[r.cation.sym + '+' + r.anion.sym]) continue;
    out.push(defOf(r));
  }
  return out;
}
