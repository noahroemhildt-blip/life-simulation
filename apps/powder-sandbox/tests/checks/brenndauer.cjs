const assert = require('node:assert/strict');
const dir = process.argv[2];
const { ID, ELEMENTS } = require(dir + '/elements.js');
const { burnFrames, flameT } = require(dir + '/fire.js');
const { airTimeStep } = require(dir + '/pressure-motion.js');
function test(name, fn) { fn(); console.log('OK ' + name); }
const mean = (k) => { let s = 0; for (let i = 0; i < 50; i++) s += burnFrames(ID[k], i / 50); return s / 50; };
test('Brenndauer je Stoff: Gase kurz, Öl länger, Holz und Wachs am längsten', () => {
  assert(mean('GAS') < mean('OIL') && mean('OIL') < mean('WOOD') && mean('WOOD') < mean('WAX'), [mean('GAS'), mean('OIL'), mean('WOOD'), mean('WAX')].join(','));
  assert(mean('BENZ') < mean('HOIL'));
});
test('Streuung der Brenndauer liegt bei ±25 %', () => { const a = burnFrames(ID.WOOD, 0), b = burnFrames(ID.WOOD, 1); assert(a >= 3750 && b <= 6750 && b > a); });
test('Flammentemperaturen: Wasserstoff und Gas heißer als Holz, Holz heißer als Pflanzen', () => { assert(flameT(ID.HYDR) > flameT(ID.WOOD) && flameT(ID.GAS) > flameT(ID.WOOD) && flameT(ID.WOOD) > flameT(ID.PLNT)); });
test('Luftzeitschritt bleibt auch bei Rückstau unter der CFL-Grenze (Ursache des Karomusters)', () => {
  const cfl = 0.3, speed = 10; // aufgestaute Zeit: 8 statt 1 Bild
  const r = airTimeStep(8 * 2.2, speed, 72, cfl);
  assert(r.dt * speed <= cfl + 1e-9, 'dt ' + r.dt);
});
