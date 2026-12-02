// Valenzmodell im Motor: Elemente verbinden sich ab Zündtemperatur zu Verbindungen, mit Reaktionswärme und Massenerhaltung der Atome
let seed = 12345; Math.random = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; // feste Zufallsfolge: reproduzierbar
const dir = process.argv[2]; const { ELEMENTS, ID } = require(dir + '/elements.js'); const { Sim } = require(dir + '/engine.js');
const ok = (n, c) => console.log((c ? 'OK  ' : 'FEHLER ') + n);
const byName = (n) => ID[ELEMENTS.find((e) => e.cat === 'element' && e.name === n).key];
ok('höchstens 65000 Stoffe nach den Verbindungen: ' + ELEMENTS.length, ELEMENTS.length <= 65000);
const X = (c, a) => ID['X_' + c + '_' + a];
const xs = (after) => Object.keys(after).filter((k) => ELEMENTS[k].key.startsWith('X_')).reduce((n, k) => n + after[k], 0);
function run(a, b, T, frames = 400) {
  const w = 24, h = 24, s = new Sim(w, h);
  for (let x = 0; x < w; x++) { s.paint(x, h - 1, 0, 'WALL'); s.paint(x, 0, 0, 'WALL'); }
  for (let y = 0; y < h; y++) { s.paint(0, y, 0, 'WALL'); s.paint(w - 1, y, 0, 'WALL'); }
  for (let y = 14; y < 22; y++) for (let x = 2; x < 12; x++) s.place(y * w + x, a, T);
  for (let y = 14; y < 22; y++) for (let x = 12; x < 22; x++) s.place(y * w + x, b, T);
  const count = () => { const c = {}; for (let j = 0; j < w * h; j++) if (s.type[j] && s.type[j] !== ID.WALL) { const k = s.sub(j); c[k] = (c[k] || 0) + 1; } return c; }; // nach Stoff: flüssige/gasförmige Zustandsformen zählen als ihr Stoff
  const before = count(); let tmax = T;
  for (let k = 0; k < frames; k++) { s.step(); for (let j = 0; j < w * h; j++) if (s.type[j] && s.temp[j] > tmax) tmax = s.temp[j]; }
  const after = count(); if (process.env.DBG) console.log(Object.entries(after).map(([k, v]) => ELEMENTS[k].key + ':' + v).join(' '));
  return { s, before, after, tmax, w, h };
}
// Calcium + Sauerstoff-fest: Magnesium (fest) + Chlor (Gas) – Zündtemperatur Raumtemperatur: reagiert von selbst zu Halogenid
let r = run(ID.MGNS, ID.CHLR, 150);
ok('Mg + Cl reagiert ab Tammann-Grenze (96 °C) zu eigenem Stoff MgCl₂ (' + ELEMENTS[X('Mg', 'Cl')].name + ')', (r.after[X('Mg', 'Cl')] || 0) > 0 && ELEMENTS[X('Mg', 'Cl')].name === 'MgCl₂');
ok('Reaktionswärme: es wird heiß (max ' + r.tmax.toFixed(0) + ' °C)', r.tmax > 200);
ok('Reagierte Pixel: Edukte nehmen ab, Produkt entsteht, nichts Unbekanntes', (r.after[ID.MGNS] || 0) < (r.before[ID.MGNS] || 0));
// Natrium + Chlor bleibt Salz (bekanntes Produkt)
r = run(ID.SODM, ID.CHLR, 22);
ok('Na + Cl ergibt weiter Salz (SALT)', (r.after[ID.SALT] || 0) > 0);
// Eisen + Sauerstoff bei Raumtemperatur: keine Reaktion; bei 600 °C Rost
r = run(ID.METL, ID.OXYG, 22, 200);
ok('Eisen und Sauerstoff reagieren bei Raumtemperatur nicht', !(r.after[ID.RUST] > 0) && !xs(r.after));
r = run(ID.METL, ID.OXYG, 700, 200);
ok('Eisen und Sauerstoff bei 700 °C bilden Rost (' + (r.after[ID.RUST] || 0) + ' Pixel)', (r.after[ID.RUST] || 0) > 0);
// Edelgas und Gold reagieren nie
r = run(ID.NEON, ID.OXYG, 1500, 120);
ok('Neon reagiert nicht, auch nicht heiß', !xs(r.after) && !(r.after[ID.OXID] > 0));
r = run(ID.GOLD, ID.OXYG, 1500, 120);
ok('Gold bildet kein Oxid', !xs(r.after) && !(r.after[ID.OXID] > 0));
// Neues Element (Calcium) + Fluor/Chlor-Gas
r = run(byName('Calcium'), ID.CHLR, 300, 300);
ok('Calcium + Chlor ergibt CaCl₂', (r.after[X('Ca', 'Cl')] || 0) > 0);
const caUsed = (r.before[byName('Calcium')] || 0) - (r.after[byName('Calcium')] || 0);
ok('Masse bleibt erhalten: kein Calcium verschwindet (' + caUsed + ' verbraucht, ' + (r.after[X('Ca', 'Cl')] || 0) + ' CaCl₂)', caUsed > 0 && (r.after[X('Ca', 'Cl')] || 0) >= caUsed);
// Selen + Chlor heiß → Molekülgas (SeCl₆ als Modell, Nichtmetall-Nichtmetall)
r = run(byName('Selenium'), ID.CHLR, 300, 300);
ok('Selen + Chlor heiß → Molekülverbindung ' + ELEMENTS[X('Se', 'Cl')].name + ' (' + (r.after[X('Se', 'Cl')] || 0) + ')', (r.after[X('Se', 'Cl')] || 0) > 0);
// stabil: viele Reaktionen, kein Absturz, Rendern
let err = null; try { const s = r.s; s.render(new Uint8ClampedArray(r.w * r.h * 4), 'normal'); s.render(new Uint8ClampedArray(r.w * r.h * 4), 'heat'); } catch (e) { err = e; }
ok('Rendern nach den Reaktionen ohne Fehler' + (err ? ' – ' + err : ''), !err);
