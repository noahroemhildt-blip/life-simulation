// Flammen-Grafik: mit GPU-Flammen (gpuFlames) zählt render() die Flammenpixel (fireN) und legt KEINEN Gasschleier um sie;
// ohne GPU-Flammen bleibt der alte Schleier. Aufruf: node flammen-grafik.cjs <build-dir>
const dir = process.argv[2]; const { Sim } = require(dir + '/engine.js'); const { ID } = require(dir + '/elements.js');
const W = 120, H = 80;
const run = (gpuFlames) => {
  const s = new Sim(W, H); s.gpuHaze = true; s.gpuFlames = gpuFlames;
  for (let y = 40; y < 50; y++) for (let x = 50; x < 70; x++) { s.place(y * W + x, ID.FIRE, 1000); s.life[y * W + x] = 300; }
  const data = new Uint8ClampedArray(W * H * 4); s.render(data, 'normal');
  let a = 0; for (let c = 0; c < s.gw * s.gh; c++) a += s.gas[c * 4 + 3];
  return { fireN: s.fireN, gas: a };
};
const on = run(true), off = run(false);
const ok = (c, m) => console.log((c ? 'OK  ' : 'FEHLER ') + m);
ok(on.fireN === 200, `Flammenpixel werden gezählt (${on.fireN} von 200)`);
ok(on.gas === 0, `mit GPU-Flammen kein Gasschleier um Flammen (Schleier ${on.gas.toFixed(1)})`);
ok(off.gas > 100, `ohne GPU-Flammen bleibt der Gasschleier (${off.gas.toFixed(0)})`);
