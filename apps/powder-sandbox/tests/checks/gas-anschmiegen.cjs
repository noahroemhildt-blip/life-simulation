// Gaswolke reicht bis an Wand und Boden heran (kein ausgeblendeter Spalt vor der Fläche)
const dir = process.argv[2]; const { Sim } = require(dir + '/engine.js'); const G = require(dir + '/gasfield.js'); const w = 80, h = 50;
const ok = (n, c) => console.log((c ? 'OK  ' : 'FEHLER ') + n);
const s = new Sim(w, h); for (let x = 0; x < w; x++) { s.paint(x, 0, 0, 'WALL'); s.paint(x, h - 1, 0, 'WALL'); } for (let y = 0; y < h; y++) { s.paint(0, y, 0, 'WALL'); s.paint(w - 1, y, 0, 'WALL'); }
const co2 = G.GAS_SPECIES.findIndex((g) => g.key === 'CO2'); for (let y = 2; y < h - 2; y += 2) for (let x = 2; x < w - 2; x += 2) s.gf.add(x, y, co2, 2.5, 22);
for (let k = 0; k < 150; k++) s.step();
const o = [0, 0, 0, 0], a = (x, y) => { s.gf.shadeAt(x, y, o, 0); return o[3]; };
const floor1 = a(40, h - 2), floor4 = a(40, h - 5), wall1 = a(1, 25), wall6 = a(6, 25);
console.log('Boden Pixel 1/4', floor1.toFixed(2), floor4.toFixed(2), 'Wand Pixel 1/6', wall1.toFixed(2), wall6.toFixed(2));
ok('Boden: erstes Pixel nicht blasser als 80 % des Innenwerts', floor1 >= 0.8 * floor4);
ok('Wand: erstes Pixel nicht blasser als 50 % des Innenwerts', wall1 >= 0.5 * wall6);
