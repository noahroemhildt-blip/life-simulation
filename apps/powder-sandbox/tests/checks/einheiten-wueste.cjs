const assert = require('node:assert/strict');
const dir = process.argv[2];
const { Sim } = require(dir + '/cityw/sim/engine.js');
const { ID } = require(dir + '/cityw/sim/elements.js');
const { spawnCombatUnit, tickCombat, drawCombat, soldierPose, clearCombat, COMBAT_UNIT_LIMIT } = require(dir + '/cityw/sim/warfare.js');
const { generateDesertWorld } = require(dir + '/cityw/sim/desert-worldgen.js');

const test = (name, fn) => { fn(); console.log('OK ' + name); };

test('Team-Richtung folgt der Mehrheit, Einheitenlimit bleibt hart', () => {
  const sim = new Sim(800, 100), units = [], ground = 76;
  for (let x = 0; x < sim.w; x++) for (let y = ground; y < sim.h; y++) sim.place(y * sim.w + x, ID.STNE);
  assert(spawnCombatUnit(sim, units, 'infantry', 1, 25, ground));
  assert(spawnCombatUnit(sim, units, 'sniper', 1, 42, ground));
  assert(spawnCombatUnit(sim, units, 'tank', 2, 125, ground));
  assert.deepEqual(units.map((u) => u.dir), [1, 1, -1]);
  units.length = COMBAT_UNIT_LIMIT;
  assert.equal(spawnCombatUnit(sim, units, 'infantry', 1, 40, ground), false);
});

test('Patrouille dreht an einer Wand um und Truppen können einander nicht durchqueren', () => {
  const sim = new Sim(120, 90), units = [], ground = 70;
  for (let x = 0; x < sim.w; x++) for (let y = ground; y < sim.h; y++) sim.place(y * sim.w + x, ID.STNE);
  for (let y = 0; y < ground; y++) sim.place(y * sim.w + 80, ID.STNE);
  spawnCombatUnit(sim, units, 'infantry', 1, 42, ground);
  spawnCombatUnit(sim, units, 'infantry', 1, 55, ground);
  for (let i = 0; i < 45; i++) tickCombat(sim, units, []);
  assert(units.every((u) => u.x < 80));
  assert(units.some((u) => u.dir === -1), 'the front unit should turn at the wall');
  assert(Math.abs(units[0].x - units[1].x) >= 6, 'units must retain collision spacing');
});

test('Freie Sicht löst Schüsse aus; Wände sperren den Sichtkontakt', () => {
  const sim = new Sim(180, 90), units = [], shots = [], ground = 70;
  for (let x = 0; x < sim.w; x++) for (let y = ground; y < sim.h; y++) sim.place(y * sim.w + x, ID.STNE);
  for (let y = 0; y < ground; y++) sim.place(y * sim.w + 90, ID.STNE);
  units.push(
    { kind: 'infantry', team: 1, x: 55, y: ground, dir: 1, hp: 1, cooldown: 0 },
    { kind: 'infantry', team: 2, x: 125, y: ground, dir: -1, hp: 1, cooldown: 0 },
  );
  for (let i = 0; i < 40; i++) tickCombat(sim, units, shots);
  assert.equal(shots.length, 0, 'wall should block all shots');
  for (let y = 0; y < ground; y++) sim.place(y * sim.w + 90, 0);
  for (let i = 0; i < 80; i++) tickCombat(sim, units, shots);
  assert(units.length < 2 || shots.length > 0, `visible opponents should engage: ${JSON.stringify({ units, shots })}`);
});

test('Panzer-Sprenggranaten beschädigen mehrere dicht stehende Gegner', () => {
  const sim = new Sim(180, 90), units = [], shots = [], ground = 70;
  for (let x = 0; x < sim.w; x++) for (let y = ground; y < sim.h; y++) sim.place(y * sim.w + x, ID.STNE);
  units.push(
    { kind: 'tank', team: 1, x: 35, y: ground, dir: 1, hp: 5, cooldown: 0 },
    { kind: 'infantry', team: 2, x: 88, y: ground, dir: -1, hp: 1, cooldown: 999 },
    { kind: 'infantry', team: 2, x: 92, y: ground, dir: -1, hp: 1, cooldown: 999 },
  );
  for (let i = 0; i < 50; i++) tickCombat(sim, units, shots);
  assert.equal(units.length, 1, 'one explosive shell should clear the nearby infantry group');
});

test('Soldaten: laufen, schießen, fallen; alle Bilder lassen sich zeichnen', () => {
  const sim = new Sim(180, 90), units = [], shots = [], ground = 70;
  for (let x = 0; x < sim.w; x++) for (let y = ground; y < sim.h; y++) sim.place(y * sim.w + x, ID.STNE);
  const ctx = { save() {}, restore() {}, fillRect() {} };
  spawnCombatUnit(sim, units, 'infantry', 1, 20, ground);
  tickCombat(sim, units, shots); tickCombat(sim, units, shots);
  assert.equal(soldierPose(units[0])[0], 'walk');
  units.push({ kind: 'infantry', team: 2, x: units[0].x + 40, y: ground, dir: -1, hp: 1, cooldown: 999 });
  tickCombat(sim, units, shots);
  assert.equal(soldierPose(units[0])[0], 'fire');
  for (let i = 0; i < 20; i++) tickCombat(sim, units, shots);
  assert.equal(units.length, 1);
  assert(drawCombat(ctx, units, shots));
  units.length = 0; shots.length = 0;
  assert(drawCombat(ctx, units, shots), 'der Gefallene ist noch zu sehen');
  for (let i = 0; i < 80; i++) tickCombat(sim, units, shots);
  assert(!drawCombat(ctx, units, shots));
  clearCombat(units, shots);
});

test('Seed erzeugt eine hügelige, scrollbare Wüste mit Hütten und Palmen', () => {
  const a = new Sim(1200, 240), b = new Sim(1200, 240);
  generateDesertWorld(a, 8142); generateDesertWorld(b, 8142);
  assert.deepEqual(a.type, b.type);
  const heights = [];
  for (let x = 8; x < a.w - 8; x++) {
    let y = 0; while (y < a.h && a.type[y * a.w + x] !== ID.SAND) y++;
    heights.push(y);
  }
  assert(a.w > 384, 'desert should exceed the default viewport world');
  assert(Math.max(...heights) - Math.min(...heights) >= 4, 'surface should have rolling dunes');
  assert(a.type.includes(ID.WOOD), 'palms should generate');
  assert(a.type.includes(ID.CLAY), 'ruined structures should generate');
});
