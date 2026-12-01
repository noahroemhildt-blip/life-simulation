// Reaktionsmodell nach Valenzelektronen: Formeln, Bindungsart, Reaktionswärme gegen Messwerte, Zündtemperaturen
const dir = process.argv[2]; const V = require(dir + '/valence.js');
const ok = (n, c) => console.log((c ? 'OK  ' : 'FEHLER ') + n);
const r = (a, b) => V.reaction(a, b);
// Formeln aus Oxidationsstufen und Oktettregel
const forms = [['Na', 'Cl', 'NaCl'], ['Mg', 'O', 'MgO'], ['Fe', 'O', 'Fe₂O₃'], ['H', 'O', 'H₂O'], ['C', 'O', 'CO₂'], ['Al', 'O', 'Al₂O₃'], ['Na', 'O', 'Na₂O'], ['Mg', 'Cl', 'MgCl₂'], ['N', 'H', 'NH₃'], ['C', 'H', 'CH₄'], ['Ca', 'F', 'CaF₂'], ['Al', 'Cl', 'AlCl₃'], ['H', 'Cl', 'HCl'], ['Si', 'O', 'SiO₂']];
for (const [a, b, f] of forms) ok(`Formel ${a}+${b} = ${f} (${r(a, b)?.formula})`, r(a, b)?.formula === f && r(b, a)?.formula === f);
// Bindungsart nach ΔEN
ok('Bindungsart: NaCl ionisch, H₂O polar, CH₄ kovalent (C–H ΔEN 0,35), HCl polar', r('Na', 'Cl').bond === 'ionic' && r('H', 'O').bond === 'polar' && r('C', 'H').bond === 'covalent' && r('H', 'Cl').bond === 'polar');
// Bildungsenthalpien in kJ/mol (Messwerte), Toleranz ±50 %, immer richtiges Vorzeichen
const dHf = { 'Na+Cl': -411, 'Mg+O': -602, 'Fe+O': -824, 'H+O': -286, 'C+O': -394, 'H+Cl': -92, 'Al+O': -1676, 'Ca+O': -635, 'K+Cl': -437, 'Zn+O': -348, 'Si+O': -910, 'N+H': -46, 'Mg+Cl': -641, 'Ca+Cl': -796, 'Al+Cl': -704, 'Ti+O': -945, 'Pb+O': -217, 'Cr+O': -1140, 'Mn+O': -521, 'B+O': -1274, 'S+O': -395 };
let bad = [];
for (const [k, v] of Object.entries(dHf)) { const [a, b] = k.split('+'); const x = r(a, b); if (!x || Math.sign(x.dH) !== -1 || Math.abs(x.dH / v - 1) > 0.5) bad.push(`${k}: ${x ? x.dH.toFixed(0) : 'keine'} statt ${v}`); }
ok('ΔHf aller ' + Object.keys(dHf).length + ' Vergleichsstoffe innerhalb ±50 %' + (bad.length ? ' – ' + bad.join('; ') : ''), bad.length === 0);
// physikalische Rangfolgen
ok('Fluoride sind stabiler als Chloride (NaF < NaCl), Oxide höherer Ladung stabiler (Al₂O₃ < Na₂O je Mol)', r('Na', 'F').dH < r('Na', 'Cl').dH && r('Al', 'O').dH < r('Na', 'O').dH);
ok('Edelgase und zwei Metalle reagieren nicht', !r('He', 'O') && !r('Ar', 'Cl') && !r('Fe', 'Cu') && !r('Na', 'Na'));
ok('Edelmetall Gold bildet kein Oxid (endotherm), aber Chlorid', !r('Au', 'O') && !!r('Au', 'Cl'));
ok('Stickstoff mit Sauerstoff reagiert nicht (NOx endotherm), mit Wasserstoff schon', !r('N', 'O') && !!r('N', 'H'));
// Zündtemperaturen
const T = (a, b) => r(a, b).tact;
ok(`Na + Cl₂ zündet schon bei Raumtemperatur (${T('Na', 'Cl').toFixed(0)} °C)`, T('Na', 'Cl') < 30);
ok(`H₂ + O₂ erst bei Hunderten Grad (${T('H', 'O').toFixed(0)} °C, real ~500)`, T('H', 'O') > 300 && T('H', 'O') < 900);
ok(`Eisen oxidiert erst ab etwa 0,4·Tm (${T('Fe', 'O').toFixed(0)} °C), nicht bei Raumtemperatur`, T('Fe', 'O') > 300 && T('Fe', 'O') < 800);
ok(`Kohlenstoff verbrennt ab ${T('C', 'O').toFixed(0)} °C (real 500–900)`, T('C', 'O') > 400 && T('C', 'O') < 1100);
ok('Aktivierungsenergie nie negativ und höchstens 400 kJ/mol', Object.keys(dHf).every((k) => { const [a, b] = k.split('+'); const x = r(a, b); return x.ea >= 0 && x.ea <= 400; }));
// Klassen für das Spiel
ok('Klassen: Oxid (MgO), Halogenid (NaCl), Sulfid (FeS), Nitrid (Mg₃N₂), Hydrid (NaH), Carbid, Molekül (CO₂, HCl)', r('Mg', 'O').cls === 'oxide' && r('Na', 'Cl').cls === 'halide' && r('Fe', 'S').cls === 'sulfide' && r('Mg', 'N').cls === 'nitride' && r('Na', 'H').cls === 'hydride' && r('C', 'O').cls === 'molecular' && r('H', 'Cl').cls === 'molecular');
// alle 118 × 118 Paare: nichts wirft, Werte sind endlich
const P = require(dir + '/periodic.js'); let n = 0, fin = true;
for (const a of P.PERIODIC) for (const b of P.PERIODIC) { const x = V.reaction(a.sym, b.sym); if (x) { n++; if (![x.dH, x.ea, x.tact, x.molMass].every(Number.isFinite) || x.dH >= 0) fin = false; } }
ok(`alle Paare ohne Fehler, ${n} exotherme Verbindungen mit endlichen Werten`, fin && n > 2000);
