const dir = process.argv[2];
const assert = require('node:assert/strict');
const { moistureAbsorption, moistureCapacity } = require(dir + '/moisture.js');
const { FISSION_ENERGY_EV, FISSION_TO_TNT_RATIO, fissionPressure } = require(dir + '/fission-energy.js');
const { fractureStrength } = require(dir + '/fracture.js');
const { Sim } = require(dir + '/engine.js');
const { ID, ELEMENTS } = require(dir + '/elements.js');

const check = (name, fn) => { fn(); console.log('OK ' + name); };

check('porous powders absorb compatible liquids with limited capacity', () => {
  assert(moistureAbsorption('SAND', 'WATR', 22) > moistureAbsorption('GRVL', 'WATR', 22));
  assert(moistureCapacity('CLAY') > moistureCapacity('SAND'));
  assert(moistureAbsorption('DUST', 'OIL', 22) > 0);
  assert.equal(moistureAbsorption('SAND', 'LAVA', 22), 0);
  assert.equal(moistureAbsorption('SAND', 'WATR', 80), 0);
  assert.equal(moistureCapacity('SALT'), 0);
  assert(ELEMENTS.filter((e) => e.state === 'liquid' && !['LAVA', 'MELT'].includes(e.key))
    .every((e) => moistureAbsorption('ASH', e.key, 22) > 0));
});

check('material fracture strength is reduced by half without changing rankings', () => {
  const expected = 10 * 2.5 * (0.8 + 0.4 * (128 / 255)) * 0.5;
  assert.equal(fractureStrength(10, 500, false, 128), expected);
});

check('absorbed liquid is removed only when moisture increases', () => {
  const s = new Sim(32, 24), powder = 10 * 32 + 10, liquid = powder + 1;
  s.place(powder, ID.SAND, 22); s.place(liquid, ID.WATR, 22);
  for (let i = 0; i < 300 && s.type[liquid] !== 0; i++) s.wetStep(powder, liquid);
  assert.equal(s.type[liquid], 0);
  assert.equal(s.wet[powder], moistureCapacity('SAND'));
});

check('fission energy and bounded pressure use the TNT ratio', () => {
  assert.equal(FISSION_ENERGY_EV, 200e6);
  assert(FISSION_TO_TNT_RATIO > 17e6 && FISSION_TO_TNT_RATIO < 18e6);
  const pressure = fissionPressure(4.6 * 4);
  assert(pressure > 1180 && pressure < 1195);
  assert.equal(fissionPressure(1e9), 4096);
});
