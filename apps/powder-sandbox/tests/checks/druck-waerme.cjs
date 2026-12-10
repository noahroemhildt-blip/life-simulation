// Wärmeausdehnung der Luft: Erwärmung in einem geschlossenen Raum baut Druck auf (ideales Gas), Abkühlung saugt; offen gleicht sich aus
let seed = 9; Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const dir = process.argv[2]; const { Sim, airCfg } = require(dir + '/engine.js');  const C = require(dir + "/engine.js").CELL; const { ID } = require(dir + '/elements.js');
const ok = (n, c) => console.log((c ? 'OK  ' : 'FEHLER ') + n);
function room(open) {
  const w = 160, h = 120, s = new Sim(w, h), x0 = 40, x1 = 120, y0 = 30, y1 = 90, th = 4;
  for (let x = x0 - th; x < x1 + th; x++) for (let t = 0; t < th; t++) { if (!(open && x > 70 && x < 90)) s.place((y0 - 1 - t) * w + x, ID.WALL, 22); s.place((y1 + t) * w + x, ID.WALL, 22); }
  for (let y = y0 - th; y < y1 + th; y++) for (let t = 0; t < th; t++) { s.place(y * w + x0 - 1 - t, ID.WALL, 22); s.place(y * w + x1 + t, ID.WALL, 22); }
  for (let k = 0; k < 6; k++) s.step();
  return s;
}
const inner = (s) => { let sum = 0, n = 0; for (let cy = 0; cy < s.ch; cy++) for (let cx = 0; cx < s.cw; cx++) { const x = cx * C + C / 2, y = cy * C + C / 2; if (x > 46 && x < 114 && y > 36 && y < 84) { sum += s.pres[cy * s.cw + cx]; n++; } } return sum / n; };
function heat(s, dT, frames) { for (let k = 0; k < frames; k++) { for (let cy = 0; cy < s.ch; cy++) for (let cx = 0; cx < s.cw; cx++) { const x = cx * C + C / 2, y = cy * C + C / 2; if (x > 46 && x < 114 && y > 36 && y < 84 && !s.block[cy * s.cw + cx]) s.hv[cy * s.cw + cx] += dT / frames; } s.step(); } }
// geschlossen: Erwärmung um 300 K bei konstantem Volumen → ideal ΔP = ΔT/T ≈ 1 atm; die Luft gibt Wärme an Wände ab (Relaxation), real bleibt etwa die Hälfte
let s = room(false); heat(s, 300, 30); for (let k = 0; k < 60; k++) s.step();
const pc = inner(s); ok('geschlossener Raum: Erwärmung um 300 K baut Überdruck auf (' + pc.toFixed(2) + ' atm, ideal ' + (airCfg.thermal * 300 / 295).toFixed(2) + ')', pc > 0.25 * airCfg.thermal * 300 / 295 && pc < 1.05 * airCfg.thermal * 300 / 295);
// danach abkühlen: Druck fällt wieder (Unterdruck möglich)
const before = inner(s); for (let k = 0; k < 400; k++) { for (let c = 0; c < s.hv.length; c++) if (!s.block[c]) s.hv[c] += (22 - s.hv[c]) * 0.03; s.step(); }
ok('Abkühlen auf Raumtemperatur senkt den Druck wieder (' + before.toFixed(2) + ' → ' + inner(s).toFixed(2) + ')', inner(s) < before * 0.4);
// offen: gleicher Wärmeeintrag, aber der Druck gleicht sich über die Öffnung aus
s = room(true); heat(s, 300, 30); for (let k = 0; k < 60; k++) s.step();
const po = inner(s); ok('Raum mit Öffnung: deutlich weniger Überdruck als geschlossen (' + po.toFixed(2) + ' < ' + pc.toFixed(2) + ')', po < pc * 0.5);
// ohne Kopplung (thermal = 0) bleibt der geschlossene Raum drucklos
const t0 = airCfg.thermal; airCfg.thermal = 0; s = room(false); heat(s, 300, 30); for (let k = 0; k < 60; k++) s.step(); airCfg.thermal = t0;
ok('thermal = 0 schaltet die Kopplung ab (' + inner(s).toFixed(3) + ' atm)', Math.abs(inner(s)) < 0.05);
