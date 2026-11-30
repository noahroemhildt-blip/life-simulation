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
