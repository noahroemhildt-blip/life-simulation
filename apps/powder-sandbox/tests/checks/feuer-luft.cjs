// Feuer 1:1 nach dem Powder Toy (FIRE.cpp, WATR.cpp, CO2.cpp, COAL.cpp, WOOD.cpp, Simulation.cpp): Zündung im 5×5-Umfeld mit (F + 10·Druck)/1000,
// Brennstoff wird selbst zur Flamme, Lebensdauer 120–169 / 180–259, bei Ende < 352 °C Rauch, Wasser/CO₂ löschen, Luft zieht Flamme hoch (Auftrieb −0,1), Kohle brennt langsam.
// Aufruf: node feuer-luft.cjs <build-dir>   (MESS=1: nur Werte ausgeben)
let seed = 99; Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const dir = process.argv[2]; const { Sim, CELL } = require(dir + '/engine.js'); const { ID } = require(dir + '/elements.js'); const { FLAM } = require(dir + '/fire.js');
const W = 200, H = 140;
const box = () => { const s = new Sim(W, H); for (let x = 0; x < W; x++) { s.paint(x, H - 1, 0, 'WALL'); s.paint(x, 0, 0, 'WALL'); } for (let y = 0; y < H; y++) { s.paint(0, y, 0, 'WALL'); s.paint(W - 1, y, 0, 'WALL'); } return s; };
const count = (s, t) => { let n = 0; for (let i = 0; i < W * H; i++) if (s.type[i] === t) n++; return n; };
// A) Lebensdauer: eine einzelne Flamme (kein Brennstoff) lebt 120–169 Schritte, danach Rauch (kälter als 352 °C), Rauch 250–269 Schritte
const lifeSpan = () => {
  const out = []; let smoke = 0;
  for (let k = 0; k < 8; k++) {
    seed = 10 + k; const s = box(); const i = 70 * W + 100; s.place(i, ID.FIRE, 422); let t = 0, at = -1;
    for (; t < 400; t++) { s.step(); if (count(s, ID.FIRE) === 0) { at = t + 1; break; } }
    out.push(at); smoke += count(s, ID.SMKE);
  }
  return { min: Math.min(...out), max: Math.max(...out), smoke };
};
// B) Zündung: Holzstapel, ein Flammenpixel daneben; Brennstoff wird selbst zur Flamme (Holzpixel verschwinden), Ausbreitung innerhalb von 400 Schritten
const woodFire = () => {
  seed = 99; const s = box(); for (let y = 100; y < H - 1; y++) for (let x = 90; x < 110; x++) s.place(y * W + x, ID.WOOD, 22);
  for (let x = 90; x < 110; x += 4) s.place(99 * W + x, ID.FIRE, 600);
  let peak = 0, w0 = count(s, ID.WOOD);
  for (let t = 1; t <= 600; t++) { s.step(); peak = Math.max(peak, count(s, ID.FIRE)); }
  return { burnt: w0 - count(s, ID.WOOD), peak, left: count(s, ID.FIRE), smoke: count(s, ID.SMKE), ash: count(s, ID.ASH) };
};
// C) Zündwahrscheinlichkeit: Flamme neben genau einem Holzpixel (F = 20 → 2 % je Schritt): über viele Versuche gemessen
const ignition = () => {
  let hit = 0, n = 0;
  for (let k = 0; k < 300; k++) {
    seed = 1000 + k; const s = box(); s.place(70 * W + 100, ID.WOOD, 22); const f = 70 * W + 101; s.place(f, ID.FIRE, 700); s.life[f] = 169; s.temp[f] = 700; s.pvx[f] = 0;
    // Flamme festhalten: Temperatur hoch und Wand um sie, damit sie nicht wegsteigt; nur 1 Schritt prüfen
    s.step(); n++; if (s.type[70 * W + 100] !== ID.WOOD) hit++;
  }
  return hit / n;
};
// D) Löschen: Wasser neben der Flamme löscht sie sofort; CO₂ ebenso
const extinguish = (key) => { seed = 5; const s = box(); s.place(70 * W + 100, ID.FIRE, 700); s.life[70 * W + 100] = 150; s.paint(101, 70, 0, key); s.step(); return count(s, ID.FIRE) === 0; };
// E) Aufstieg: eine Wolke aus Flammen steigt im Mittel auf (Auftrieb −0,1 plus Heißluft)
const rise = () => {
  seed = 7; const s = box(); for (let y = 80; y < 90; y++) for (let x = 95; x < 105; x++) if (Math.random() < 0.5) { s.place(y * W + x, ID.FIRE, 900); s.life[y * W + x] = 160; }
  const mean = () => { let n = 0, my = 0; for (let i = 0; i < W * H; i++) if (s.type[i] === ID.FIRE) { n++; my += (i / W) | 0; } return n ? my / n : NaN; };
  const y0 = mean(); for (let t = 0; t < 30; t++) s.step(); return { y0, y30: mean() };
};
// F) Kohle: nur von Flammen angesteckt (1/500 je Schritt), brennt dann 99 Schritte und setzt dabei Flammen
const coal = () => {
  seed = 3; const s = box(); s.place(70 * W + 100, ID.COAL, 22); const before = count(s, ID.COAL);
  for (let t = 0; t < 50; t++) s.step(); const calm = count(s, ID.COAL);          // ohne Flamme bleibt sie liegen
  s.life[70 * W + 100] = 99; s.wakeRect(98, 68, 102, 72); let fire = 0; for (let t = 0; t < 120; t++) { s.step(); fire = Math.max(fire, count(s, ID.FIRE)); }
  return { before, calm, fire, after: count(s, ID.COAL) };
};
const ls = lifeSpan(), wf = woodFire(), ig = ignition(), rs = rise(), co = coal(), wa = extinguish('WATR'), c2 = extinguish('CO2'), r = (v) => v.toFixed(2);
console.log(`Lebensdauer ${ls.min}…${ls.max}, Rauch danach ${ls.smoke} · Holzstapel: ${wf.burnt} Holzpixel verbrannt, Spitze ${wf.peak} Flammen, Rest ${wf.left}, Rauch ${wf.smoke}, Asche ${wf.ash} · Zündung ${r(ig)} je Schritt (F=20 → 0,02 erwartet) · Aufstieg ${r(rs.y0)} → ${r(rs.y30)} · Kohle ${JSON.stringify(co)}`);
if (process.env.MESS) process.exit(0);
const ok = (c, m) => console.log((c ? 'OK  ' : 'FEHLER ') + m);
ok(FLAM[ID.WOOD] === 20 && FLAM[ID.GAS] === 600 && FLAM[ID.NITR] === 1000, `Flammbarkeit wie im Powder Toy: Holz ${FLAM[ID.WOOD]}, Methan ${FLAM[ID.GAS]}, Nitroglyzerin ${FLAM[ID.NITR]}`);
ok(ls.min >= 120 && ls.max <= 175 && ls.smoke > 0, `Flamme lebt 120–169 Schritte (gemessen ${ls.min}…${ls.max}) und wird danach Rauch (${ls.smoke} Rauchpixel)`);
ok(ig > 0.005 && ig < 0.06, `Zündung ≈ F/1000 je Schritt: ${r(ig)} (Holz F = 20 → 0,02)`);
ok(wf.burnt >= 120 && wf.peak > 30, `Holzstapel brennt: ${wf.burnt} Holzpixel brannten ab, Spitze ${wf.peak} Flammen`);
ok(wf.ash === 0, `kein Ascherest wie im Powder Toy (${wf.ash} Asche)`);
ok(wa && c2, `Wasser und CO₂ löschen die Flamme sofort (Wasser ${wa}, CO₂ ${c2})`);
ok(rs.y30 < rs.y0 - 1, `Flammen steigen auf: mittlere Zeile ${r(rs.y0)} → ${r(rs.y30)} nach 30 Schritten`);
ok(co.calm === co.before && co.fire >= 1 && co.after === 0, `Kohle: ohne Flamme unverändert (${co.calm}), angesteckt brennt sie (Flammen ${co.fire}) und verschwindet (${co.after})`);
