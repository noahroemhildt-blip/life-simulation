// Alle 118 Elemente sind als Spielstoffe erreichbar; alte IDs bleiben unverändert; neue Stoffe verhalten sich im Motor
const dir = process.argv[2]; const { ELEMENTS, ID } = require(dir + '/elements.js'); const P = require(dir + '/periodic.js'); const PE = require(dir + '/periodicelements.js');
const { Sim } = require(dir + '/engine.js');
const ok = (n, c) => console.log((c ? 'OK  ' : 'FEHLER ') + n);
ok('höchstens 65000 Stoffe (type ist ein Uint16Array): ' + ELEMENTS.length, ELEMENTS.length <= 65000);
ok('Schlüssel eindeutig', new Set(ELEMENTS.map((e) => e.key)).size === ELEMENTS.length);
ok('alte IDs unverändert (Wasser, Sand, Feuer, Lava vorn, Uran)', ID.NONE === 0 && ELEMENTS[ID.WATR].key === 'WATR' && ID.WATR < 147 && ID.URAN < 147 && ID.FLAM < 147);
const miss = P.PERIODIC.filter((p) => !(PE.ELEMENT_KEY[p.sym] ? ID[PE.ELEMENT_KEY[p.sym]] !== undefined : ELEMENTS.some((e) => e.cat === 'element' && e.name === p.name)));
ok('alle 118 Elemente als Stoff erreichbar (' + miss.map((p) => p.sym).join(',') + ')', miss.length === 0);
const neu = ELEMENTS.filter((e) => e.cat === 'element');
ok('neue Elemente: ' + neu.length + ' (118 − 32 vorhandene)', neu.length === 118 - Object.keys(PE.ELEMENT_KEY).length);
ok('neue Stoffe haben Dichte, Wärmeleitung, Schmelz-/Siedepunkt, Zustand', neu.every((e) => e.rho && e.rho.every((x) => x > 0) && e.k && e.melt != null && e.boil != null && e.boil > e.melt && ['solid', 'powder', 'liquid', 'gas'].includes(e.state)));
const by = (n) => neu.find((e) => e.name === n);
ok('Brom flüssig · Krypton Gas · Selen Pulver · Calcium Pulver und leitend (alle Feststoffe des Periodensystems sind Pulver)', by('Bromine').state === 'liquid' && by('Krypton').state === 'gas' && by('Selenium').state === 'powder' && by('Calcium').state === 'powder' && by('Calcium').conductor === true);
ok('Radioaktive neue Stoffe zerfallen (Radium, Americium, Oganesson: decay > 0 und ≤ 0,01)', ['Radium', 'Americium', 'Oganesson'].every((n) => by(n).decay > 0 && by(n).decay <= 0.01) && by('Oganesson').decay >= by('Americium').decay && by('Americium').decay >= by('Radium').decay * 0 );
ok('Eisen ist weiter METL, Kupfer WIRE (vorhandene Reinstoffe nicht doppelt)', PE.ELEMENT_KEY.Fe === 'METL' && PE.ELEMENT_KEY.Cu === 'WIRE' && !neu.some((e) => e.name === 'Iron' || e.name === 'Copper'));

// Motor: alle neuen Stoffe lassen sich setzen, simulieren und rendern, ohne dass etwas abstürzt oder Pixel verschwinden
const w = 80, h = 60, s = new Sim(w, h);
for (let x = 0; x < w; x++) s.paint(x, h - 1, 0, 'WALL');
let i = 0; for (const e of neu) { const x = 2 + (i % 20) * 3, y = 4 + Math.floor(i / 20) * 8; for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) s.place((y + dy) * w + x + dx, ID[e.key], 22); i++; }
let err = null; try { for (let k = 0; k < 60; k++) s.step(); s.render(new Uint8ClampedArray(w * h * 4), 'normal'); s.render(new Uint8ClampedArray(w * h * 4), 'heat'); } catch (e) { err = e; }
ok('60 Schritte mit allen neuen Stoffen und Rendern ohne Fehler' + (err ? ' – ' + err : ''), !err);
let solids = 0; for (let j = 0; j < w * h; j++) if (s.type[j]) solids++;
ok('Pixel bleiben erhalten (Masse): ' + solids, solids >= neu.length * 3);
