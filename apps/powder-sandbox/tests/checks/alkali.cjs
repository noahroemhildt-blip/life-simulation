// Alkali- und Erdalkalimetalle: Reihenfolge der Reaktionsheftigkeit mit Wasser, Verhalten an Luft
let seed = 77; const reseed = (v) => { seed = v; }; Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const dir = process.argv[2]; const { ELEMENTS, ID } = require(dir + '/elements.js'); const { Sim } = require(dir + '/engine.js');
const ok = (n, c) => console.log((c ? 'OK  ' : 'FEHLER ') + n);
const byName = (n) => ID[ELEMENTS.find((e) => e.cat === 'element' && e.name === n).key];
const metal = { Li: ID.LITH, Na: ID.SODM, K: byName('Potassium'), Rb: byName('Rubidium'), Cs: byName('Cesium'), Mg: ID.MGNS, Ca: byName('Calcium'), Ba: byName('Barium') };
ok('Alkali- und Erdalkalimetalle als Stoffe vorhanden', Object.values(metal).every((v) => v > 0));
ok('Neue Feststoffe des Periodensystems sind Pulver (K, Ca, Cs, Fe-frei: Kalium/Calcium/Cäsium/Barium)', ['Potassium', 'Calcium', 'Barium', 'Rubidium'].every((n) => ELEMENTS[byName(n)].state === 'powder'));
const solids = ELEMENTS.filter((e) => e.cat === 'element' && e.state === 'solid');
ok('kein neues Element-Feststoff-Teilchen ist fest (alle Pulver): ' + solids.length + ' feste', solids.length === 0);
// Wasserbecken: Metallstück von oben in Wasser
function pool(id, frames = 300, T = 22, sd = 5) {
  reseed(sd); const w = 60, h = 60, s = new Sim(w, h);
  for (let x = 0; x < w; x++) s.place((h - 1) * w + x, ID.WALL, 22);
  for (let y = 0; y < h; y++) { s.place(y * w, ID.WALL, 22); s.place(y * w + w - 1, ID.WALL, 22); }
  for (let y = 40; y < h - 1; y++) for (let x = 1; x < w - 1; x++) s.place(y * w + x, ID.WATR, 22);
  for (let y = 36; y < 40; y++) for (let x = 26; x < 34; x++) s.place(y * w + x, id, T);
  let peak = 0, pmax = 0, fire = 0, steam = 0; const water0 = [...s.type].filter((t) => t === ID.WATR).length;
  for (let f = 0; f < frames; f++) { s.step(); for (let c = 0; c < s.pres.length; c++) if (s.pres[c] > pmax) pmax = s.pres[c]; }
  for (let j = 0; j < w * h; j++) { if (s.temp[j] > peak && s.type[j] !== ID.WALL) peak = s.temp[j]; }
  const left = [...s.type].filter((t) => t === id).length, gone = water0 - [...s.type].filter((t) => t === ID.WATR).length;
  return { left, pmax, peak, gone };
}
const res = {}; for (const k of ['Li', 'Na', 'K', 'Rb', 'Cs', 'Ca', 'Mg']) { res[k] = pool(metal[k]); console.log('   ' + k + ': Rest ' + res[k].left + '/32, max. Druck ' + res[k].pmax.toFixed(2) + ', Wasserverlust ' + res[k].gone); }
const used = (k) => 32 - res[k].left;
ok('Reihenfolge der Heftigkeit im Wasser: Li < Na < K (verbrauchtes Metall nach 300 Bildern)', used('Li') <= used('Na') && used('Na') <= used('K'));
ok('Rb und Cs erzeugen die stärksten Druckstöße, mindestens doppelt so stark wie Natrium', res.Rb.pmax > 2 * res.Na.pmax && res.Cs.pmax >= res.Rb.pmax * 0.9);
ok('Magnesium reagiert in kaltem Wasser praktisch nicht (Rest ' + res.Mg.left + ' von 32)', res.Mg.left >= 30);
// seltene Reaktion (wenige von 32 Körnern): bis zu sechzehn Versuche (die Reaktion passiert nur, solange das Metall noch heiß ist, und trifft in etwa 2 von 3 Läufen), damit der Test nicht an der Zufallsfolge der vorigen Becken hängt
let hot = pool(metal.Mg, 300, 90); for (let k = 1; k <= 15 && hot.left === 32; k++) hot = pool(metal.Mg, 300, 90, 5 + k);
ok('Magnesium reagiert mit heißem Wasser (90 °C): Rest ' + hot.left + ' von 32', hot.left < 32);
ok('Calcium: langsames Sprudeln, schwächer als Natrium (' + used('Ca') + ' ≤ ' + used('Na') + ')', used('Ca') <= used('Na'));
// Luft: Sauerstoffkammer, Metallpulver, nach 600 Bildern Anteil oxidiert
function air(id, frames = 600, T = 22, sd = 3) {
  reseed(sd); const w = 40, h = 40, s = new Sim(w, h);
  for (let x = 0; x < w; x++) { s.place((h - 1) * w + x, ID.WALL, 22); s.place(x, ID.WALL, 22); }
  for (let y = 0; y < h; y++) { s.place(y * w, ID.WALL, 22); s.place(y * w + w - 1, ID.WALL, 22); }
  for (let y = 1; y < 30; y++) for (let x = 1; x < w - 1; x++) s.place(y * w + x, ID.OXYG, T);
  for (let y = 34; y < 38; y++) for (let x = 10; x < 30; x++) s.place(y * w + x, id, T);
  for (let f = 0; f < frames; f++) s.step();
  return [...s.type].filter((t) => t === id).length;
}
const n0 = 80;
const aRb = air(metal.Rb, 300), aCs = air(metal.Cs, 300), aK = air(metal.K), aNa = air(metal.Na), aMg = air(metal.Mg);
ok('Rb und Cäsium zünden schon bei Raumtemperatur an Luft (Rest ' + aRb + ' / ' + aCs + ' von ' + n0 + ')', aRb < n0 * 0.5 && aCs < n0 * 0.5);
// Oxidhaut: das Produkt bedeckt das Metall (Masse bleibt erhalten), darum über mehrere Startwerte gemittelt
const oxK = [3, 4, 5, 6].reduce((n, sd) => n + n0 - air(metal.K, 600, 22, sd), 0), oxNa = [3, 4, 5, 6].reduce((n, sd) => n + n0 - air(metal.Na, 600, 22, sd), 0);
ok('Kalium läuft an Luft schneller an als Natrium (oxidiert ' + oxK + ' > ' + oxNa + ')', oxK > oxNa);
ok('Natrium bleibt bei Raumtemperatur in 10 s weitgehend metallisch (Rest ' + aNa + ')', aNa > n0 * 0.5);
ok('Magnesium ist bei Raumtemperatur an Luft stabil (Rest ' + aMg + ')', aMg === n0);
const nHot = air(metal.Na, 400, 200), mHot = air(metal.Mg, 400, 600);
ok('Natrium verbrennt oberhalb von 115 °C (Rest ' + nHot + ')', nHot < n0 * 0.6);
ok('Magnesium verbrennt oberhalb von 500 °C (Rest ' + mHot + ')', mHot < n0 * 0.6);
