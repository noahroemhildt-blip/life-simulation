const assert = require('node:assert/strict');
let seed = 1234; Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const dir = process.argv[2];
const { Sim, airCfg } = require(dir + '/engine.js');
const { ID } = require(dir + '/elements.js');
const { pressureAcceleration, contactImpulse, airTimeStep } = require(dir + '/pressure-motion.js');
function test(name, fn) { fn(); console.log('OK ' + name); }
test('Leichte Materie reagiert stärker, extreme Beschleunigung bleibt begrenzt', () => {
  assert(pressureAcceleration(1, 500) > pressureAcceleration(1, 2000));
  assert.equal(pressureAcceleration(1e9, 1), 3);
  assert.equal(pressureAcceleration(-1e9, 1), -3);
});
test('Gleichförmiger Druck erzeugt keinen Schub; Überdruck und Unterdruck wirken zum niedrigeren Druck', () => {
  const s = new Sim(64, 64), c = s.cell(30, 30); s.pres.fill(20); s.pressureGradient(c);
  assert.equal(s.pgx, 0); assert.equal(s.pgy, 0);
  s.pres[c - 1] = 25; s.pres[c + 1] = 15; s.pressureGradient(c); assert(s.pgx > 0);
  s.pres.fill(-20); s.pres[c - 1] = -15; s.pres[c + 1] = -25; s.pressureGradient(c); assert(s.pgx > 0);
});
test('Wände schirmen Druckkräfte ab', () => {
  const s = new Sim(64, 64), c = s.cell(30, 30); s.pres[c - 1] = 100; s.block[c - 1] = 1;
  s.pressureGradient(c); assert.equal(s.pgx, 0);
});
test('Ruhende Flüssigkeit wird bei Druckgefälle vollständig aktualisiert', () => {
  const s = new Sim(64, 64), c = s.cell(30, 30); assert.equal(s.pressureActive(c), false);
  s.pres[c - 1] = 1; assert.equal(s.pressureActive(c), true);
});
test('Kontakte erhalten Impuls und erzeugen keine Energie, auch bei bewegtem Ziel', () => {
  for (const [ma, mb, a, b] of [[1, 2, 8, -2], [2, 1, 4, 3], [1, 1, 2, 2], [1, 3, -2, 4]]) {
    const j = contactImpulse(a, 5, b, -1, ma, mb, 1, 0), va = a - j / ma, vb = b + j / mb;
    assert(Math.abs(ma * va + mb * vb - ma * a - mb * b) < 1e-10);
    assert(ma * va * va + mb * vb * vb <= ma * a * a + mb * b * b + 1e-10);
  }
  assert.equal(contactImpulse(2, 0, 3, 0, 1, 1, 1, 0), 0);
});
test('Standardkopplung ist relativ und damit frei von absoluter Windverstärkung', () => assert.equal(airCfg.relative, true));
test('GPU-Rückstau überschreitet weder CFL-Grenze noch Arbeitsbudget', () => {
  for (const total of [0.1, 3.38, 37.18, 10000]) for (const speed of [2.4, 8, 20]) {
    const p = airTimeStep(total, speed, 72, 0.3);
    assert(p.steps <= 72 && p.steps >= 2); assert(p.dt * speed <= 0.3 + 1e-10);
    assert(p.steps * p.dt <= total + 1e-10);
  }
});
test('Flüssigkeitsmenge bleibt bei Druckbewegung im geschlossenen Gefäß erhalten', () => {
  const s = new Sim(64, 64); for (let x = 0; x < 64; x++) { s.place(x, ID.WALL); s.place(63 * 64 + x, ID.WALL); }
  for (let y = 0; y < 64; y++) { s.place(y * 64, ID.WALL); s.place(y * 64 + 63, ID.WALL); }
  for (let y = 35; y < 62; y++) for (let x = 8; x < 56; x++) s.place(y * 64 + x, ID.WATR, 22);
  const count = () => s.type.reduce((n, t) => n + (t === ID.WATR), 0), before = count();
  for (let f = 0; f < 80; f++) {
    for (let c = 0; c < s.pres.length; c++) if (!s.block[c]) s.pres[c] = (c % s.cw < s.cw / 2 ? 0.5 : -0.5);
    s.step();
    for (let i = 0; i < s.type.length; i++) if (s.type[i] === ID.WATR) assert(Number.isFinite(s.pvx[i] + s.pvy[i]));
  }
  assert.equal(count(), before);
});
test('Gleichlaufende Flüssigkeit verstärkt den Wind nicht', () => {
  const s = new Sim(64, 64), i = 30 * 64 + 30; s.place(i, ID.WATR, 22);
  s.vx.fill(1); s.pvx[i] = 3; s.moveVel = () => false; s.move = () => {};
  const c = s.cell(30, 30); s.update(i, 30, 30, ID.WATR);
  assert(s.vx[c] <= 1 && s.vx[c] > 0.9);
});
test('Echte Flüssigkeitsbewegung folgt dem Druckgefälle, ohne Duplikate', () => {
  const s = new Sim(64, 64), i = 30 * 64 + 30; s.place(i, ID.WATR, 22);
  const c = s.cell(30, 30); s.pres[c - 1] = 1; s.pres[c + 1] = -1;
  s.update(i, 30, 30, ID.WATR);
  const particles = [...s.type.entries()].filter(([,t]) => t === ID.WATR);
  assert.equal(particles.length, 1); assert(s.pvx[particles[0][0]] > 0);
});
