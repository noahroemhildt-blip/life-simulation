// Schräger Rückprall von Teilchen: Einfallswinkel = Ausfallswinkel an Boden und Schräge, Reibung nach Einfallswinkel
const dir = process.argv[2]; const { Sim } = require(dir + '/engine.js'); const { ID } = require(dir + '/elements.js');
const ok = (n, c) => console.log((c ? 'OK  ' : 'FEHLER ') + n);
const POWDER = 1, LIQUID = 2, GAS = 3;
const w = 120, h = 100;
const mk = (build) => { const s = new Sim(w, h); build(s); return s; };
const floor = (s) => { for (let x = 0; x < w; x++) for (let y = 70; y < h; y++) s.place(y * w + x, ID.WALL, 22); };
const ramp = (s) => { for (let x = 50; x < w; x++) for (let y = 0; y < h; y++) if (y > 30 + (x - 50)) s.place(y * w + x, ID.WALL, 22); }; // Rampe steigt nach links (45°), Fläche zeigt nach links oben
// Stoß direkt prüfen: Teilchen bei (cx, cy) bewegt sich mit (vx, vy) gegen die Fläche
function hit(s, cx, cy, nx, ny, vx, vy, st) { const i = cy * w + cx; s.place(i, ID.SAND, 22); s.pvx[i] = vx; s.pvy[i] = vy; const r = s.bounceOff(i, cx, cy, nx, ny, st); return { r, vx: s.pvx[i], vy: s.pvy[i] }; }

// 1) Boden, 45° Einfall nach rechts unten: Ausfall nach rechts oben, Komponente entlang des Bodens bleibt fast erhalten
let s = mk(floor), a = hit(s, 30, 69, 31, 70, 4, 4, GAS);
ok('Gas, Boden, Einfall (4, 4): Rückprall nach oben (' + a.vy.toFixed(2) + ') und weiter nach rechts (' + a.vx.toFixed(2) + ')', a.r && a.vy < -1 && a.vx > 3.5);
// 2) Einfallswinkel = Ausfallswinkel (Gas, kaum Reibung): Normalkomponente wird mit Rückprallfaktor ≤ 0,55 umgekehrt
ok('Rückprall nur mit Faktor ≤ 0,55 der Normalgeschwindigkeit (Energie geht nicht hinzu)', a.vy > -4 * 0.56);
// 3) senkrechter Aufprall: Reibung bremst die (nicht vorhandene) Querkomponente nicht, Rückprall mit Faktor
s = mk(floor); a = hit(s, 30, 69, 30, 70, 0, 8, GAS);
ok('senkrechter Aufprall (0, 8): nach oben (' + a.vy.toFixed(2) + '), seitlich ≈ 0', a.vy < -2 && Math.abs(a.vx) < 0.3);
// 4) Flüssigkeit prallt kaum zurück, Pulver mittel, Gas stark
const up = (st) => { const q = mk(floor); const r = hit(q, 30, 69, 30, 70, 0, 8, st); return -r.vy; };
ok('Rückprall: Flüssigkeit < Pulver < Gas (' + up(LIQUID).toFixed(2) + ' < ' + up(POWDER).toFixed(2) + ' < ' + up(GAS).toFixed(2) + ')', up(LIQUID) < up(POWDER) && up(POWDER) < up(GAS));
// 5) streifender Einfall (flach) wird entlang der Fläche kaum gebremst, steiler Einfall stärker
s = mk(floor); const flat = hit(s, 30, 69, 31, 70, 6, 1.6, POWDER); s = mk(floor); const steep = hit(s, 30, 69, 31, 70, 1.6, 6, POWDER);
ok('flacher Einfall behält die Fahrt entlang der Fläche (' + (flat.vx / 6).toFixed(2) + ') besser als steiler (' + (steep.vx / 1.6).toFixed(2) + ')', flat.vx / 6 > steep.vx / 1.6);
// 6) schräge Wand (45°): waagerecht anfliegendes Teilchen wird nach oben abgelenkt, nicht nur zurückgeworfen
s = mk(ramp); a = hit(s, 49, 30, 50, 30, 6, 0, GAS);
ok('45°-Rampe: waagerechter Flug (6, 0) → vy < −1 (' + a.vy.toFixed(2) + ') und Normalrichtung getroffen', a.r && a.vy < -1);
// 7) bewegt sich schon von der Fläche weg: nichts ändern
s = mk(floor); a = hit(s, 30, 69, 30, 70, 1, -5, GAS);
ok('Teilchen, das sich schon von der Fläche entfernt, bleibt unverändert', !a.r && a.vy === -5);
// 8) langsame Berührung: einfache Regel (Teilchen liegt auf)
s = mk(floor); a = hit(s, 30, 69, 30, 70, 0, 0.8, POWDER);
ok('langsame Berührung (v < 1,2) wird nicht als Stoß behandelt', !a.r);
// 9) ruhender Sandhaufen bleibt ruhig (keine Hüpfbewegung durch den neuen Stoß)
const w2 = 60, h2 = 60, s2 = new Sim(w2, h2); for (let x = 0; x < w2; x++) for (let y = 40; y < h2; y++) s2.place(y * w2 + x, ID.WALL, 22);
for (let x = 20; x < 40; x++) for (let y = 30; y < 40; y++) s2.place(y * w2 + x, ID.SAND, 22);
for (let k = 0; k < 120; k++) s2.step();
let moving = 0; for (let q = 0; q < w2 * h2; q++) if (s2.type[q] === ID.SAND && Math.hypot(s2.pvx[q], s2.pvy[q]) > 0.6) moving++;
ok('ruhender Sandhaufen bleibt ruhig (bewegte Körner: ' + moving + ')', moving < 8);
