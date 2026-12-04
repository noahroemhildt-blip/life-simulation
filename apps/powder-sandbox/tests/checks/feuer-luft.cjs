// Feuer und Luft. Wahlweise (fireCfg.tpt, Schalter „Powder Toy fire“): Feuer wie im Powder Toy – v = 0,2·v + 0,9·Wind − 0,1 → Flammen steigen langsam (Endgeschwindigkeit
// 0,125 px/Schritt ≈ 7,5 px in 60 Schritten), wehen mit dem Wind und erlöschen nach 2–4 s. Standard ist das bisherige Feuer
// (tpt aus, Konvektion an); beide Systeme werden mit ihren Grenzen geprüft. Aufruf: node feuer-luft.cjs <build-dir>   (MESS=1: nur Werte ausgeben)
let seed = 99; Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const dir = process.argv[2]; const { Sim, CELL, fireCfg, airCfg } = require(dir + '/engine.js'); const { ID } = require(dir + '/elements.js');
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
const ok = (c, m) => console.log((c ? 'OK  ' : 'FEHLER ') + m), r = (v) => v.toFixed(2);
const run = () => ({ calm: blob(0), windy: blob(1), wf: wood() });
const tpt = fireCfg.tpt, cv = airCfg.convect;
fireCfg.tpt = true; airCfg.convect = 0; const T = run();
fireCfg.tpt = false; airCfg.convect = 1; const A = run();
fireCfg.tpt = tpt; airCfg.convect = cv;
for (const [n, m] of [['TPT', T], ['bisher', A]]) console.log(`${n}: Block ruhig ${m.calm.n} Flammen, Anstieg ${r(m.calm.up)} px · Wind 1: Versatz ${r(m.windy.dx)} px · Holzfeuer: Aufwind ${r(m.wf.vy)}, ${m.wf.burnt} Holzpixel verbrannt, Flammenhöhe p95 ${m.wf.p95} px`);
if (process.env.MESS) process.exit(0);
// Powder-Toy-Feuer (Messung beim Umbau: Anstieg 9,4 px, Versatz 89 px, Aufwind 0,43, verbrannt 706, p95 55 px)
ok(T.calm.n > 50, `TPT: Flammen leben noch (${T.calm.n})`);
ok(T.calm.up > 4 && T.calm.up < 16, `TPT: Flammen steigen langsam: ${r(T.calm.up)} px in 60 Schritten (4 … 16, Theorie 7,5)`);
ok(T.windy.dx > 40, `TPT: Flammen wehen mit dem Wind: Versatz ${r(T.windy.dx)} px (> 40, Advection 0,9)`);
ok(T.wf.vy < 0.8, `TPT: kein sich aufschaukelnder Aufwind über dem Holzfeuer: ${r(T.wf.vy)} (< 0,8)`);
ok(T.wf.p95 <= 75, `TPT: Flammen schießen nicht bis zur Decke: p95 ${T.wf.p95} px über dem Holz (≤ 75)`);
ok(T.wf.burnt >= 560, `TPT: Holzfeuer frisst sich ins Holz: ${T.wf.burnt} Holzpixel verbrannt (≥ 560)`);
// bisheriges Feuer (Vergleichswerte main 0eb753f: Anstieg 41,5 px, Versatz 73,2 px, Aufwind 1,01, verbrannt 759)
ok(Math.abs(A.calm.up) < 4, `bisher: Flammen bleiben am Ort: Anstieg ${r(A.calm.up)} px (|·| < 4)`);
ok(A.windy.dx > 0 && A.windy.dx < 18, `bisher: Versatz bei Wind ${r(A.windy.dx)} px (0 … 18)`);
ok(A.wf.vy < 0.35, `bisher: Aufwind ${r(A.wf.vy)} (< 0,35)`);
ok(A.wf.p95 <= 12, `bisher: Flammenhöhe p95 ${A.wf.p95} px (≤ 12)`);
ok(A.wf.burnt >= 607 && A.wf.burnt <= 911, `bisher: ${A.wf.burnt} Holzpixel verbrannt (759 ± 20 %)`);
