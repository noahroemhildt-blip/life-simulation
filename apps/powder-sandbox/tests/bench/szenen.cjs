// Messszenen für die Performance-Arbeit: Zeit je Bild (step + render) in fünf typischen Lagen, 384 × 240 wie im Spiel.
// Aufruf: node szenen.cjs <build-dir> [Szenenname]   (GPU_HAZE=1: Gasschleier/Glühen auf der Grafikkarte, misst nur den CPU-Anteil)   Ausgabe: Median step/render/Summe in ms und Pixelzahl
// Feste Zufallsfolge, damit zwei Builds dieselbe Szene messen (engine.ts holt Math.random beim Laden)
let seed = 4711; Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const dir = process.argv[2]; const { Sim } = require(dir + '/engine.js'); const { ID } = require(dir + '/elements.js'); const { generateWorld } = require(dir + '/worldgen.js');
const W = 384, H = 240, WARM = 60, N = Number(process.env.N || 200);
const frame = (s) => { for (let x = 0; x < W; x++) { s.paint(x, H - 1, 0, 'WALL'); s.paint(x, 0, 0, 'WALL'); } for (let y = 0; y < H; y++) { s.paint(0, y, 0, 'WALL'); s.paint(W - 1, y, 0, 'WALL'); } };
const fill = (s, x0, y0, x1, y1, id, t = 22) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) s.place(y * W + x, id, t); };
const SZ = {
  Weltgenerator: () => { const s = new Sim(W, H); generateWorld(s, 1234); return s; },
  Holzbrand: () => { const s = new Sim(W, H); frame(s); fill(s, 40, 120, 344, 238, ID.WOOD); for (let x = 40; x < 344; x += 6) s.place(119 * W + x, ID.FIRE, 900); return s; },
  Gaskammer: () => { const s = new Sim(W, H); frame(s); for (let x = 60; x < 324; x++) { s.paint(x, 100, 0, 'WALL'); s.paint(x, 238, 0, 'WALL'); } for (let y = 100; y < 239; y++) { s.paint(60, y, 0, 'WALL'); s.paint(323, y, 0, 'WALL'); }
    for (let y = 101; y < 238; y++) for (let x = 61; x < 323; x++) s.place(y * W + x, (x + y) % 3 ? ID.GAS : ID.OXYG, 22); fill(s, 180, 200, 184, 204, ID.FIRE, 1200); return s; },
  Wasser: () => { const s = new Sim(W, H); frame(s); fill(s, 60, 20, 320, 100, ID.WATR); return s; },
  Leer: () => { const s = new Sim(W, H); frame(s); return s; },
};
const only = process.argv[3];
const data = new Uint8ClampedArray(W * H * 4);
for (const [name, mk] of Object.entries(SZ)) {
  if (only && only !== name) continue;
  seed = 4711; const s = mk(); if (process.env.GPU_HAZE) s.gpuHaze = true;
  for (let k = 0; k < WARM; k++) { s.step(); s.render(data, 'normal'); }
  const st = [], rt = []; let px = 0;
  for (let k = 0; k < N; k++) { const t0 = performance.now(); s.step(); const t1 = performance.now(); s.render(data, 'normal'); rt.push(performance.now() - t1); st.push(t1 - t0); px += s.count; }
  const med = (a) => a.slice().sort((p, q) => p - q)[a.length >> 1], sum = (a) => a.reduce((p, q) => p + q, 0) / a.length;
  console.log(`${name.padEnd(14)} step ${sum(st).toFixed(2).padStart(6)} ms (Median ${med(st).toFixed(2)})  render ${sum(rt).toFixed(2).padStart(5)} ms  Summe ${(sum(st) + sum(rt)).toFixed(2).padStart(6)} ms  Pixel ${Math.round(px / N)}`);
}
