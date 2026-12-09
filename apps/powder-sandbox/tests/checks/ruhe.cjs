// Ruhige Flüssigkeits-/Pulverblöcke: kein Platztausch, Chunks schlafen, Schritt bleibt billig (Regressionsschutz gegen "Rieseln")
const dir = process.argv[2]; const { Sim } = require(dir + '/engine.js'); const { ID } = require(dir + '/elements.js');
const ok = (n, c) => { console.log((c ? 'OK  ' : 'FEHLER ') + n); };
const w = 400, h = 250;
function block(key) {
  const q = new Sim(w, h); for (let x = 0; x < w; x++) q.paint(x, h - 1, 0, 'WALL'); for (let y = 0; y < h; y++) { q.paint(0, y, 0, 'WALL'); q.paint(w - 1, y, 0, 'WALL'); }
  for (let y = 100; y < h - 1; y++) for (let x = 1; x < w - 1; x++) q.place(y * w + x, ID[key], 22);
  for (let i = 0; i < 600; i++) q.step();
  let swaps = 0; const o = q.swap.bind(q); q.swap = (a, b) => { swaps++; return o(a, b); };
  const t0 = process.hrtime.bigint(); for (let i = 0; i < 20; i++) q.step(); const ms = Number(process.hrtime.bigint() - t0) / 1e6 / 20;
  let act = 0; for (const v of q.act) act += v;
  return { swaps, ms, act };
}
for (const key of ['WATR', 'SAND']) {
  const r = block(key);
  console.log(key, 'Platztausche je Schritt', r.swaps / 20, 'ms', r.ms.toFixed(2), 'aktive Chunks', r.act);
  ok(key + ': ruhiger Block tauscht nichts', r.swaps === 0);
  ok(key + ': ruhiger Block kostet < 5 ms je Schritt', r.ms < 5);
}
// Oberfläche: kein Zufallsweg – Spaltenhöhen bleiben nach dem Einschwingen konstant
{
  const q = new Sim(80, 30); const W = 80, H = 30;
  for (let x = 0; x < W; x++) q.paint(x, H - 1, 0, 'WALL'); for (let y = 0; y < H; y++) { q.paint(0, y, 0, 'WALL'); q.paint(W - 1, y, 0, 'WALL'); }
  for (let y = H - 4; y < H - 1; y++) for (let x = 20; x < 60; x++) q.place(y * W + x, ID.WATR, 22);
  for (let k = 0; k < 400; k++) q.step();
  const hs = () => { const a = []; for (let x = 1; x < W - 1; x++) { let t = 0; for (let y = 1; y < H - 1; y++) if (q.type[y * W + x] === ID.WATR) { t = H - 1 - y; break; } a.push(t); } return a.join(','); };
  const a = hs().split(',').map(Number); for (let k = 0; k < 100; k++) q.step(); const b = hs().split(',').map(Number);
// Powder-Toy-Flüssigkeit: die Oberfläche darf um eine Zelle wellen (einzelne Pixel laufen seitlich), aber die Pfütze bleibt flach und läuft nicht aus
const maxd = Math.max(...a.map((v, k) => Math.abs(v - b[k]))), cnt = () => { let n = 0; for (let k = 0; k < q.type.length; k++) if (q.type[k] === ID.WATR) n++; return n; };
console.log('Pfütze: größte Höhenänderung', maxd, 'Wasserpixel', cnt());
ok('Pfütze: Oberfläche bleibt flach (Wellen ≤ 1 Zelle) und verliert kein Wasser', maxd <= 1 && cnt() === 120);
}
