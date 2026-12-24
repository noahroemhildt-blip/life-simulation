// Druckstrahl: ein Druckstoß aus einem Rohr breitet sich vor allem nach vorne aus (nicht rund); Kurven im Rohr werden weiter durchlaufen
let seed = 4242; Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const dir = process.argv[2]; const { Sim, airCfg } = require(dir + '/engine.js'); const { ID } = require(dir + '/elements.js'); require(dir + '/engine.js').blastCfg.on = true; // Test des Druckpulses selbst
const ok = (n, c) => console.log((c ? 'OK  ' : 'FEHLER ') + n);
const CELL = require(dir + '/engine.js').CELL;
function tube() {
  const w = 480, h = 320, s = new Sim(w, h), cy = 160, x0 = 40, x1 = 200, half = 12;
  s.openEdges = { floor: true, walls: true, ceil: true };
  for (let x = x0; x <= x1; x++) for (let t = 0; t < 6; t++) { s.place((cy - half - 1 - t) * w + x, ID.WALL, 22); s.place((cy + half + t) * w + x, ID.WALL, 22); }
  for (let y = cy - half - 6; y < cy + half + 6; y++) for (let t = 0; t < 6; t++) s.place(y * w + x0 - 1 - t, ID.WALL, 22);
  const cw = s.cw, N = cw * s.ch, pk = new Float32Array(N);
  s.blast(x0 + 20, cy, 80);
  for (let f = 0; f < 140; f++) { s.step(); for (let c = 0; c < N; c++) if (s.pres[c] > pk[c]) pk[c] = s.pres[c]; }
  const mx = x1 / CELL, my = cy / CELL, at = (x, y) => pk[Math.round(y) * cw + Math.round(x)];
  const ring = (r, deg) => { const t = deg * Math.PI / 180; return (at(mx + r * Math.cos(t), my + r * Math.sin(t)) + at(mx + r * Math.cos(t), my - r * Math.sin(t))) / 2; };
  return { fwd: ring(96 / CELL, 0), side45: ring(96 / CELL, 45), side60: ring(96 / CELL, 60), side80: ring(96 / CELL, 80) };
}
function bend() {
  const w = 400, h = 320, s = new Sim(w, h), half = 12;
  s.openEdges = { floor: true, walls: true, ceil: true };
  const box = (xa, ya, xb, yb) => { for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) s.place(y * w + x, ID.WALL, 22); };
  box(34, 200 - half - 6, 240 - half - 1, 200 - half - 1); box(34, 200 + half, 240 + half + 6, 200 + half + 5); box(34, 200 - half - 6, 39, 200 + half + 5);
  box(240 - half - 6, 60, 240 - half - 1, 200 - half - 1); box(240 + half + 1, 60, 240 + half + 6, 200 + half + 5);
  const cw = s.cw, N = cw * s.ch, pk = new Float32Array(N); s.blast(70, 200, 80);
  for (let f = 0; f < 160; f++) { s.step(); for (let c = 0; c < N; c++) if (s.pres[c] > pk[c]) pk[c] = s.pres[c]; }
  return pk[Math.round(80 / CELL) * cw + Math.round(240 / CELL)];
}
const base = { jet: airCfg.jet, swirl: airCfg.swirl };
airCfg.jet = 0; airCfg.swirl = 1; seed = 4242; const off = tube(); seed = 99; const bOff = bend();
airCfg.jet = base.jet; airCfg.swirl = base.swirl; seed = 4242; const on = tube(); seed = 99; const bOn = bend();
console.log('Höchstdruck r=12 (vorn / 45° / 60°) ohne Strahlbildung: ' + [off.fwd, off.side45, off.side60].map((x) => x.toFixed(2)).join(' / ') + ' · mit: ' + [on.fwd, on.side45, on.side60].map((x) => x.toFixed(2)).join(' / '));
ok('Standardwerte: Strahlbildung ist an (jet > 0)', base.jet > 0);
ok('Vorwärts bleibt der Druck erhalten (≥ 90 % des Werts ohne Strahlbildung)', on.fwd >= off.fwd * 0.9);
ok('seitlich bei 45° sinkt der Höchstdruck um mindestens ein Viertel (' + (on.side45 / off.side45).toFixed(2) + ')', on.side45 <= off.side45 * 0.75);
ok('Verhältnis seitlich/vorn bei 60° ≤ 0,3 und kleiner als ohne Strahlbildung (' + (on.side60 / on.fwd).toFixed(2) + ' gegen ' + (off.side60 / off.fwd).toFixed(2) + ')', on.side60 / on.fwd <= 0.3 && on.side60 / on.fwd < off.side60 / off.fwd);
ok('Rohr mit Knick: Druck am Ausgang bleibt erhalten (≥ 90 % von ohne: ' + bOn.toFixed(2) + ' gegen ' + bOff.toFixed(2) + ')', bOn >= bOff * 0.9);
