// Realistisches Feuer: heißes Gas steigt auf und kühlt durch Strahlung aus, Flammen neigen sich im Wind, ein Brand zieht Luft nach (Kamin),
// brennender Brennstoff bleibt als Glutkörper liegen und gibt Flammen nach oben ab, Hitze strahlt auf Brennstoff in einigen Pixeln Abstand.
// Aufruf: node feuer-luft.cjs <build-dir>   (MESS=1: nur Werte ausgeben)
let seed = 99; Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const dir = process.argv[2]; const { Sim, CELL, fireCfg } = require(dir + '/engine.js'); const { ID } = require(dir + '/elements.js');
const W = 200, H = 140, TOP = 100, cw = Math.ceil(W / CELL);
const box = () => { const s = new Sim(W, H); for (let x = 0; x < W; x++) { s.paint(x, H - 1, 0, 'WALL'); s.paint(x, 0, 0, 'WALL'); } for (let y = 0; y < H; y++) { s.paint(0, y, 0, 'WALL'); s.paint(W - 1, y, 0, 'WALL'); } return s; };
const wind = (s, v) => { for (let c = 0; c < s.vx.length; c++) s.vx[c] = v; };
// A) freier Flammenball (heißes Gas, ohne Brennstoff und ohne Ansteckung): Lage nach 12 und Zahl nach 120 Schritten
const blob = (v) => {
  const sp = fireCfg.spread; fireCfg.spread = 0; seed = 7;
  const s = box(); for (let y = 60; y < 76; y++) for (let x = 92; x < 108; x++) if (Math.random() < 0.3) { s.place(y * W + x, ID.FIRE, 1100); s.life[y * W + x] = 400; }
  let n12 = 0, up12 = 0, dx12 = 0;
  for (let t = 1; t <= 120; t++) {
    if (v) wind(s, v); s.step();
    if (t === 12) { let my = 0, mx = 0; for (let i = 0; i < W * H; i++) if (s.type[i] === ID.FIRE) { n12++; mx += i % W; my += (i / W) | 0; } up12 = n12 ? 67.5 - my / n12 : 0; dx12 = n12 ? mx / n12 - 99.5 : 0; }
  }
  let n120 = 0; for (let i = 0; i < W * H; i++) if (s.type[i] === ID.FIRE) n120++;
  fireCfg.spread = sp; return { n12, up12, dx12, n120 };
};
// B) Holzfeuer: Aufwind über der Flamme, Ausbreitung ins Holz, Flammenhöhe, Glutkörper
const wood = () => {
  seed = 99; const s = box(); for (let y = TOP; y < H - 1; y++) for (let x = 90; x < 110; x++) s.place(y * W + x, ID.WOOD, 22); for (let x = 90; x < 110; x++) s.place((TOP - 1) * W + x, ID.FIRE, 1000);
  let vy = 0; const c = ((((TOP - 1) / CELL) | 0) - 3) * cw + ((100 / CELL) | 0);
  const hs = []; let embers = 0;
  for (let t = 1; t <= 220; t++) {
    s.step(); if (t > 20) vy = Math.max(vy, -s.vy[c]);
    if (t > 60 && t % 10 === 0) for (let i = 0; i < W * H; i++) if (s.type[i] === ID.FIRE) { if (s.ctype[i]) embers++; else if (((i / W) | 0) < TOP) hs.push(TOP - ((i / W) | 0)); }
  }
  hs.sort((a, b) => a - b); const p50 = hs.length ? hs[hs.length >> 1] : 0, p95 = hs.length ? hs[(hs.length * 0.95) | 0] : 0;
  let burnt = 0; for (let y = TOP; y < H - 1; y++) for (let x = 90; x < 110; x++) if (s.type[y * W + x] !== ID.WOOD) burnt++;
  return { vy, burnt, p50, p95, embers };
};
// C) Strahlung: Stein 5 Pixel neben einem brennenden Holzstapel erwärmt sich, ein Stein 45 Pixel weiter nicht (Wärmestrahlung, kein Flammenkontakt)
const radiation = () => {
  seed = 5; const s = box();
  for (let y = 110; y < H - 1; y++) for (let x = 90; x < 110; x++) s.place(y * W + x, ID.WOOD, 22);
  for (let y = 120; y < H - 1; y++) { for (let x = 115; x < 119; x++) s.place(y * W + x, ID.STNE, 22); for (let x = 160; x < 164; x++) s.place(y * W + x, ID.STNE, 22); }
  for (let x = 90; x < 110; x += 3) s.ignite(110 * W + x, x, 110);
  let near = 0, far = 0; for (let t = 0; t < 300; t++) { s.step(); for (let y = 120; y < H - 1; y++) { near = Math.max(near, s.temp[y * W + 115]); far = Math.max(far, s.temp[y * W + 160]); } }
  return { near, far };
};
// D) Luftmangel: Flamme ohne freie Nachbarzelle (Temperatur festgehalten, damit nur der Luftmangel zählt) erlischt früher
const smother = () => {
  const life = (starve) => { seed = 3; const st = fireCfg.starve; fireCfg.starve = starve; const s = box(); const x = 100, y = 70;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) s.place((y + dy) * W + x + dx, ID.WALL, 22);
    s.place(y * W + x, ID.FIRE, 1000); s.life[y * W + x] = 300;
    let t = 1; for (; t <= 300; t++) { s.temp[y * W + x] = 900; s.step(); if (s.type[y * W + x] !== ID.FIRE) break; } fireCfg.starve = st; return t; };
  const a = [], b = []; for (let k = 0; k < 5; k++) { a.push(life(1)); b.push(life(0)); }
  return { starved: a.reduce((p, q) => p + q) / 5, free: b.reduce((p, q) => p + q) / 5 };
};
const calm = blob(0), windy = blob(1), wf = wood(), rad = radiation(), sm = smother(), r = (v) => v.toFixed(2);
console.log(`Flammenball: nach 12 Schritten ${calm.n12} Flammen, Anstieg ${r(calm.up12)} px, nach 120 Schritten ${calm.n120} · Wind 1: Versatz ${r(windy.dx12)} px · Holzfeuer: Aufwind ${r(wf.vy)}, ${wf.burnt} Holzpixel verbrannt, Flammenhöhe p50 ${wf.p50} / p95 ${wf.p95} px, Glutpixel ${wf.embers} · Stein nah ${rad.near.toFixed(0)} °C / fern ${rad.far.toFixed(0)} °C · Flamme ohne Luft ${r(sm.starved)} / mit Luftzufuhr (ungedrosselt) ${r(sm.free)} Schritte`);
if (process.env.MESS) process.exit(0);
const ok = (c, m) => console.log((c ? 'OK  ' : 'FEHLER ') + m);
ok(calm.n12 > 40, `Flammenball lebt noch nach 12 Schritten (${calm.n12})`);
ok(calm.up12 > 3, `heißes Gas steigt auf: Anstieg nach 12 Schritten ${r(calm.up12)} px (> 3)`);
ok(calm.n120 < calm.n12 * 0.1, `Flammen kühlen aus und erlöschen: nach 120 Schritten ${calm.n120} von ${calm.n12} übrig (< 10 %)`);
ok(windy.dx12 > calm.dx12 + 1, `im Wind neigen sich die Flammen mit: Versatz ${r(windy.dx12)} px gegenüber ${r(calm.dx12)} px ohne Wind`);
ok(wf.vy > 0.35, `der Brand zieht Luft nach oben (Kamin): Aufwind drei Zellen über der Flamme ${r(wf.vy)} (> 0,35)`);
ok(wf.p50 >= 4 && wf.p95 <= 60, `Flammenzungen steigen über das Holz: Median ${wf.p50} px, 95 % höchstens ${wf.p95} px (4 … 60)`);
ok(wf.burnt >= 300, `Holzfeuer breitet sich im Holz aus: ${wf.burnt} Holzpixel verbrannt (≥ 300)`);
ok(wf.embers > 0, `brennendes Holz bleibt als Glutkörper liegen (${wf.embers} Glutpixel gezählt)`);
ok(rad.near > 100 && rad.far < 40, `Strahlung heizt in der Nähe, nicht in der Ferne: Stein nah ${rad.near.toFixed(0)} °C (> 100), fern ${rad.far.toFixed(0)} °C (< 40)`);
ok(sm.starved < sm.free * 0.6, `Luftmangel: Flamme ohne freie Nachbarzelle erlischt früher (${r(sm.starved)} gegenüber ${r(sm.free)} Schritten)`);
