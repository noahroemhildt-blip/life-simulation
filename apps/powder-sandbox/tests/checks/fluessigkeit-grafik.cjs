// Flüssigkeiten werden einheitlich nach Tiefe gefärbt: gleiche Tiefe = gleiche Farbe, Oberfläche hell, nach unten dunkler
const dir = process.argv[2]; const { Sim } = require(dir + '/engine.js'); const { ID } = require(dir + '/elements.js');
const ok = (n, c) => console.log((c ? 'OK  ' : 'FEHLER ') + n);
const w = 60, h = 60;
const s = new Sim(w, h); for (let x = 0; x < w; x++) s.paint(x, h - 1, 0, 'WALL'); for (let y = 0; y < h; y++) { s.paint(0, y, 0, 'WALL'); s.paint(w - 1, y, 0, 'WALL'); }
for (let y = 20; y < h - 1; y++) for (let x = 1; x < w - 1; x++) s.place(y * w + x, ID.WATR, 22);
for (let i = 0; i < 300; i++) s.step();
const data = new Uint8ClampedArray(w * h * 4); s.render(data, 'normal');
let top = 0; for (let y = 1; y < h; y++) if (s.type[y * w + 30] === ID.WATR) { top = y; break; }
const col = (x, d) => { const o = ((top + d) * w + x) * 4; return [data[o], data[o + 1], data[o + 2]]; };
const lum = (c) => c[0] + c[1] + c[2];
let same = true; for (const d of [0, 1, 5, 12, 25]) { const c0 = col(5, d); for (let x = 6; x < w - 6; x++) { const c = col(x, d); if (c[0] !== c0[0] || c[1] !== c0[1] || c[2] !== c0[2]) same = false; } }
ok('Gleiche Tiefe = gleiche Farbe (kein Pixelrauschen)', same);
ok('Oberflächenrand heller als Tiefe 5', lum(col(30, 0)) > lum(col(30, 5)));
ok('Tiefe 25 dunkler als Tiefe 5', lum(col(30, 25)) < lum(col(30, 5)) - 40);
ok('Tiefe 5 dunkler als Tiefe 1', lum(col(30, 5)) < lum(col(30, 1)));
ok('Farbton bleibt blau (B > G > R)', col(30, 25)[2] > col(30, 25)[1] && col(30, 25)[1] > col(30, 25)[0]);
// Wasser unter einem Block ist sofort dunkel (kein heller Oberflächenrand), offene Oberfläche daneben bleibt hell
{
  const w2 = 60, h2 = 40, q = new Sim(w2, h2);
  for (let y = 10; y < 30; y++) for (let x = 5; x < 55; x++) q.place(y * w2 + x, ID.WATR, 22);
  for (let x = 5; x < 25; x++) q.place(9 * w2 + x, ID.STNE, 22);
  const d2 = new Uint8ClampedArray(w2 * h2 * 4); q.render(d2, 'normal');
  const L = (x, y) => { const o = (y * w2 + x) * 4; return d2[o] + d2[o + 1] + d2[o + 2]; };
  ok('Wasser direkt unter einem Block ist dunkel (wie in der Tiefe)', L(15, 10) < L(40, 10) - 100 && L(15, 10) < L(40, 12));
  ok('Unter dem Block wird es mit der Tiefe weiter dunkler', L(15, 25) < L(15, 10));
}
// Heiße Flüssigkeit: bleibt einheitlich nach Tiefe gefärbt (kein Pixelrauschen), glüht nur durch Temperatur
{
  const w3 = 40, h3 = 40, q = new Sim(w3, h3);
  for (let y = 10; y < 30; y++) for (let x = 5; x < 35; x++) { q.place(y * w3 + x, ID.OIL, 22); q.temp[y * w3 + x] = 600; }
  const d3 = new Uint8ClampedArray(w3 * h3 * 4); q.render(d3, 'normal');
  const o = (x, y) => (y * w3 + x) * 4; let same = true;
  for (const y of [15, 20, 25]) for (let x = 12; x < 28; x++) if (d3[o(x, y)] !== d3[o(20, y)] || d3[o(x, y) + 2] !== d3[o(20, y) + 2]) same = false;
  ok('Heißes Öl: gleiche Tiefe = gleiche Farbe', same);
}
