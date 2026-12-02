// Luftschritt: Zeit je updateAir/step in einer großen Welt mit Rohrstrahl und verstreuten Druckstößen, plus Prüfsumme der Felder
// (Optimierungen, die das Verhalten nicht ändern sollen, müssen dieselbe Prüfsumme liefern). Aufruf: node luft-zeit.cjs <build-dir>
let seed = 4242; Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const dir = process.argv[2]; const { Sim } = require(dir + '/engine.js'); const { ID } = require(dir + '/elements.js');
const w = +(process.env.W || 960), h = +(process.env.H || 544), s = new Sim(w, h);
for (let x = 0; x < w; x++) { for (let t = 0; t < 3; t++) s.place((h - 1 - t) * w + x, ID.WALL, 22); }
const cy = 300, x0 = 60, x1 = 300, half = 12;
for (let x = x0; x <= x1; x++) for (let t = 0; t < 6; t++) { s.place((cy - half - 1 - t) * w + x, ID.WALL, 22); s.place((cy + half + t) * w + x, ID.WALL, 22); }
for (let y = cy - half - 6; y < cy + half + 6; y++) for (let t = 0; t < 6; t++) s.place(y * w + x0 - 1 - t, ID.WALL, 22);
for (let x = 500; x < 900; x++) for (let y = 380; y < 440; y++) if ((x * 7 + y * 13) % 5 < 2) s.place(y * w + x, ID.SAND, 22);
let air = 0, tot = 0; const o = s.updateAir.bind(s); s.updateAir = function () { const t = process.hrtime.bigint(); o(); air += Number(process.hrtime.bigint() - t); };
const N = +(process.env.N || 300);
for (let f = 0; f < N; f++) {
  if (f < 200) for (let y = cy - half; y < cy + half; y += 4) s.addPressure(x0 + 12, y, 1.2);
  if (f % 40 === 5) s.addPressure(600, 200, 60);
  const t = process.hrtime.bigint(); s.step(); tot += Number(process.hrtime.bigint() - t);
}
let hsh = 0; const mix = (arr) => { for (let c = 0; c < arr.length; c++) hsh = (Math.imul(hsh, 31) + Math.round(arr[c] * 1e6)) | 0; };
mix(s.vx); mix(s.vy); mix(s.pres); mix(s.hv);
console.log(`updateAir ${(air / N / 1e6).toFixed(3)} ms/Schritt   step gesamt ${(tot / N / 1e6).toFixed(3)} ms   Prüfsumme ${hsh}`);
