// Stoffwerte gegen Literatur: Dichte des Feststoffs (kg/m³), Schmelz- und Siedepunkt (°C) für bekannte Materialien und Elemente.
// Toleranz: Dichte ±3 %, Temperaturen ±3 % der Kelvin-Temperatur (mindestens ±15 K) – Quellen weichen untereinander so stark ab.
const dir = process.argv[2]; const { ELEMENTS, ID } = require(dir + '/elements.js'); const P = require(dir + '/periodic.js'); const { ELEMENT_KEY } = require(dir + '/periodicelements.js');
const ok = (n, c) => console.log((c ? 'OK  ' : 'FEHLER ') + n);
const near = (a, b, relK) => a == null || b == null ? a == b : Math.abs(a - b) <= Math.max(15, (Math.abs(b) + 273.15) * relK);
const gameOf = (sym) => { const k = ELEMENT_KEY[sym]; return k ? ELEMENTS[ID[k]] : ELEMENTS.find((e) => e.cat === 'element' && e.desc.startsWith(sym + ' ·')); };
// [Symbol, Dichte fest, Schmelz, Siede]; Dichte null = Gas/Flüssigkeit bei 20 °C, nicht geprüft
const REF = [
  ['Li', 534, 180.5, 1342], ['Na', 968, 97.8, 883], ['K', 862, 63.5, 759], ['Rb', 1532, 39.3, 688], ['Cs', 1930, 28.5, 671],
  ['Be', 1850, 1287, 2469], ['Mg', 1738, 650, 1091], ['Ca', 1550, 842, 1484], ['Sr', 2640, 777, 1377], ['Ba', 3510, 727, 1845],
  ['Al', 2700, 660, 2470], ['Si', 2330, 1414, 3265], ['Ti', 4506, 1668, 3287], ['Cr', 7190, 1907, 2671], ['Mn', 7210, 1246, 2061],
  ['Fe', 7874, 1538, 2862], ['Co', 8900, 1495, 2927], ['Ni', 8908, 1455, 2913], ['Cu', 8960, 1085, 2562], ['Zn', 7140, 420, 907],
  ['Ga', 5907, 29.8, 2400], ['Ge', 5323, 938, 2833], ['Se', 4810, 221, 685], ['Zr', 6520, 1855, 4409], ['Mo', 10280, 2623, 4639],
  ['Pd', 12020, 1555, 2963], ['Ag', 10490, 962, 2162], ['Cd', 8650, 321, 767], ['In', 7310, 156.6, 2072], ['Sn', 7290, 232, 2602],
  ['Sb', 6697, 630.6, 1587], ['Te', 6240, 449.5, 988], ['I', 4933, 113.7, 184.3], ['W', 19250, 3422, 5555], ['Os', 22590, 3033, 5012],
  ['Ir', 22560, 2446, 4428], ['Pt', 21450, 1768, 3825], ['Au', 19300, 1064, 2856], ['Tl', 11850, 304, 1473], ['Pb', 11340, 327.5, 1749],
  ['Bi', 9780, 271.4, 1564], ['U', 19100, 1132, 4131], ['S', 2070, 115, 445], ['P', 1823, 44, 280], ['Y', 4472, 1526, 3345],
  ['Rh', 12410, 1964, 3695], ['Hg', null, -38.8, 356.7], ['Br', null, -7.2, 58.8], ['F', null, -219.7, -188.1], ['Cl', null, -101.5, -34],
  ['Kr', null, -157.4, -153.2], ['Xe', null, -111.7, -108.1], ['Ar', null, -189.3, -185.8], ['Ne', null, -248.6, -246.1], ['He', null, null, -268.9],
  ['H', null, -259.2, -252.9], ['N', null, -210, -195.8], ['O', null, -218.8, -183],
];
let bad = [];
for (const [s, rho, m, b] of REF) {
  const e = gameOf(s); if (!e) { bad.push(s + ': kein Stoff'); continue; }
  if (rho != null && Math.abs(e.rho[0] / rho - 1) > 0.03) bad.push(`${s} Dichte ${e.rho[0]} statt ${rho}`);
  if (m != null && !near(e.melt, m, 0.03)) bad.push(`${s} Schmelzpunkt ${e.melt} statt ${m}`);
  if (b != null && !near(e.boil, b, 0.03)) bad.push(`${s} Siedepunkt ${e.boil} statt ${b}`);
}
ok(`${REF.length} Elemente: Dichte, Schmelz- und Siedepunkt stimmen mit der Literatur überein` + (bad.length ? ' – ' + bad.join('; ') : ''), bad.length === 0);
// Verbindungen und Alltagsstoffe: [Schlüssel, Dichte fest, Schmelz, Siede]; fest = rho[0], bei Flüssigkeiten rho[1] gegen Wert
const MAT = [
  ['WATR', 1000, 0, 100, 1], ['SLTW', 1025, -21, 101, 1], ['ETHA', 789, -114, 78, 1], ['ACET', 784, -95, 56, 1],
  ['SALT', 2165, 801, 1465], ['GLAS', 2500, 1500, null], ['STNE', 2700, null, null], ['CNCR', 2400, null, null], ['BRCK', 1900, null, null],
  ['STEL', 7850, 1450, null], ['BRNZ', 8800, 950, null], ['COAL', 1350, null, null], ['WOOD', 700, null, null], ['WAX', 900, 60, null],
  ['ACID', 1840, 10, 337, 1], ['GLYC', 1261, 18, 290, 1], ['OIL', 900, null, null, 1], ['BENZ', 740, null, null, 1], ['TNT', 1654, 80, null],
  ['HEVW', 1107, 3.8, 101.4, 1], ['CO2', null, -79, -78], ['GAS', null, -182, -162], ['PROP', null, -188, -42], ['BUTN', null, -138, -1], ['AMMO', null, -78, -33],
];
bad = [];
for (const [k, rho, m, b, liq] of MAT) {
  const e = ELEMENTS[ID[k]]; if (!e) { bad.push(k + ': kein Stoff'); continue; }
  if (rho != null) { const v = liq ? e.rho[1] : e.rho[0]; if (!v || Math.abs(v / rho - 1) > 0.03) bad.push(`${k} Dichte ${v} statt ${rho}`); }
  if (m != null && !near(e.melt, m, 0.03)) bad.push(`${k} Schmelzpunkt ${e.melt} statt ${m}`);
  if (b != null && !near(e.boil, b, 0.03)) bad.push(`${k} Siedepunkt ${e.boil} statt ${b}`);
}
ok('Eis: Dichte 917 kg/m³ als fester Zustand von Wasser (' + ELEMENTS[ID.WATR].rho[0] + ')', Math.abs(ELEMENTS[ID.WATR].rho[0] - 917) < 5);
ok(`${MAT.length} Materialien und Verbindungen stimmen mit der Literatur überein` + (bad.length ? ' – ' + bad.join('; ') : ''), bad.length === 0);
// Innere Folgerichtigkeit aller Stoffe: Schmelz < Siede, Dichten positiv, Gase leichter als Flüssigkeiten, Flüssigkeit nicht viel leichter als Feststoff
bad = [];
for (const e of ELEMENTS) {
  if (e.hidden || !e.rho || e.rho[0] > 50000) continue;
  if (e.melt != null && e.boil != null && !(e.boil > e.melt)) bad.push(`${e.key} Siede ${e.boil} ≤ Schmelz ${e.melt}`);
  if (e.rho.some((v) => !(v > 0))) bad.push(`${e.key} Dichte ≤ 0`);
  if (e.rho[2] >= e.rho[1]) bad.push(`${e.key} Gas schwerer als Flüssigkeit`);
}
ok('Alle Stoffe: Siedepunkt über Schmelzpunkt, Dichten positiv, Gas leichter als Flüssigkeit' + (bad.length ? ' – ' + bad.slice(0, 8).join('; ') : ''), bad.length === 0);
