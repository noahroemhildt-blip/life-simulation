// Tabelle bekannter Element-Reaktionen (knownreactions.ts) und ihr Verhalten im Spiel
let seed = 2024; Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const dir = process.argv[2]; const { ELEMENTS, ID } = require(dir + '/elements.js'); const { Sim } = require(dir + '/engine.js');
const K = require(dir + '/knownreactions.js'); const V = require(dir + '/valence.js'); const P = require(dir + '/periodic.js'); const { ELEMENT_KEY } = require(dir + '/periodicelements.js');
const ok = (n, c) => console.log((c ? 'OK  ' : 'FEHLER ') + n);
// ── Tabelle ──
ok('mindestens 150 bekannte Reaktionen und 20 Ausnahmen ohne Reaktion (' + K.knownCount() + ' / ' + (K.KNOWN_PAIRS.length - K.knownCount()) + ')', K.knownCount() >= 150 && K.KNOWN_PAIRS.length - K.knownCount() >= 20);
let bad = [];
for (const key of K.KNOWN_PAIRS) {
  const [a, b] = key.split('+'); const x = K.knownReaction(a, b);
  if (!P.BY_SYM.get(a) || !P.BY_SYM.get(b)) { bad.push(key + ': Symbol unbekannt'); continue; }
  if (x.none) continue;
  if (!(x.mass > 1) || !Number.isFinite(x.dH) || !Number.isFinite(x.tact)) bad.push(key + ': ' + x.formula);
  if (x.dH < 0 && x.tact > 2600) bad.push(key + ': Zündtemperatur ' + x.tact);
  if (x.product && ID[x.product] === undefined) bad.push(key + ': Produktstoff ' + x.product + ' fehlt');
  const m = V.reaction(a, b, true);
  if (m && x.dH < 0 && m.dH > 0) bad.push(key + ': Vorzeichen');
}
ok('Tabelle in sich schlüssig: Symbole, Formeln, Produktstoffe, Vorzeichen' + (bad.length ? ' – ' + bad.slice(0, 6).join('; ') : ''), bad.length === 0);
// Tabelle gegen das Valenzmodell: gleiche Größenordnung der Enthalpie (Modell ±60 % bei Verbindungen, die beide kennen)
let off = [], cmp = 0;
for (const key of K.KNOWN_PAIRS) { const [a, b] = key.split('+'); const x = K.knownReaction(a, b), m = V.reaction(a, b, true); if (!x || x.none || !m || x.dH > -50) continue; cmp++; const f = V.reaction(a, b); if (m.formula.replace(/[₀-₉]/g, '') !== x.formula) continue; if (Math.abs(m.dH / x.dH - 1) > 0.6) off.push(key + ' ' + m.dH.toFixed(0) + ' vs ' + x.dH); }

ok('Wo Modell und Tabelle dieselbe Formel haben, liegt das Modell fast immer innerhalb 60 % (' + off.length + ' Ausreißer, die Tabelle korrigiert)', off.length <= 20);
ok('bekannte Ausnahmen: C + Cl, Au + O, N + Cl reagieren nicht', K.knownReaction('Cl', 'C').none && K.knownReaction('O', 'Au').none && K.knownReaction('N', 'Cl').none);
// ── im Spiel ──
const byName = (n) => ID[ELEMENTS.find((e) => e.cat === 'element' && e.name === n).key];
const idOf = (sym) => { const k = ELEMENT_KEY[sym]; return k ? ID[k] : ID[ELEMENTS.find((e) => e.cat === 'element' && e.desc.startsWith(sym + ' ·')).key]; };
function box(a, b, T, frames = 300, o = {}) {
  seed = 11; const w = 40, h = 40, s = new Sim(w, h);
  for (let x = 0; x < w; x++) { s.place((h - 1) * w + x, ID.WALL, 22); s.place(x, ID.WALL, 22); }
  for (let y = 0; y < h; y++) { s.place(y * w, ID.WALL, 22); s.place(y * w + w - 1, ID.WALL, 22); }
  for (let y = 30; y < 38; y++) for (let x = 2; x < 20; x++) s.place(y * w + x, a, T);
  for (let y = 30; y < 38; y++) for (let x = 20; x < 38; x++) s.place(y * w + x, b, T);
  for (let f = 0; f < frames; f++) { if (o.press) for (let c = 0; c < s.pres.length; c++) if (!s.block[c]) s.pres[c] = o.press; s.step(); }
  const c = {}; for (let j = 0; j < w * h; j++) if (s.type[j] && s.type[j] !== ID.WALL) c[s.type[j]] = (c[s.type[j]] || 0) + 1;
  return { c, s };
}
const n = (r, id) => r.c[id] || 0;
let r = box(ID.ZINC, ID.CHLR, 22, 200); const cold = n(r, ID.HALD);
r = box(ID.ZINC, ID.CHLR, 260, 400);
ok('Zink + Chlor: kalt nichts, bei 260 °C Halogenid (' + cold + ' → ' + n(r, ID.HALD) + ')', cold === 0 && n(r, ID.HALD) > 0);
r = box(ID.MERC, ID.SULF, 22, 500);
ok('Quecksilber + Schwefel reagieren schon bei Raumtemperatur zu Sulfid (' + n(r, ID.SLFD) + ')', n(r, ID.SLFD) > 0);
r = box(ID.GRPH ?? idOf('C'), ID.CHLR, 700, 300);
ok('Graphit + Chlor: keine Reaktion, auch heiß', n(r, ID.HALD) === 0 && n(r, ID.MOLG) === 0);
r = box(idOf('Fe'), ID.CHLR, 22, 200); const feCold = n(r, ID.HALD);
r = box(idOf('Fe'), ID.CHLR, 350, 400);
ok('Eisen + Chlor: kalt kaum, bei 350 °C Halogenid (' + feCold + ' → ' + n(r, ID.HALD) + ')', feCold === 0 && n(r, ID.HALD) > 0);
const lowP = box(byName('Xenon'), byName('Fluorine'), 450, 300), hiP = box(byName('Xenon'), byName('Fluorine'), 450, 300, { press: 6 });
ok('Xenon + Fluor → XeF₄ nur bei Druck ≥ 5 atm (ohne: ' + n(lowP, ID.MOLG) + ', mit: ' + n(hiP, ID.MOLG) + ')', n(lowP, ID.MOLG) === 0 && n(hiP, ID.MOLG) > 0);
const { GAS_OF } = require(dir + '/gasfield.js');
const co2 = (q) => { let t = 0; const c = q.s.gf.conc[GAS_OF[ID.CO2]]; for (let k = 0; k < c.length; k++) t += c[k]; return t; };
const c0 = box(ID.GRPH, ID.OXYG, 22, 300), c1 = box(ID.GRPH, ID.OXYG, 800, 300);
ok('Graphit + Sauerstoff: kalt bleibt Graphit, bei 800 °C verbrennt er zu CO₂-Gas (Graphit ' + n(c0, ID.GRPH) + ' → ' + n(c1, ID.GRPH) + ', CO₂ ' + co2(c0).toFixed(1) + ' → ' + co2(c1).toFixed(1) + ')', n(c0, ID.GRPH) === 144 && n(c1, ID.GRPH) < 100 && co2(c1) > co2(c0) + 5);
// Gold + Sauerstoff
r = box(ID.GOLD, ID.OXYG, 1500, 200);
ok('Gold + Sauerstoff: keine Reaktion', n(r, ID.OXID) === 0);
