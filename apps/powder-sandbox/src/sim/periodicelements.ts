/** Elemente des Periodensystems als Spielstoffe: Reinstoffe, die es schon gibt, behalten ihre abgestimmten Werte (ELEMENT_KEY);
 *  für alle übrigen entsteht aus periodic.ts ein ElementDef. Neue Stoffe stehen am Ende der Liste, damit alte IDs und Spielstände gültig bleiben. */
import type { ElementDef, State } from './elements';
import { PERIODIC, PElement } from './periodic';

/** Symbol → Schlüssel des vorhandenen Stoffs (nur Reinstoffe, keine Legierungen oder Gemische) */
export const ELEMENT_KEY: Record<string, string> = {
  H: 'HYDR', He: 'HELI', Li: 'LITH', B: 'BORN', C: 'GRPH', N: 'NITG', O: 'OXYG', Ne: 'NEON', Na: 'SODM', Mg: 'MGNS', Al: 'ALUM', Si: 'SILI',
  P: 'PHOS', S: 'SULF', Cl: 'CHLR', Ar: 'ARGN', Ti: 'TITN', Fe: 'METL', Cu: 'WIRE', Zn: 'ZINC', Ag: 'SLVR', Sn: 'TIN', Au: 'GOLD', Hg: 'MERC',
  Pb: 'LEAD', W: 'TUNG', Cd: 'CADM', U: 'URAN', Pu: 'PLUT', Th: 'THOR', Po: 'POLO', Rn: 'RADN',
};

const r1 = (x: number) => (x >= 100 ? Math.round(x) : x >= 10 ? Math.round(x * 10) / 10 : Math.round(x * 100) / 100);

/** Zerfallswahrscheinlichkeit je Bild aus der Halbwertszeit (logarithmisch: je 4 Größenordnungen kürzer ein Faktor 10 schneller, Obergrenze 0,01) */
export function decayFromHalfLife(sec: number): number {
  const lg = Math.log10(sec);
  return Math.max(0.00005, Math.min(0.01, 0.00005 * Math.pow(10, (17.6 - lg) / 4)));
}

function stateOf(p: PElement): State {
  if (p.phase20 === 'gas') return 'gas';
  if (p.phase20 === 'liquid') return 'liquid';
  return 'powder'; // alle Feststoffe des Periodensystems sind Pulver (Metalle wie Nichtmetalle)
}

export function periodicElements(taken: string[]): ElementDef[] {
  const used = new Set(taken);
  const out: ElementDef[] = [];
  for (const p of PERIODIC) {
    if (ELEMENT_KEY[p.sym]) continue;
    // vierstelliger Schlüssel: erste vier Buchstaben des Namens, bei Kollision Symbol + Rest des Namens
    let key = p.name.slice(0, 4).toUpperCase();
    if (used.has(key)) key = (p.sym + p.name.slice(1)).slice(0, 4).toUpperCase();
    for (let i = 0; used.has(key); i++) key = (p.sym.toUpperCase() + 'XYZW'[i % 4] + i).slice(0, 4);
    used.add(key);
    const st = stateOf(p);
    // Schmelz-/Siedepunkt fehlen bei den schwersten Elementen: grobe Platzhalter, in der Beschreibung als geschätzt gekennzeichnet
    const estT = p.meltC == null || p.boilC == null;
    const melt = p.meltC ?? (p.boilC != null ? Math.max(20, p.boilC - 1500) : 1000);
    // Sublimierende Stoffe (Schmelz- gleich Siedepunkt, z. B. Arsen) bekommen einen Siedepunkt knapp darüber
    const boil = p.boilC != null && p.boilC > melt ? p.boilC : melt + (p.boilC != null ? 50 : 1500);
    const def: ElementDef = {
      key, name: p.name,
      desc: `${p.sym} · Z ${p.z} · ${r1(st === 'gas' ? p.rho[2] : st === 'liquid' ? p.rho[1] : p.rho[0])} kg/m³ · ${p.valence} valence electrons${p.en != null ? ` · EN ${p.en}` : ''}${p.radioactive ? ' · radioactive' : ''}${estT ? ' · melting/boiling point estimated' : ''}`,
      cat: 'element', state: st, color: p.color.map((c) => Math.max(40, c)) as [number, number, number], temp: 22,
      rho: [r1(p.rho[0]), r1(p.rho[1]), r1(p.rho[2])], k: [r1(p.k[0]), r1(p.k[1]), r1(p.k[2])],
      melt: r1(melt), boil: r1(boil),
    };
    if (p.metal) def.conductor = true;
    if (p.radioactive && p.halfLife != null) { def.decay = decayFromHalfLife(p.halfLife); def.selfHeat = Math.min(0.6, def.decay * 200); }
    out.push(def);
  }
  return out;
}
