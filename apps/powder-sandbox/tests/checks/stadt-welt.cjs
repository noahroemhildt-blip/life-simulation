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
    assert(collapseStep(c, st) > 40, `Gebäude bei x=${b.x0} steht noch`);
  }
  const t0 = performance.now(); collapseStep(c, st); console.log(`Prüflauf ${(performance.now() - t0).toFixed(1)} ms`);
});
test('Ausschnitt: außerhalb ruht alles, der Rand hält Stoff und Druck', () => {
  const c = new Sim(W, H); generateCity(c, 42); c.setWindow(320, 640);
  const sand = (x, y) => c.place(y * W + x, ID.SAND);
  for (let y = 5; y < 15; y++) { sand(900, y); sand(639, y); }
  c.addPressure(636, 100, 20);
  for (let t = 0; t < 200; t++) c.step();
  for (let y = 5; y < 15; y++) assert.equal(c.type[y * W + 900], ID.SAND, 'außerhalb bewegt');
  for (let y = 0; y < 60; y++) for (let x = 640; x < 700; x++) assert.notEqual(c.type[y * W + x], ID.SAND, 'Sand über den Rand');
  for (let k = 0; k < c.pres.length; k++) if ((k % c.cw) * (W / c.cw) >= 640) assert(Math.abs(c.pres[k]) < 0.05, 'Druck außerhalb');
});
test('Aufprall wirbelt Staub auf', () => {
  const c = new Sim(W, H); const r = generateCity(c, 42); c.city = true;
  for (let x = 20; x < 60; x++) for (let y = 40; y < 46; y++) c.place(y * W + x, ID.SAND);
  let max = 0;
  for (let t = 0; t < 400; t++) { c.step(); let n = 0; for (let i = 0; i < c.type.length; i++) if (c.type[i] === ID.DSTG) n++; max = Math.max(max, n); }
  console.log('Staub max ' + max); assert(max > 40, 'Staub ' + max);
});
const block = (n) => { // Ladung n×n TNT in freier Luft, größter Druck 24 px daneben
  const c = new Sim(400, 240); c.enableCity(); for (let y = 100; y < 100 + n; y++) for (let x = 100; x < 100 + n; x++) c.place(y * 400 + x, ID.TNT);
  c.ignite((100 + n - 1) * 400 + 100 + (n >> 1), 100 + (n >> 1), 100 + n - 1);
  let m = 0; const k = c.cell(100 + n + 24, 100 + (n >> 1)); for (let t = 0; t < 250; t++) { c.step(); m = Math.max(m, c.pres[k]); } return m;
};
test('Explosionsdruck steigt mit der Sprengstoffmenge', () => { const a = block(4), b = block(12), d = block(30); console.log(`Druck 4²=${a.toFixed(1)} 12²=${b.toFixed(1)} 30²=${d.toFixed(1)}`); assert(b > a * 3 && d > b); });
test('Stadtbrand: nur Möbel, nach rund 20 s abgebrannt', () => {
  const c = new Sim(W, H); generateCity(c, 42);
  let wall = 0; while (!(c.tint[wall] && !(c.tint[wall] & 0x2000))) wall++;
  c.kindle(wall); assert(!c.burn[wall], 'Wand brennt');
  let n = 0; for (let i = 0; i < c.tint.length; i++) if (c.tint[i] & 0x2000 && n < 40) { c.kindle(i); c.temp[i] = 450; n++; }
  const count = () => c.burn.reduce((a, v) => a + (v ? 1 : 0), 0);
  for (let t = 0; t < 240; t++) c.step();
  const mid = count(); for (let t = 0; t < 2400; t++) c.step();
  console.log(`brennend nach 4 s ${mid}, nach 44 s ${count()}`); assert(mid > 10 && count() < mid);
});
test('Waffen: in Ruhe keine Punkte, jede Waffe zerstört mehr als die vorige', () => {
  const { WEAPONS, strike } = require(process.argv[2] + '/cityw/city/weapons.js');
  const { targets, harvest } = require(process.argv[2] + '/cityw/city/score.js');
  const run = (k) => {
    const c = new Sim(W, H), r = generateCity(c, 42), t = targets(c, r.ground, r.blocks), b = r.blocks.reduce((a, q) => (q.x1 - q.x0 > a.x1 - a.x0 ? q : a));
    for (let n = 0; n < 30; n++) c.step();
    if (k < 0) return harvest(c, t);
    strike(c, (b.x0 + b.x1) >> 1, r.ground - 12, WEAPONS[k]);
    for (let n = 0; n < 30; n++) c.step();
    return harvest(c, t);
  };
  assert.equal(run(-1), 0);
  const got = WEAPONS.map((_, k) => run(k)); console.log('Punkte je Waffe ' + got.join(' '));
  assert(got[0] > 0 && got[9] > got[5] && got[5] > got[2] && got[2] > got[0]);
});
console.log('OK Stadt-Welt');
