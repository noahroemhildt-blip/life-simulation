// Weltränder: standardmäßig undurchlässig (Material bleibt), geöffnet verlassen Pulver, Flüssigkeit und Gas die Welt, Feststoffe bleiben.
const dir = process.argv[2]; const { Sim } = require(dir + '/engine.js'); const { ID } = require(dir + '/elements.js');
const assert = require('node:assert/strict');
const W = 80, H = 60;
const count = (s, k) => { let n = 0; for (let i = 0; i < W * H; i++) if (s.type[i] === ID[k]) n++; return n; };
const run = (edges, key, from) => { const s = new Sim(W, H); Object.assign(s.openEdges, edges); for (let x = 30; x < 50; x++) for (let y = from; y < from + 5; y++) s.place(y * W + x, ID[key], 22); for (let t = 0; t < 300; t++) s.step(); return count(s, key); };
const test = (n, f) => { f(); console.log('OK ' + n); };
test('Boden zu: Sand bleibt', () => assert(run({}, 'SAND', 10) === 100));
test('Boden offen: Sand fällt hinaus', () => assert(run({ floor: true }, 'SAND', 10) === 0));
test('Wasser fließt bei offenem Boden ab', () => assert(run({ floor: true }, 'WATR', 10) === 0));
test('Decke offen: Gas steigt hinaus', () => assert(run({ ceil: true }, 'HELI', 40) < 20));
test('Decke zu: Gas bleibt', () => assert(run({}, 'HELI', 40) > 50));
test('Boden offen: fester Stein bleibt (bewegt sich nicht)', () => assert(run({ floor: true }, 'STNE', 55) > 0));
const runSide = (edges, x0) => { const s = new Sim(W, H); Object.assign(s.openEdges, edges); for (let x = x0; x < x0 + 6; x++) for (let y = 40; y < 59; y++) s.place(y * W + x, ID.WATR, 22); for (let x = 0; x < W; x++) s.place(59 * W + x, ID.STNE, 22); for (let t = 0; t < 600; t++) s.step(); return count(s, 'WATR'); };
test('Seitenwand zu: Wasser bleibt', () => assert(runSide({}, 0) > 100));
test('Seitenwand offen: Wasser fließt ab', () => assert(runSide({ walls: true }, 0) < 20));
const airPressureAtSide = (walls) => { const s = new Sim(W, H); s.openEdges.walls = walls; s.pres[s.cw * 20 + 3] = 100; let before = 0; for (const p of s.pres) before += p; for (let t = 0; t < 80; t++) { s.frame++; s.updateAir(); } let after = 0; for (const p of s.pres) after += p; return { before, after }; };
test('Druck entweicht an offenen Seiten, bleibt an geschlossenen Seiten erhalten', () => {
  const closed = airPressureAtSide(false), open = airPressureAtSide(true);
  assert(Math.abs(closed.after - closed.before) < 0.1);
  assert(open.after < open.before * 0.9);
});
