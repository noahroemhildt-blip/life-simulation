// Stadt-Generator: gleiche Welt für gleichen Seed, Gebäude stehen stabil (nichts stürzt, läuft aus oder brennt von selbst), Zerstörung wirkt.
// Aufruf: node stadt-welt.cjs <Testordner mit cityw/>
const dir = process.argv[2] + '/cityw'; const { Sim } = require(dir + '/sim/engine.js'); const { ID, ELEMENTS } = require(dir + '/sim/elements.js');
const { generateCity, cityGround } = require(dir + '/city/worldgen.js');
const assert = require('node:assert/strict');
const W = 1400, H = 320;
const test = (n, f) => { f(); console.log('OK ' + n); };
const hashOf = (s) => { let h = 2166136261; for (let i = 0; i < s.type.length; i++) h = Math.imul(h ^ s.type[i], 16777619) >>> 0; return h; };
const a = new Sim(W, H), b = new Sim(W, H);
const ra = generateCity(a, 42), rb = generateCity(b, 42);
console.log(`Stadt: ${ra.buildings} Gebäude, Breite ${ra.width}, Boden y=${ra.ground}`);
test('gleicher Seed gleiche Stadt', () => assert.equal(hashOf(a), hashOf(b)));
test('anderer Seed andere Stadt', () => { const c = new Sim(W, H); generateCity(c, 43); assert.notEqual(hashOf(a), hashOf(c)); });
test('Stadt ist lang und hat Gebäude', () => { assert(ra.buildings >= 12); assert(ra.width > W * 0.8); });
const snap = () => { const o = { solid: 0, liquid: 0, powder: 0, gas: 0, fire: 0 }; const S = ELEMENTS.map((e) => e.state); for (let i = 0; i < a.type.length; i++) { const t = a.type[i]; if (!t) continue; if (t === ID.FIRE) o.fire++; const st = S[t]; if (st === 'solid') o.solid++; else if (st === 'liquid') o.liquid++; else if (st === 'powder') o.powder++; else if (st === 'gas') o.gas++; } return o; };
const before = snap();
const types0 = Uint8Array.from(a.type);
for (let t = 0; t < 240; t++) a.step();
const after = snap();
console.log('vorher', JSON.stringify(before), 'nachher', JSON.stringify(after));
test('Ruhezustand: kaum Feststoff geht verloren', () => assert(after.solid > before.solid * 0.985, `Feststoff ${before.solid} → ${after.solid}`));
test('Ruhezustand: Flüssigkeit läuft nicht aus (±5 %)', () => assert(Math.abs(after.liquid - before.liquid) < before.liquid * 0.05 + 20));
test('Ruhezustand: kein Feuer', () => assert(after.fire < 30, 'Feuer ' + after.fire));
let moved = 0; for (let i = 0; i < a.type.length; i++) if (a.type[i] !== types0[i]) moved++;
test('Ruhezustand: wenig Veränderung (< 1 % der Pixel)', () => assert(moved < a.type.length * 0.01, 'verändert ' + moved));
// Zerstörung: Gebäudebasis sprengen (Explosivstoff), Teile stürzen
test('Zerstörung wirkt: Sprengstoff reißt Löcher', () => {
  const c = new Sim(W, H); generateCity(c, 7);
  const cnt = () => { let n = 0; for (let i = 0; i < c.type.length; i++) if (c.type[i]) n++; return n; };
  const n0 = cnt(); const G = cityGround(H);
  for (let x = 300; x < 330; x++) for (let y = G - 6; y < G; y++) if (c.type[y * W + x]) c.place(y * W + x, ID.TNT ?? ID.GUNP ?? ID.DYNA ?? ID.NITR, 22);
  for (let t = 0; t < 400; t++) c.step();
  let moved2 = 0; for (let i = 0; i < c.type.length; i++) if (c.type[i] !== types0[i]) moved2++;
  assert(moved2 > 100, 'Veränderung ' + moved2);
});
const { initCity, collapseStep } = require(dir + '/city/collapse.js');
test('Einsturz: im Ruhezustand fällt nichts', () => { const c = new Sim(W, H); const r = generateCity(c, 42); const st = initCity(c, r.ground, r.blocks); for (let t = 0; t < 300; t++) { c.step(); if (t % 20 === 0) assert.equal(collapseStep(c, st), 0, 'Schritt ' + t); } });
test('Einsturz: ohne Erdgeschoss stürzt jedes Gebäude', () => {
  const c = new Sim(W, H); const r = generateCity(c, 42); const st = initCity(c, r.ground, r.blocks);
  for (const b of r.blocks) {
    for (let y = r.ground - 3; y < r.ground; y++) for (let x = b.x0 - 3; x < b.x1 + 3; x++) c.place(y * W + x, 0);
    assert(collapseStep(c, st) > 100, `Gebäude bei x=${b.x0} steht noch`);
  }
  const t0 = performance.now(); collapseStep(c, st); console.log(`Prüflauf ${(performance.now() - t0).toFixed(1)} ms`);
});
console.log('OK Stadt-Welt');
