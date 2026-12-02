// Druckstoß im Rohr: Ein einzelner Knall am geschlossenen Ende, Messung des Höchstdrucks und der Höchstgeschwindigkeit auf Halbkreisen um die Mündung.
// Aufruf: node strahl-puls.cjs <build-dir>   (CFG=jet=0.5,wallRest=0.3 setzt Stellschrauben; DUMP=datei schreibt Felder)
let seed = 4242; Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const dir = process.argv[2]; const { Sim, airCfg } = require(dir + '/engine.js'); const { ID } = require(dir + '/elements.js');
for (const kv of (process.env.CFG || '').split(',').filter(Boolean)) { const [k, v] = kv.split('='); airCfg[k] = +v; }
const w = 480, h = 320, CELL = 8, s = new Sim(w, h);
const cy = 160, x0 = 40, x1 = 200, half = 12;
for (let x = x0; x <= x1; x++) for (let t = 0; t < 6; t++) { s.place((cy - half - 1 - t) * w + x, ID.WALL, 22); s.place((cy + half + t) * w + x, ID.WALL, 22); }
for (let y = cy - half - 6; y < cy + half + 6; y++) for (let t = 0; t < 6; t++) s.place(y * w + x0 - 1 - t, ID.WALL, 22);
const cw = s.cw, N = cw * s.ch, mx = x1 / CELL, my = cy / CELL;
const pk = new Float32Array(N), vk = new Float32Array(N), vxk = new Float32Array(N);
s.blast(x0 + 20, cy, 80);
for (let f = 0; f < 140; f++) {
  s.step();
  for (let c = 0; c < N; c++) { const p = s.pres[c]; if (p > pk[c]) pk[c] = p; const sp = Math.hypot(s.vx[c], s.vy[c]); if (sp > vk[c]) vk[c] = sp; if (s.vx[c] > vxk[c]) vxk[c] = s.vx[c]; }
}
const at = (a, x, y) => a[Math.round(y) * cw + Math.round(x)];
const ANG = [0, 15, 30, 45, 60, 80], R = [6, 12, 18];
const row = (a, r) => ANG.map((g) => { const t = g * Math.PI / 180; return (at(a, mx + r * Math.cos(t), my + r * Math.sin(t)) + at(a, mx + r * Math.cos(t), my - r * Math.sin(t))) / 2; });
console.log('Höchstdruck auf Halbkreisen um die Mündung, Winkel ' + ANG.join('/') + '°:');
for (const r of R) { const v = row(pk, r); console.log('  r=' + String(r).padStart(2) + ': ' + v.map((x) => x.toFixed(2).padStart(7)).join(' ') + '   60°/0° = ' + (v[4] / v[0]).toFixed(2)); }
console.log('Höchstgeschwindigkeit:');
for (const r of R) { const v = row(vk, r); console.log('  r=' + String(r).padStart(2) + ': ' + v.map((x) => x.toFixed(2).padStart(7)).join(' ') + '   60°/0° = ' + (v[4] / v[0]).toFixed(2)); }
const v12 = row(pk, 12); let ha = 80; for (let j = 1; j < ANG.length; j++) if (v12[j] < v12[0] * 0.5) { ha = ANG[j - 1] + (ANG[j] - ANG[j - 1]) * (v12[j - 1] - v12[0] * 0.5) / (v12[j - 1] - v12[j]); break; }
console.log('Halbwertswinkel des Höchstdrucks (r=12): ' + ha.toFixed(0) + '°');
let mxp = 0, mnp = 0; for (let c = 0; c < N; c++) { mxp = Math.max(mxp, s.pres[c]); mnp = Math.min(mnp, s.pres[c]); }
console.log('Rest nach 140 Schritten: Druck max ' + mxp.toFixed(2) + ', min ' + mnp.toFixed(2));
if (process.env.DUMP) { const f = new Float32Array(2 + N * 4); f[0] = cw; f[1] = s.ch; for (let c = 0; c < N; c++) { f[2 + c] = vxk[c]; f[2 + N + c] = vk[c]; f[2 + 2 * N + c] = pk[c]; f[2 + 3 * N + c] = s.block[c]; } require('fs').writeFileSync(process.env.DUMP, Buffer.from(f.buffer)); }
