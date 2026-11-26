// Wasser und Öl, zufällig gemischt, müssen sich schichten (Öl oben)
const dir = process.argv[2]; const { Sim } = require(dir + '/engine.js'); const { ID } = require(dir + '/elements.js');
const ok = (n, c) => console.log((c ? 'OK  ' : 'FEHLER ') + n); const w = 60, h = 40;
const q = new Sim(w, h); for (let x = 0; x < w; x++) q.paint(x, h - 1, 0, 'WALL'); for (let y = 0; y < h; y++) { q.paint(0, y, 0, 'WALL'); q.paint(w - 1, y, 0, 'WALL'); }
for (let y = h - 21; y < h - 1; y++) for (let x = 1; x < w - 1; x++) q.place(y * w + x, ((x * 7 + y * 13) % 5 < 2) ? ID.WATR : ID.OIL, 22);
const cnt = () => { let a = 0, b = 0; for (let i = 0; i < w * h; i++) { if (q.type[i] === ID.WATR) a++; if (q.type[i] === ID.OIL) b++; } return [a, b].join('/'); };
const c0 = cnt(); for (let k = 0; k < 600; k++) q.step();
let under = 0; for (let x = 1; x < w - 1; x++) { let seen = false; for (let y = 1; y < h - 1; y++) { const t = q.type[y * w + x]; if (t === ID.WATR) seen = true; else if (t === ID.OIL && seen) under++; } }
ok('Öl liegt vollständig über dem Wasser (falsch liegend: ' + under + ')', under === 0);
ok('Mengen bleiben erhalten', cnt() === c0);
