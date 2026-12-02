// Rohrstrahl: Druck wird am geschlossenen Ende eines Rohrs (Wände, hohler Innenraum) erzeugt und tritt rechts aus.
// Gemessen wird die Luftgeschwindigkeit auf Halbkreisen um die Mündung: Winkelverteilung (0° = geradeaus), Reichweite und Wirbel.
// Aufruf: node strahl.cjs <build-dir>
let seed = 777; Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const dir = process.argv[2]; const { Sim, airCfg } = require(dir + '/engine.js');
for (const kv of (process.env.CFG || '').split(',').filter(Boolean)) { const [k, v] = kv.split('='); airCfg[k] = +v; } /* Stellschrauben zum Ausprobieren, z. B. CFG=jet=0.5,wallRest=0.4 */  const { ID } = require(dir + '/elements.js');
const w = 480, h = 320, CELL = 8, s = new Sim(w, h);
const cy = 160, x0 = 40, x1 = 200, half = 12; // Rohr: Innenhöhe 2*half px, Mündung bei x1
for (let x = x0; x <= x1; x++) for (let t = 0; t < 6; t++) { s.place((cy - half - 1 - t) * w + x, ID.WALL, 22); s.place((cy + half + t) * w + x, ID.WALL, 22); }
for (let y = cy - half - 6; y < cy + half + 6; y++) for (let t = 0; t < 6; t++) s.place(y * w + x0 - 1 - t, ID.WALL, 22);
const cwid = s.cw, mx = x1 / CELL, my = cy / CELL;
const at = (arr, x, y) => arr[Math.round(y) * cwid + Math.round(x)];
const speed = (cx, cy2) => Math.hypot(at(s.vx, cx, cy2), at(s.vy, cx, cy2));
const R = [6, 12, 18]; const ANG = [0, 6, 12, 20, 30, 45, 60, 80];
const prof = () => R.map((r) => ANG.map((a) => { const t = a * Math.PI / 180; return (speed(mx + r * Math.cos(t), my + r * Math.sin(t)) + speed(mx + r * Math.cos(t), my - r * Math.sin(t))) / 2; }));
let acc = R.map(() => ANG.map(() => 0)), n = 0, maxv = 0;
for (let f = 0; f < 260; f++) {
  for (let y = cy - half; y < cy + half; y += 4) s.addPressure(x0 + 12, y, 1.2); // Druckquelle am geschlossenen Ende
  s.step();
  if (f >= 120) { const p = prof(); for (let i = 0; i < R.length; i++) for (let j = 0; j < ANG.length; j++) acc[i][j] += p[i][j]; n++; }
  for (let c = 0; c < s.vx.length; c++) maxv = Math.max(maxv, Math.abs(s.vx[c]), Math.abs(s.vy[c]));
}
console.log('Luftgeschwindigkeit (Mittel über 140 Schritte) auf Halbkreisen um die Mündung, Winkel 0/6/12/20/30/45/60/80°:');
R.forEach((r, i) => { const row = acc[i].map((v) => v / n); console.log('  r=' + String(r).padStart(2) + ' Zellen: ' + row.map((v) => v.toFixed(3).padStart(7)).join(' ') + '   seitlich(60°)/vorn(0°) = ' + (row[6] / row[0]).toFixed(2)); });
// Strahlbreite: Winkel, bei dem die Geschwindigkeit auf die Hälfte des Wertes geradeaus fällt (bei r=12)
const row = acc[1].map((v) => v / n); let half50 = 90; for (let j = 1; j < ANG.length; j++) if (row[j] < row[0] * 0.5) { half50 = ANG[j - 1] + (ANG[j] - ANG[j - 1]) * (row[j - 1] - row[0] * 0.5) / (row[j - 1] - row[j]); break; }
console.log('Halbwertswinkel (r=12): ' + half50.toFixed(0) + '°   Höchstgeschwindigkeit überall: ' + maxv.toFixed(2));
if (process.env.DUMP) { // Geschwindigkeits-, Druck- und Wandfeld zum Anschauen (Float32: Breite, Höhe, dann vx, vy, Druck, Wand)
  const hdr = new Float32Array([s.cw, s.ch]); const body = new Float32Array(s.cw * s.ch * 4);
  for (let c = 0; c < s.cw * s.ch; c++) { body[c] = s.vx[c]; body[c + s.cw * s.ch] = s.vy[c]; body[c + 2 * s.cw * s.ch] = s.pres[c]; body[c + 3 * s.cw * s.ch] = s.block[c]; }
  require('fs').writeFileSync(process.env.DUMP, Buffer.concat([Buffer.from(hdr.buffer), Buffer.from(body.buffer)]));
}
