// Feuer und Luft: Flammen bleiben am Ort (kaum Auftrieb), wehen nur bei kräftigem Wind schwach mit, schieben die Luft kaum an,
// und Holzfeuer breitet sich weiter aus. Aufruf: node feuer-luft.cjs <build-dir>   (MESS=1: nur Werte ausgeben)
let seed = 99; Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const dir = process.argv[2]; const { Sim, CELL, fireCfg } = require(dir + '/engine.js'); const { ID } = require(dir + '/elements.js');
const W = 200, H = 140, TOP = 100, cw = Math.ceil(W / CELL);
const box = () => { const s = new Sim(W, H); for (let x = 0; x < W; x++) { s.paint(x, H - 1, 0, 'WALL'); s.paint(x, 0, 0, 'WALL'); } for (let y = 0; y < H; y++) { s.paint(0, y, 0, 'WALL'); s.paint(W - 1, y, 0, 'WALL'); } return s; };
const wind = (s, v) => { for (let c = 0; c < s.vx.length; c++) s.vx[c] = v; };
// A) Bewegung: Flammenblock 16 × 16 ohne Ausbreitung und ohne Ansteckung, mittlere Verschiebung der Flammenpixel nach 60 Schritten
const blob = (v) => {
  const sp = fireCfg.spread, em = fireCfg.empty; fireCfg.spread = 0; fireCfg.empty = 0; seed = 7;
  const s = box(); for (let y = 60; y < 76; y++) for (let x = 92; x < 108; x++) { s.place(y * W + x, ID.FIRE, 1100); s.life[y * W + x] = 400; }
  for (let t = 0; t < 60; t++) { if (v) wind(s, v); s.step(); }
  let n = 0, mx = 0, my = 0; for (let i = 0; i < W * H; i++) if (s.type[i] === ID.FIRE) { n++; mx += i % W; my += (i / W) | 0; }
  fireCfg.spread = sp; fireCfg.empty = em; return { n, up: n ? 67.5 - my / n : 0, dx: n ? mx / n - 99.5 : 0 };
};
// B) Holzfeuer: Aufwind drei Luftzellen über der Flamme und Ausbreitung ins Holz
const wood = () => {
  seed = 99; const s = box(); for (let y = TOP; y < H - 1; y++) for (let x = 90; x < 110; x++) s.place(y * W + x, ID.WOOD, 22); for (let x = 90; x < 110; x++) s.place((TOP - 1) * W + x, ID.FIRE, 1000);
  let vy = 0; const c = ((((TOP - 1) / CELL) | 0) - 3) * cw + ((100 / CELL) | 0);
  const hs = []; // C) Flammenhöhe über dem Holz (heiße Flammen dürfen nicht durch die Rauchsäule nach oben sortiert werden)
  for (let t = 1; t <= 220; t++) { s.step(); if (t > 60) vy = Math.max(vy, -s.vy[c]); if (t > 60 && t % 10 === 0) for (let i = 0; i < W * H; i++) if (s.type[i] === ID.FIRE && ((i / W) | 0) < TOP) hs.push(TOP - ((i / W) | 0)); }
  hs.sort((a, b) => a - b); const p95 = hs.length ? hs[(hs.length * 0.95) | 0] : 0; if (process.env.MESS) console.log("Flammen über Holz", hs.length, "p50", hs[hs.length >> 1]);
  let burnt = 0; for (let y = TOP; y < H - 1; y++) for (let x = 90; x < 110; x++) if (s.type[y * W + x] !== ID.WOOD) burnt++;
  return { vy, burnt, p95 };
};
const calm = blob(0), windy = blob(1), wf = wood(), r = (v) => v.toFixed(2);
console.log(`Block ruhig: ${calm.n} Flammen, Anstieg ${r(calm.up)} px · Wind 1: Versatz ${r(windy.dx)} px (Luft legt dabei ${60 * 3} px zurück) · Holzfeuer: Aufwind ${r(wf.vy)}, ${wf.burnt} Holzpixel verbrannt, Flammenhöhe p95 ${wf.p95} px`);
if (process.env.MESS) process.exit(0);
// Vergleichswerte vor der Änderung (main 0eb753f): Anstieg 41,5 px, Versatz 73,2 px, Aufwind 1,01, verbrannt 759. Ziele: Anstieg < 1/10, Versatz < 1/4, Aufwind < 1/5, Ausbreitung ±20 %
const ok = (c, m) => console.log((c ? 'OK  ' : 'FEHLER ') + m);
ok(calm.n > 50, `Flammen leben noch (${calm.n})`);
ok(Math.abs(calm.up) < 4, `Flammen bleiben am Ort: Anstieg in ruhiger Luft ${r(calm.up)} px (|·| < 4, vorher 41,5)`);
ok(windy.dx > 0 && windy.dx < 18, `bei Wind neigen sie sich nur schwach in Windrichtung: Versatz ${r(windy.dx)} px (0 … 18, vorher 73,2)`);
ok(wf.vy < 0.35, `Flammen schieben die Luft kaum: Aufwind drei Zellen darüber ${r(wf.vy)} (< 0,35, vorher 1,01; der Rest kommt vom aufsteigenden Rauch)`);
ok(wf.p95 <= 12, `Flammen steigen nicht durch den Rauch auf: 95 % liegen höchstens ${wf.p95} px über dem Holz (≤ 12, vorher 19)`);
ok(wf.burnt >= 607 && wf.burnt <= 911, `Holzfeuer breitet sich wie bisher aus: ${wf.burnt} Holzpixel verbrannt (759 ± 20 %)`);
