// Periodensystem: Vollständigkeit, Plausibilität der Daten und abgeleiteten Felder, Vergleich mit den bereits vorhandenen Reinstoffen
const dir = process.argv[2]; const P = require(dir + '/periodic.js'); const { ELEMENTS } = require(dir + '/elements.js');
const ok = (n, c) => console.log((c ? 'OK  ' : 'FEHLER ') + n);
const E = P.PERIODIC;
ok('118 Elemente, Ordnungszahlen 1..118 lückenlos', E.length === 118 && E.every((e, i) => e.z === i + 1));
ok('Symbole eindeutig', new Set(E.map((e) => e.sym)).size === 118);
ok('Quelle benannt (CC BY-SA)', /CC BY-SA/.test(P.PERIODIC_SOURCE));
const bad = E.filter((e) => e.meltC != null && e.boilC != null && e.meltC > e.boilC + 1e-6);
ok('Schmelzpunkt ≤ Siedepunkt überall (' + bad.map((e) => e.sym).join(',') + ')', bad.length === 0);
ok('alle Dichten, Massen, Wärmekapazitäten > 0', E.every((e) => e.rho.every((x) => x > 0) && e.mass > 0 && e.cp > 0 && e.k.every((x) => x > 0)));
const V = (s) => P.BY_SYM.get(s).valence;
const vals = { H: 1, He: 2, Li: 1, C: 4, N: 5, O: 6, F: 7, Ne: 8, Na: 1, Al: 3, Si: 4, P: 5, S: 6, Cl: 7, Ar: 8, Ca: 2, Ga: 3, Br: 7, Xe: 8, Zn: 2, Cu: 1, Au: 1, U: 6, La: 3 };
const wrongV = Object.entries(vals).filter(([s, v]) => V(s) !== v);
ok('Valenzelektronen bekannter Elemente (' + wrongV.map(([s, v]) => s + ':' + V(s) + '≠' + v).join(' ') + ')', wrongV.length === 0);
ok('Hauptgruppen: 1..8 Valenzelektronen', E.filter((e) => e.block === 's' || e.block === 'p').every((e) => e.valence >= 1 && e.valence <= 8));
const has = (s, ...o) => o.every((x) => P.BY_SYM.get(s).ox.includes(x));
ok('Oxidationsstufen: Na +1, Cl −1 und +7, O −2, Fe +2 und +3, U +6, C ±4, Xe +8, Mg +2, Al +3', has('Na', 1) && has('Cl', -1, 7) && has('O', -2) && has('Fe', 2, 3) && has('U', 6) && has('C', 4, -4) && has('Xe', 8) && has('Mg', 2) && has('Al', 3));
const ens = E.filter((e) => e.en != null);
ok('Fluor hat die höchste Elektronegativität (' + P.BY_SYM.get('F').en + ')', ens.every((e) => e.en <= P.BY_SYM.get('F').en));
ok('Metalle gegenüber Nichtmetallen: Na EN < Cl EN, ΔEN > 2', P.BY_SYM.get('Cl').en - P.BY_SYM.get('Na').en > 2);
const ph = (s) => P.BY_SYM.get(s).phase20;
ok('Zustand bei 20 °C: Hg und Br flüssig; H, N, O, Cl, Ne gasförmig; Fe, C, S, Cs fest', ph('Hg') === 'liquid' && ph('Br') === 'liquid' && ['H', 'N', 'O', 'Cl', 'Ne'].every((s) => ph(s) === 'gas') && ['Fe', 'C', 'S', 'Cs'].every((s) => ph(s) === 'solid'));
const near = (a, b, t) => Math.abs(a - b) <= t * b;
ok('Dichten: Fe 7874 · Au ≈ 19300 · Hg flüssig ≈ 13534 kg/m³', near(P.BY_SYM.get('Fe').rho[0], 7874, 0.01) && near(P.BY_SYM.get('Au').rho[0], 19300, 0.02) && near(P.BY_SYM.get('Hg').rho[1], 13534, 0.01));
ok('Gasdichte bei 20 °C: O₂ ≈ 1,33 kg/m³ (Messwert 1,429 bei 0 °C umgerechnet), Ar ≈ 1,66', near(P.BY_SYM.get('O').rho[2], 1.331, 0.01) && near(P.BY_SYM.get('Ar').rho[2], 1.66, 0.02));
ok('Flüssigdichte aus dem Atomvolumen (Gase): Ar ≈ 1400, O ≈ 1140, N ≈ 810 kg/m³ innerhalb ±35 %', near(P.BY_SYM.get('Ar').rho[1], 1396, 0.35) && near(P.BY_SYM.get('O').rho[1], 1141, 0.35) && near(P.BY_SYM.get('N').rho[1], 808, 0.35));
ok('Radioaktiv: U, Pu, Rn ja · Fe, Au nein · Halbwertszeit U-238 ≈ 4,5 Mrd. Jahre', P.BY_SYM.get('U').radioactive && P.BY_SYM.get('Pu').radioactive && P.BY_SYM.get('Rn').radioactive && !P.BY_SYM.get('Fe').radioactive && !P.BY_SYM.get('Au').radioactive && near(P.BY_SYM.get('U').halfLife, 4.468e9 * 3.15576e7, 0.01));
ok('Geschätzte Felder sind benannt (est nie leer bei Elementen ohne Messwerte)', E.filter((e) => e.rho.some(isNaN)).length === 0 && P.BY_SYM.get('Og').est.includes('halfLife'));

// Vergleich mit den schon vorhandenen Reinstoffen: gemessene Dichte der Quelle gegen die Dichte im Spiel
const map = { HYDR: 'H', HELI: 'He', LITH: 'Li', BORN: 'B', GRPH: 'C', NITG: 'N', OXYG: 'O', NEON: 'Ne', SODM: 'Na', MGNS: 'Mg', ALUM: 'Al', SILI: 'Si', PHOS: 'P', SULF: 'S', CHLR: 'Cl', ARGN: 'Ar', TITN: 'Ti', METL: 'Fe', WIRE: 'Cu', ZINC: 'Zn', SLVR: 'Ag', TIN: 'Sn', GOLD: 'Au', MERC: 'Hg', LEAD: 'Pb', TUNG: 'W', CADM: 'Cd', URAN: 'U', PLUT: 'Pu', THOR: 'Th', POLO: 'Po', RADN: 'Rn' };
let n = 0, dev = [];
for (const [key, sym] of Object.entries(map)) {
  const el = ELEMENTS.find((e) => e.key === key); if (!el || !el.rho) continue; n++;
  const p = P.BY_SYM.get(sym); const st = p.phase20 === 'solid' ? 0 : p.phase20 === 'liquid' ? 1 : 2; const a = el.rho[st], b = p.rho[st];
  if (a && Math.abs(a - b) / b > 0.2) dev.push(key + ' ' + a + ' vs ' + Math.round(b * 100) / 100);
}
console.log('Vergleich Spiel/Quelle: ' + n + ' Reinstoffe, Dichte-Abweichung >20 %: ' + (dev.join(' · ') || 'keine'));
ok('vorhandene Reinstoffe weichen in der Dichte höchstens bei wenigen Stoffen um >20 % ab', dev.length <= 4);
