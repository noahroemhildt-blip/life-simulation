// Render-Zeit und Bild einer Szene mit allen "schweren" Fällen: heiße Flüssigkeit, Lava, glühender Stein, Rohre mit Inhalt, Strom/Logik, Risse.
// Aufruf: node render-schwer.cjs <build-dir> [dump.bin]   (mit dump.bin wird das Bild gespeichert, zum Vergleich zweier Builds)
// Feste Zufallsfolge, damit zwei Builds dasselbe Bild liefern (engine.ts holt Math.random beim Laden)
let seed = 12345; Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const dir = process.argv[2]; const { Sim } = require(dir + '/engine.js'); const { ID } = require(dir + '/elements.js');
const w = 400, h = 250;
const s = new Sim(w, h); for (let x = 0; x < w; x++) { s.paint(x, h - 1, 0, 'WALL'); s.paint(x, 0, 0, 'WALL'); } for (let y = 0; y < h; y++) { s.paint(0, y, 0, 'WALL'); s.paint(w - 1, y, 0, 'WALL'); }
const fill = (x0, y0, x1, y1, id, t) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) s.place(y * w + x, id, t); };
fill(100, 150, 190, 240, ID.LAVA, 1400);    // Lava
fill(195, 150, 285, 240, ID.STNE, 900);     // glühender Stein
fill(290, 150, 395, 240, ID.STNE, 22);      // Stein mit Rissen
for (let y = 150; y < 240; y++) for (let x = 290; x < 395; x++) s.dmg[y * w + x] = ((x * 7 + y * 13) % 200) + 30;
fill(5, 20, 95, 100, ID.WATR, 22);          // kaltes Wasser (Vergleich)
for (let x = 100; x < 280; x++) s.paint(x, 40, 2, 'PIPE'); for (let x = 100; x < 280; x++) s.paint(x, 60, 2, 'PIPE');
for (let x = 100; x < 280; x += 2) s.paint(x, 80, 1, 'WIRE'); for (let x = 100; x < 280; x++) s.paint(x, 100, 1, 'WIRE');
for (let x = 290; x < 395; x++) { s.paint(x, 40, 1, 'WIRE'); }
fill(300, 60, 380, 70, ID.METL, 22);
for (let k = 0; k < 3; k++) s.step();
// heiße Bereiche nach den Schritten wieder auf Temperatur bringen (Wasser mit 600 °C würde sofort verdampfen)
for (let y = 150; y < 240; y++) { for (let x = 5; x < 95; x++) if (s.type[y * w + x] === ID.WATR) s.temp[y * w + x] = 300 + ((x * 3 + y) % 300); for (let x = 195; x < 285; x++) if (s.type[y * w + x] === ID.STNE) s.temp[y * w + x] = 700 + ((x + y * 2) % 500); }
fill(5, 150, 95, 240, ID.WATR, 22); // heißes Wasser (erst nach den Schritten, sonst verdampft es)
for (let y = 150; y < 240; y++) for (let x = 5; x < 95; x++) s.temp[y * w + x] = 300 + ((x * 3 + y) % 300);
// Wasser unter einem Block
for (let x = 120; x < 200; x++) for (let y = 105; y < 115; y++) { const i = y * w + x; s.place(i, y === 105 ? ID.STNE : ID.WATR, 22); }
// Zustand erzwingen, damit das Bild unabhängig vom Verlauf der Simulation ist
for (let x = 100; x < 280; x++) { const i = 40 * w + x; if (s.type[i] === ID.PIPE) s.pc[i] = x % 3 ? ID.WATR : ID.OIL; }
for (let i = 0; i < w * h; i++) { if (s.type[i] === ID.WIRE && i % 3 === 0) { s.pwr[i] = 1; s.life[i] = 5; } }
for (let x = 300; x < 380; x++) for (let y = 60; y < 70; y++) { const i = y * w + x; s.pwr[i] = x % 4 ? 1 : 0; s.life[i] = x % 5 ? 4 : 0; }
const data = new Uint8ClampedArray(w * h * 4);
for (const view of ['normal']) {
  for (let k = 0; k < 5; k++) s.render(data, view);
  const ts = []; for (let k = 0; k < 40; k++) { const t0 = performance.now(); s.render(data, view); ts.push(performance.now() - t0); }
  ts.sort((a, b) => a - b); console.log('render ' + view + ' ' + w + 'x' + h + ': min ' + ts[0].toFixed(2) + ' ms, Median ' + ts[20].toFixed(2) + ' ms');
}
s.render(data, 'normal');
if (process.argv[3]) require('fs').writeFileSync(process.argv[3], Buffer.from(data.buffer, data.byteOffset, data.length));
