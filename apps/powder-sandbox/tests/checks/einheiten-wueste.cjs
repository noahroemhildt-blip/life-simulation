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

test('Patrouille dreht an einer Wand um und bleibt nicht am Kameraden hängen', () => {
  const sim = new Sim(120, 90), units = [], ground = 70;
  for (let x = 0; x < sim.w; x++) for (let y = ground; y < sim.h; y++) sim.place(y * sim.w + x, ID.STNE);
  for (let y = 0; y < ground; y++) sim.place(y * sim.w + 80, ID.STNE);
  spawnCombatUnit(sim, units, 'infantry', 1, 42, ground);
  spawnCombatUnit(sim, units, 'infantry', 1, 55, ground);
  for (let i = 0; i < 45; i++) tickCombat(sim, units, []);
  assert(units.every((u) => u.x < 80));
  assert(units.some((u) => u.dir === -1), 'the front unit should turn at the wall');
  const seen = [new Set(), new Set()];
  for (let i = 0; i < 80; i++) { tickCombat(sim, units, []); units.forEach((u, n) => seen[n].add(Math.round(u.x))); }
  assert(seen.every((xs) => xs.size > 15), 'keiner steht fest');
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
  let fired = false; // Schüsse sind schnell und kurzlebig: jeden Schritt nachsehen
  for (let i = 0; i < 80; i++) { tickCombat(sim, units, shots); fired ||= shots.length > 0; }
  assert(fired, `visible opponents should engage: ${JSON.stringify({ units, shots })}`);
});

test('Panzer-Sprenggranaten beschädigen mehrere dicht stehende Gegner', () => {
  const sim = new Sim(180, 90), units = [], shots = [], ground = 70;
  for (let x = 0; x < sim.w; x++) for (let y = ground; y < sim.h; y++) sim.place(y * sim.w + x, ID.STNE);
  units.push(
    { kind: 'tank', team: 1, x: 35, y: ground, dir: 1, hp: 5, cooldown: 0 },
    { kind: 'infantry', team: 2, x: 88, y: ground, dir: -1, hp: 3, cooldown: 999 },
    { kind: 'infantry', team: 2, x: 92, y: ground, dir: -1, hp: 3, cooldown: 999 },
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
  units.push({ kind: 'infantry', team: 2, x: units[0].x + 40, y: ground, dir: -1, hp: 0.3, cooldown: 999 });
  for (let i = 0; i < 48 && soldierPose(units[0])[0] !== 'fire'; i++) tickCombat(sim, units, shots);
  assert.equal(soldierPose(units[0])[0], 'fire');
  for (let i = 0; i < 60; i++) tickCombat(sim, units, shots);
  assert.equal(units.length, 1);
  assert(drawCombat(ctx, units, shots));
  units.length = 0; shots.length = 0;
  assert(drawCombat(ctx, units, shots), 'der Gefallene ist noch zu sehen');
  for (let i = 0; i < 80; i++) tickCombat(sim, units, shots);
  assert(!drawCombat(ctx, units, shots));
  clearCombat(units, shots);
});

const flat = (w = 400, h = 140, ground = 120) => {
  const sim = new Sim(w, h);
  for (let x = 0; x < w; x++) for (let y = ground; y < h; y++) sim.place(y * w + x, ID.STNE);
  return { sim, ground, units: [], shots: [] };
};
const dummy = (kind, team, x, y, dir = -1) => ({ kind, team, x, y, dir, hp: 1, cooldown: 9999 });
const nullCtx = { save() {}, restore() {}, fillRect() {} };
const run = (s, n) => { for (let i = 0; i < n; i++) { tickCombat(s.sim, s.units, s.shots); drawCombat(nullCtx, s.units, s.shots); } };

test('Fluggeräte fliegen über Hindernisse, Bomber trifft mit Bomben', () => {
  const s = flat();
  assert(spawnCombatUnit(s.sim, s.units, 'bomber', 1, 40, 40));
  assert(s.units[0].y < s.ground - 40, 'der Bomber bleibt in der Luft');
  s.units.push(dummy('infantry', 2, 200, s.ground));
  run(s, 260);
  assert.equal(s.units.filter((u) => u.team === 2).length, 0, 'die Bombe soll treffen');
  const d = flat();
  for (let y = 40; y < d.ground; y++) d.sim.place(y * d.sim.w + 100, ID.STNE);
  spawnCombatUnit(d.sim, d.units, 'drone', 1, 60, 70);
  run(d, 120);
  assert(d.units[0].x > 100, 'die Drohne soll die Mauer überfliegen');
});

test('Artillerie schießt im Bogen über eine Mauer; Panzer zielen nicht auf Flugzeuge', () => {
  const s = flat();
  for (let y = 100; y < s.ground; y++) s.sim.place(y * s.sim.w + 120, ID.STNE);
  s.units.push({ kind: 'artillery', team: 1, x: 40, y: s.ground, dir: 1, hp: 3, cooldown: 0 }, dummy('bunker', 2, 230, s.ground));
  run(s, 200);
  assert.equal(s.units.length, 1, 'die Granate soll hinter der Mauer einschlagen');
  const t = flat();
  t.units.push({ kind: 'tank', team: 1, x: 40, y: t.ground, dir: 1, hp: 5, cooldown: 0 }, dummy('drone', 2, 90, 90));
  tickCombat(t.sim, t.units, t.shots);
  assert.equal(t.shots.length, 0);
});

test('Abschuss: Flugzeug stürzt ab und brennt aus; Fallschirmjäger landet', () => {
  const s = flat();
  spawnCombatUnit(s.sim, s.units, 'jet', 2, 200, 40);
  s.units[0].hp = 0;
  run(s, 5);
  assert.equal(s.units.length, 0);
  assert(drawCombat(nullCtx, s.units, s.shots), 'das Wrack stürzt noch');
  run(s, 260);
  assert(!drawCombat(nullCtx, s.units, s.shots), 'am Ende bleibt nichts übrig');
  assert(spawnCombatUnit(s.sim, s.units, 'infantry', 1, 100, 30));
  assert(s.units[0].chute);
  run(s, 180);
  assert(!s.units[0].chute);
  assert.equal(s.units[0].y, s.ground);
  clearCombat(s.units, s.shots);
});

test('Explosionen reißen Krater, die Wand hält; Einheiten fallen hinein', () => {
  const s = flat();
  for (let y = 100; y < s.ground; y++) s.sim.place(y * s.sim.w + 260, ID.WALL);
  const stone = () => s.sim.type.filter((t) => t === ID.STNE).length, before = stone();
  s.units.push(dummy('tank', 2, 200, s.ground));
  s.shots.push({ x: 200, y: s.ground - 2, vx: 0, vy: 1, team: 1, damage: 4, radius: 12, life: 30, ammo: 'bomb' });
  tickCombat(s.sim, s.units, s.shots);
  assert(stone() < before - 40, 'Stein soll zu Trümmern werden');
  assert(s.sim.type.includes(ID.FIRE) && s.sim.type.includes(ID.SMKE), 'echtes Feuer und echter Rauch');
  assert.equal(s.sim.type[110 * s.sim.w + 260], ID.WALL);
});

test('Sanitäter heilt, Befehle wirken, Flaggen und Nachschub', () => {
  const s = flat();
  spawnCombatUnit(s.sim, s.units, 'medic', 1, 60, s.ground);
  s.units.push({ kind: 'infantry', team: 1, x: 100, y: s.ground, dir: 1, hp: 1, cooldown: 0 });
  run(s, 200);
  assert.equal(s.units[1].hp, 3, 'der Verwundete wird verbunden');
  const o = flat();
  spawnCombatUnit(o.sim, o.units, 'infantry', 1, 200, o.ground);
  for (let i = 0; i < 40; i++) tickCombat(o.sim, o.units, o.shots, { 1: 'hold', 2: 'attack' });
  assert(Math.abs(o.units[0].x - 200) <= 24, 'bleibt bei Halten an Ort und Stelle (höchstens zum Sandsack)');
  for (let i = 0; i < 40; i++) tickCombat(o.sim, o.units, o.shots, { 1: 'retreat', 2: 'attack' });
  assert(o.units[0].x < 190);
  spawnCombatUnit(o.sim, o.units, 'flag', 1, 120, 50);
  spawnCombatUnit(o.sim, o.units, 'waypoint', 1, 120, 50);
  for (let i = 0; i < 260; i++) tickCombat(o.sim, o.units, o.shots, { 1: 'move', 2: 'attack' });
  assert(Math.abs(o.units[0].x - 120) < 6);
  o.units[0].mag = 0; o.units[0].ammo = 0;
  for (let i = 0; i < 12; i++) tickCombat(o.sim, o.units, o.shots, { 1: 'hold', 2: 'attack' });
  assert(o.units[0].mag > 0, 'die eigene Flagge liefert Nachschub');
});

test('Deckung: unter Beschuss hinter eine Kante', () => {
  const s = flat();
  for (let x = 108; x < 111; x++) for (let y = s.ground - 5; y < s.ground; y++) s.sim.place(y * s.sim.w + x, ID.STNE);
  s.units.push({ kind: 'infantry', team: 1, x: 94, y: s.ground, dir: 1, hp: 3, cooldown: 0, suppression: 60 }, dummy('bunker', 2, 160, s.ground));
  let covered = false;
  for (let i = 0; i < 60; i++) { if (s.units[0]) s.units[0].suppression = 60; tickCombat(s.sim, s.units, s.shots); covered ||= s.units[0]?.cover !== undefined; }
  assert(covered, 'er soll Deckung suchen');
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

test('Wegsuche: über Buckel, Stufen und Lücken', () => {
  const s = flat(300, 140);
  for (let x = 60; x < 110; x++) for (let n = 1; n <= (x * 7) % 4; n++) s.sim.place((s.ground - n) * s.sim.w + x, ID.STNE); // Buckel
  for (let x = 120; x < 140; x++) for (let y = s.ground - 10; y < s.ground; y++) s.sim.place(y * s.sim.w + x, ID.STNE); // Mauerrest
  for (let x = 170; x < 180; x++) for (let y = s.ground; y < s.sim.h; y++) s.sim.place(y * s.sim.w + x, 0); // Graben
  spawnCombatUnit(s.sim, s.units, 'infantry', 1, 30, s.ground);
  spawnCombatUnit(s.sim, s.units, 'waypoint', 1, 230, 50);
  for (let i = 0; i < 700; i++) tickCombat(s.sim, s.units, s.shots, { 1: 'move', 2: 'attack' });
  assert(Math.abs(s.units[0].x - 230) < 6, `angekommen: ${s.units[0].x} ${s.units[0].y}`);
  assert.equal(s.units[0].y, s.ground);
});

test('Panzerung: Handfeuerwaffen wirken nicht, Raketen schon; Sanitäter bleiben verschont', () => {
  const s = flat();
  s.units.push({ kind: 'machine-gunner', team: 1, x: 60, y: s.ground, dir: 1, hp: 3, cooldown: 0 }, dummy('tank', 2, 150, s.ground), dummy('medic', 2, 120, s.ground));
  run(s, 60);
  assert.equal(s.units.find((u) => u.kind === 'tank').hp, dummy('tank', 2, 0, 0).hp);
  assert.equal(s.units.find((u) => u.kind === 'medic').hp, dummy('medic', 2, 0, 0).hp);
  const r = flat();
  r.units.push({ kind: 'rocketeer', team: 1, x: 60, y: r.ground, dir: 1, hp: 3, cooldown: 0 }, dummy('tank', 2, 150, r.ground));
  const before = r.units[1].hp;
  run(r, 80);
  assert(!r.units.some((u) => u.kind === 'tank' && u.hp === before), 'die Rakete trifft den Panzer');
});

test('Ineinander gelandete Truppen kommen wieder auseinander', () => {
  const s = flat();
  for (let i = 0; i < 2; i++) s.units.push({ kind: 'infantry', team: 1, x: 100, y: s.ground, dir: 1, hp: 3, cooldown: 0, id: i + 1 });
  for (let i = 0; i < 80; i++) tickCombat(s.sim, s.units, s.shots, { 1: 'hold', 2: 'attack' });
  assert(Math.abs(s.units[0].x - s.units[1].x) >= 4);
});

test('Panzer fährt über Kanten hinunter', () => {
  const s = flat();
  for (let x = 0; x < 140; x++) for (let y = s.ground - 20; y < s.ground; y++) s.sim.place(y * s.sim.w + x, ID.STNE);
  spawnCombatUnit(s.sim, s.units, 'tank', 1, 90, s.ground - 20);
  spawnCombatUnit(s.sim, s.units, 'waypoint', 1, 220, 100);
  for (let i = 0; i < 700; i++) tickCombat(s.sim, s.units, s.shots, { 1: 'move', 2: 'attack' });
  assert(s.units[0].x > 200, `Panzer steht bei ${s.units[0].x}`);
});

test('Kameraden kommen aneinander vorbei, Gegner laufen aufeinander zu', () => {
  const s = flat();
  spawnCombatUnit(s.sim, s.units, 'infantry', 1, 40, s.ground);
  spawnCombatUnit(s.sim, s.units, 'infantry', 2, s.sim.w - 40, s.ground);
  const gap = s.units[1].x - s.units[0].x;
  for (let i = 0; i < 60; i++) tickCombat(s.sim, s.units, s.shots, { 1: 'attack', 2: 'attack' });
  assert(s.units.length < 2 || s.units[1].x - s.units[0].x < gap - 10, 'beide rücken vor');
});

test('Trupps: ganzer Trupp auf einmal, eigener Befehl, Bunkerbesatzung, Sandsäcke, direkte Treffer', () => {
  const W = require(dir + '/cityw/sim/warfare.js');
  const s = flat();
  assert(spawnCombatUnit(s.sim, s.units, 'sq-rpg', 1, 80, s.ground));
  assert.deepEqual(s.units.map((u) => u.kind), ['rocketeer', 'infantry', 'rocketeer']);
  const [squad] = W.listSquads(s.units);
  assert.equal(squad.count, 3);
  s.units.push({ kind: 'bunker', team: 1, x: 140, y: s.ground, dir: 1, hp: 24, cooldown: 0, id: 999, squad: 999 });
  W.commandSquad(s.units, squad.id, 'bunker');
  run(s, 300);
  assert.equal(s.units.filter((u) => u.inside === 999).length, 3, 'der Trupp sitzt im Bunker');
  W.commandSquad(s.units, squad.id, 'retreat');
  assert(s.units.every((u) => u.inside === undefined));
  const e = flat();
  spawnCombatUnit(e.sim, e.units, 'sq-engineer', 1, 60, e.ground);
  run(e, 40);
  assert(e.sim.type.includes(ID.CNCR), 'Sandsäcke sind fest');
});

test('Banner schweben über jedem Trupp und lassen sich antippen', () => {
  const W = require(dir + '/cityw/sim/warfare.js');
  const s = flat();
  spawnCombatUnit(s.sim, s.units, 'sq-rifle', 1, 80, s.ground);
  spawnCombatUnit(s.sim, s.units, 'sq-sniper', 2, 85, s.ground);
  const [a, b] = W.banners(s.units);
  assert(a.y < s.ground - 11 && b.y < s.ground - 11, 'über dem Trupp');
  assert(Math.abs(a.x - b.x) >= 14 || Math.abs(a.y - b.y) >= 14, 'ohne Überlappung');
  assert.equal(W.bannerAt(s.units, a.x, a.y - 5), a.id);
  assert.equal(W.bannerAt(s.units, a.x, s.ground), null);
});

test('Bunker fällt durch Schüsse in die Sichtspalte; Verschmelzen füllt Lücken; Zielpunkte', () => {
  const W = require(dir + '/cityw/sim/warfare.js');
  const s = flat();
  spawnCombatUnit(s.sim, s.units, 'sq-sniper', 1, 60, s.ground);
  s.units.push(dummy('bunker', 2, 150, s.ground));
  const hp = s.units[2].hp;
  run(s, 200);
  assert(!s.units.some((u) => u.kind === 'bunker' && u.hp === hp), 'Treffer in die Spalte');
  const m = flat();
  spawnCombatUnit(m.sim, m.units, 'sq-rifle', 1, 40, m.ground);
  spawnCombatUnit(m.sim, m.units, 'sq-rifle', 1, 120, m.ground);
  spawnCombatUnit(m.sim, m.units, 'sq-rifle', 1, 200, m.ground);
  const [a, b, c] = W.listSquads(m.units);
  m.units.splice(m.units.findIndex((u) => u.squad === b.id), 1);
  assert(W.mergeSquad(m.units, a.id));
  const counts = W.listSquads(m.units).map((q) => q.count).sort();
  assert.deepEqual(counts, [5, 6]);
  W.commandSquad(m.units, c.id, 'move', 30, m.ground);
  assert.deepEqual(W.targets(m.units, m.sim.w).map((t) => [t.squad, t.x]), [[c.id, 30]]);
});

test('Fahrzeug schließt sich über Merge einem anderen Trupp an', () => {
  const W = require(dir + '/cityw/sim/warfare.js');
  const s = flat();
  spawnCombatUnit(s.sim, s.units, 'tank', 1, 40, s.ground);
  spawnCombatUnit(s.sim, s.units, 'sq-rifle', 1, 200, s.ground);
  const [tank, rifle] = W.listSquads(s.units);
  W.commandSquad(s.units, rifle.id, 'hold');
  assert(W.mergeSquad(s.units, tank.id));
  const squads = W.listSquads(s.units);
  assert.deepEqual(squads.map((q) => [q.id, q.name, q.count]), [[rifle.id, rifle.name, rifle.count + 1]]);
  assert.equal(W.banners(s.units).length, 1);
  run(s, 200);
  const men = s.units.filter((u) => u.kind !== 'tank');
  assert(Math.abs(s.units.find((u) => u.kind === 'tank').x - men[0].x) < 80, 'Panzer fährt zum Trupp');
  const v = flat();
  spawnCombatUnit(v.sim, v.units, 'tank', 1, 40, v.ground);
  spawnCombatUnit(v.sim, v.units, 'artillery', 1, 200, v.ground);
  assert(W.mergeSquad(v.units, W.listSquads(v.units)[0].id), 'auch Fahrzeug zu Fahrzeug');
  assert.equal(W.listSquads(v.units).length, 1);
});

test('Sprengmunition erzeugt keinen Luftdruck', () => {
  const { explode } = require(dir + '/cityw/sim/combat-world.js');
  const s = flat();
  explode(s.sim, 200, s.ground - 1, 20, 40);
  assert(s.sim.pres.every((p) => p === 0));
});

test('Stadt lässt sich als Sandbox-Welt erzeugen', () => {
  const { generateCity } = require(dir + '/cityw/city/worldgen.js');
  const sim = new Sim(1200, 320);
  const city = generateCity(sim, 7);
  assert(city.buildings > 3, 'Gebäude: ' + city.buildings);
});

test('Sandsäcke: jeder Fußsoldat baut seinen eigenen, nach beiden Seiten, und wechselt zur Bedrohung', () => {
  const W = require(dir + '/cityw/sim/warfare.js');
  const s = flat(600);
  spawnCombatUnit(s.sim, s.units, 'sq-rifle', 1, 250, s.ground);
  const [squad] = W.listSquads(s.units);
  W.commandSquad(s.units, squad.id, 'hold');
  run(s, 300);
  const posts = s.units.map((u) => u.post);
  assert(posts.every((p) => p !== undefined), 'alle haben einen Sandsack');
  assert.equal(new Set(posts).size, s.units.length, 'ein Soldat je Sack');
  const center = s.units.reduce((a, u) => a + u.x, 0) / s.units.length;
  const left = s.units.filter((u) => u.x < center).length;
  assert(Math.abs(left - (s.units.length - left)) <= 1, 'gleichmäßig verteilt');
  const before = s.units.map((u) => u.x);
  s.units.push(dummy('bunker', 2, 500, s.ground)); // Bedrohung von rechts
  run(s, 100);
  const men = s.units.filter((u) => u.team === 1);
  assert(men.every((u) => u.dir === 1), 'alle schauen zur Bedrohung');
  assert(men.some((u, i) => u.x < before[i] - 6), 'Seite am Sandsack gewechselt');
});

test('Bunker: Ausrichtung, vier Plätze, kein Banner, nicht beim Halten', () => {
  const W = require(dir + '/cityw/sim/warfare.js');
  const s = flat(500);
  spawnCombatUnit(s.sim, s.units, 'bunker-l', 1, 150, s.ground);
  assert.equal(s.units[0].dir, -1);
  spawnCombatUnit(s.sim, s.units, 'sq-rifle', 1, 60, s.ground);
  spawnCombatUnit(s.sim, s.units, 'sq-rpg', 1, 90, s.ground);
  assert.equal(W.banners(s.units).length, 2);
  assert.equal(W.listSquads(s.units).length, 2);
  const [a, b] = W.listSquads(s.units);
  W.mergeSquad(s.units, b.id);
  W.commandSquad(s.units, a.id, 'hold');
  run(s, 100);
  assert(s.units.every((u) => u.inside === undefined), 'Halten besetzt nichts');
  W.commandSquad(s.units, a.id, 'bunker');
  run(s, 500);
  assert.equal(s.units.filter((u) => u.inside !== undefined).length, 4);
  assert(s.units.filter((u) => u.kind !== 'bunker' && u.inside === undefined).every((u) => Math.abs(u.x - 150) < 60), 'Rest steht darum');
});

test('Verwundete liegen, werden nicht beschossen und vom Sanitäter gerettet; sonst sterben sie', () => {
  const s = flat();
  s.units.push({ kind: 'infantry', team: 1, x: 100, y: s.ground, dir: 1, hp: 0.9, cooldown: 0, down: true, bleed: 0.9 / 200 });
  run(s, 100);
  assert.equal(s.units.length, 1);
  run(s, 120);
  assert.equal(s.units.length, 0, 'nach ~10 s verblutet');
  const m = flat();
  spawnCombatUnit(m.sim, m.units, 'medic', 1, 60, m.ground);
  m.units.push({ kind: 'infantry', team: 1, x: 110, y: m.ground, dir: 1, hp: 0.9, cooldown: 0, down: true, bleed: 0.9 / 200 }, dummy('bunker', 2, 210, m.ground));
  let carried = false;
  for (let i = 0; i < 900; i++) { run(m, 1); carried ||= m.units.some((u) => u.carried !== undefined); }
  const man = m.units.find((u) => u.kind === 'infantry');
  assert(carried, 'wurde getragen');
  assert(man && !man.down && man.hp === 3, 'wieder gesund');
});

test('Zieldauer je Soldat, Schüsse durch Kameraden, höchstens zweimal wiederbelebt', () => {
  const { wound } = require(dir + '/cityw/sim/combat-types.js');
  const s = flat();
  spawnCombatUnit(s.sim, s.units, 'sq-rifle', 1, 60, s.ground);
  s.units.push(dummy('infantry', 2, 130, s.ground));
  const enemy = s.units[s.units.length - 1]; enemy.hp = 3;
  run(s, 60);
  assert(new Set(s.units.filter((u) => u.team === 1).map((u) => u.aimTime)).size > 1, 'nicht alle gleich');
  assert(!s.units.includes(enemy) || enemy.down, 'auch die Hinteren treffen durch die Vorderen');
  const man = { kind: 'infantry', team: 1, x: 0, y: 0, dir: 1, hp: 0.5, cooldown: 0, revived: 2 };
  wound(man);
  assert(man.hp <= 0 && !man.down);
});

test('Schlacht: zwei Armeen, Punktestand, Kommandeur und Sieger; Artillerieschlag mit Nachladezeit', () => {
  const W = require(dir + '/cityw/sim/warfare.js');
  const B = require(dir + '/cityw/sim/battle.js');
  const s = flat(900);
  B.startBattle(s.sim, s.units, []);
  let st = B.battleStats(s.units);
  assert.equal(st.teams[1].fit, st.teams[2].fit);
  assert(st.teams[1].fit >= 15, String(st.teams[1].fit));
  assert.equal(st.winner, undefined);
  assert.equal(s.units.filter((u) => u.kind === 'bunker').length, 2);
  const x = () => s.units.filter((u) => u.team === 2 && u.kind === 'infantry').reduce((a, u) => a + u.x, 0);
  const before = x();
  for (let i = 0; i < 200; i++) { run(s, 1); B.battleTick(s.units); }
  assert(x() < before, 'Team 2 rückt vor');
  for (let i = s.units.length - 1; i >= 0; i--) if (s.units[i].team === 2) s.units.splice(i, 1);
  assert.equal(B.battleStats(s.units).winner, 1);

  const a = flat();
  assert(W.spawnCombatUnit(a.sim, a.units, 'strike', 1, 200, a.ground));
  assert(!W.spawnCombatUnit(a.sim, a.units, 'strike', 1, 200, a.ground), 'lädt nach');
  const target = dummy('infantry', 2, 200, a.ground);
  a.units.push(target);
  let shells = 0;
  for (let i = 0; i < 300; i++) { run(a, 1); shells = Math.max(shells, a.shots.length); }
  assert(shells > 0, 'Granaten fallen');
});

test('Neue Truppen: Flammen-, Mörser- und Fliegerabwehrtrupp kämpfen und werden gezeichnet', () => {
  const W = require(dir + '/cityw/sim/warfare.js');
  const fire = (group, foe, dist) => {
    const s = flat(600);
    spawnCombatUnit(s.sim, s.units, group, 1, 100, s.ground);
    const target = dummy(foe, 2, 100 + dist, foe === 'helicopter' ? s.ground - 60 : s.ground);
    target.hp = 16; s.units.push(target);
    W.commandSquad(s.units, W.listSquads(s.units)[0].id, 'hold');
    const seen = new Set();
    for (let i = 0; i < 300; i++) { run(s, 1); for (const q of s.shots) seen.add(q.ammo); }
    assert(drawCombat({ save() {}, restore() {}, fillRect() {} }, s.units, s.shots));
    return { seen, hp: target.hp };
  };
  for (const [group, ammo, dist] of [['sq-flame', 'flame', 45], ['sq-mortar', 'mortar', 160]]) {
    const r = fire(group, 'infantry', dist);
    assert(r.seen.has(ammo), group + ' feuert');
    assert(r.hp < 16, group + ' trifft');
  }
  const air = fire('sq-aa', 'helicopter', 120);
  assert(air.seen.has('missile') && air.hp < 16, 'Rakete trifft den Hubschrauber');
  assert(!fire('sq-aa', 'tank', 90).seen.has('missile'), 'Fliegerabwehr schießt nur auf Fluggeräte');
});

test('Neue Soldaten: Fallschirmjäger springen ab, Schilde halten Kugeln', () => {
  const p = flat(400);
  spawnCombatUnit(p.sim, p.units, 'sq-para', 1, 200, p.ground);
  assert(p.units.length === 4 && p.units.every((u) => u.chute && u.y < p.ground - 40), 'am Fallschirm');
  run(p, 200);
  assert(p.units.every((u) => !u.chute && Math.abs(u.y - p.ground) <= 1), 'gelandet');
  const shot = (side) => { // -1 = Kugel von links (vor dem Schild), 1 = von rechts (im Rücken)
    const s = flat();
    s.units.push({ kind: 'shield', team: 2, x: 150, y: s.ground, dir: -1, hp: 6, cooldown: 999 });
    s.shots.push({ x: 150 + side * 20, y: s.ground - 5, vx: -side * 6, vy: 0, team: 1, ammo: 'bullet', damage: 0.75, radius: 0, life: 20 });
    for (let i = 0; i < 6; i++) tickCombat(s.sim, s.units, s.shots, { 1: 'hold', 2: 'hold' });
    return s.units[0].hp;
  };
  assert.equal(shot(-1), 6, 'von vorn abgewehrt');
  assert(shot(1) < 6, 'von hinten verwundbar');
});

test('Gasfarbe kommt auch mit Grafikkarten-Mischung aus der CPU (nicht schwarz)', () => {
  for (const key of ['SMKE', 'CO2', 'STEM', 'CHLR']) {
    const px = (gpu) => {
      const sim = new Sim(60, 60);
      sim.gpuHaze = gpu;
      sim.paint(30, 30, 12, key);
      const img = new Uint8ClampedArray(60 * 60 * 4);
      sim.render(img, 'normal');
      return [...img.slice((30 * 60 + 30) * 4, (30 * 60 + 30) * 4 + 3)];
    };
    assert.deepEqual(px(true), px(false), key);
    assert(px(true)[0] > 40, key);
  }
});
