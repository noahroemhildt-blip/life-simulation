const dir = process.argv[2];
const { Sim, CELL } = require(dir + '/engine.js');
function run(key, n, steps, w=200, h=120) {
  const s = new Sim(w, h);
  // Boden
  s.paint(w/2, h-3, 1, 'WALL');
  for (let x = 0; x < w; x++) for (let y = h-4; y < h; y++) { s.type[y*w+x] = 0; }
  const idW = require(dir + '/elements.js').ID.WALL;
  for (let x = 0; x < w; x++) for (let y = h-3; y < h; y++) s.place(y*w+x, idW, 22);
  const id = require(dir + '/elements.js').ID[key];
  const cx = w/2, cy = h-3-n;
  for (let y = cy - n; y < cy + n; y++) for (let x = cx - n; x < cx + n; x++) { s.place(y*w+x, id, 22); }
  // zünden
  s.temp[(cy)*w+cx] = 3000;
  let peak = 0, far = 0, nan = 0, vmax = 0;
  for (let k = 0; k < steps; k++) {
    s.step();
    for (let c = 0; c < s.pres.length; c++) { const p = s.pres[c]; if (!(p === p)) nan++; if (p > peak) peak = p; }
    // Druck in 40 px Abstand
    const fc = s.cell(cx + 48, cy);
    if (s.pres[fc] > far) far = s.pres[fc];
    for (let c = 0; c < s.vx.length; c++) { const v = Math.hypot(s.vx[c], s.vy[c]); if (v > vmax) vmax = v; }
  }
  let left = 0; for (let i = 0; i < s.type.length; i++) if (s.type[i] === id) left++;
  return { key, peak: +peak.toFixed(1), far48: +far.toFixed(2), vmax: +vmax.toFixed(1), nan, left };
}
const out = [];
for (const [k, n] of [['GUNP',6],['TNT',6],['C4',6],['NITR',6],['GAS',6],['HYDR',6],['URAN',8],['PLUT',8]]) out.push(run(k, n, 120));
console.log(JSON.stringify(out));
