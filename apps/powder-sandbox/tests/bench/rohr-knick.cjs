// Rohr mit Knick (L-Form): ein Druckstoß muss um die Ecke laufen. Verglichen wird der Höchstdruck am Ausgang des senkrechten Teils.
let seed = 99; Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const dir = process.argv[2]; const { Sim, airCfg } = require(dir + '/engine.js'); const { ID } = require(dir + '/elements.js');
for (const kv of (process.env.CFG || '').split(',').filter(Boolean)) { const [k, v] = kv.split('='); airCfg[k] = +v; }
const w = 400, h = 320, s = new Sim(w, h), half = 12;
const box = (xa, ya, xb, yb) => { for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) s.place(y * w + x, ID.WALL, 22); };
// waagerecht: x 40..240, Innenraum y 200±12; senkrecht nach oben bei x 240±12 bis y 60 (offenes Ende oben)
box(34, 200 - half - 6, 240 - half - 1, 200 - half - 1); box(34, 200 + half, 240 + half + 6, 200 + half + 5); box(34, 200 - half - 6, 39, 200 + half + 5);
box(240 - half - 6, 60, 240 - half - 1, 200 - half - 1); box(240 + half + 1, 60, 240 + half + 6, 200 + half + 5);
const cw = s.cw, N = cw * s.ch, pk = new Float32Array(N);
s.blast(70, 200, 80);
for (let f = 0; f < 160; f++) { s.step(); for (let c = 0; c < N; c++) if (s.pres[c] > pk[c]) pk[c] = s.pres[c]; }
const at = (x, y) => pk[Math.round(y / 8) * cw + Math.round(x / 8)];
console.log('Höchstdruck: vor dem Knick ' + at(180, 200).toFixed(2) + ' · hinter dem Knick ' + at(240, 150).toFixed(2) + ' · Ausgang oben ' + at(240, 80).toFixed(2) + ' · davor im Freien ' + at(240, 40).toFixed(2));
