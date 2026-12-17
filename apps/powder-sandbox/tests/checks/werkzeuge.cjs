// Werkzeuge: Rückgängig/Wiederholen, Auswahl kopieren/drehen/spiegeln/einfügen, Vorlagen packen
const dir = process.argv[2];
const { Sim } = require(dir + '/engine.js'); const { ID } = require(dir + '/elements.js');
const { History } = require(dir + '/history.js'); const C = require(dir + '/clipboard.js');
const ok = (n, c) => console.log((c ? 'OK  ' : 'FEHLER ') + n);
const w = 120, h = 80, mk = () => { const q = new Sim(w, h); for (let x = 0; x < w; x++) q.place((h - 1) * w + x, ID.WALL, 22); return q; };
const cnt = (q, id) => { let n = 0; for (let i = 0; i < q.type.length; i++) if (q.type[i] === id) n++; return n; };
// Rückgängig / Wiederholen
{
  const q = mk(), hs = new History();
  hs.push(q); q.paint(30, 30, 3, 'SAND'); const a = cnt(q, ID.SAND);
  hs.push(q); q.paint(60, 30, 3, 'WATR'); const b = cnt(q, ID.WATR);
  ok('Pinselstriche malen Stoff (' + a + ' Sand, ' + b + ' Wasser)', a > 5 && b > 5);
  ok('Undo 1 entfernt das Wasser, Sand bleibt', hs.undo(q) && cnt(q, ID.WATR) === 0 && cnt(q, ID.SAND) === a);
  ok('Undo 2 entfernt den Sand', hs.undo(q) && cnt(q, ID.SAND) === 0);
  ok('Weiteres Undo ohne Schritte meldet false', !hs.undo(q));
  ok('Redo bringt den Sand zurück', hs.redo(q) && cnt(q, ID.SAND) === a);
  ok('Redo bringt das Wasser zurück', hs.redo(q) && cnt(q, ID.WATR) === b && q.count > 0);
  hs.undo(q); hs.push(q); ok('Neuer Strich leert die Redo-Liste', hs.redos === 0);
  for (let i = 0; i < 25; i++) hs.push(q); ok('Verlauf ist auf 10 Schritte begrenzt', hs.undos === 10);
  for (let f = 0; f < 30; f++) q.step(); ok('Welt läuft nach Undo/Redo normal weiter', q.count > 0);
}
// Bewohner und Zähler bleiben konsistent
{
  const q = mk(); for (let y = 60; y < 79; y++) for (let x = 1; x < w - 1; x++) q.place(y * w + x, ID.SAND, 22);
  q.place(59 * w + 50, ID.VILG, 22); const hs = new History(); hs.push(q);
  for (let f = 0; f < 200; f++) q.step();
  hs.undo(q); for (let f = 0; f < 100; f++) q.step();
  ok('Dorfbewohner leben nach Undo weiter (' + q.villagers.length + ')', q.villagers.length === 1 && cnt(q, ID.VILG) === 3);
}
// Auswahl: kopieren, drehen, spiegeln, einfügen
{
  const q = mk(); for (let x = 10; x < 14; x++) q.place(20 * w + x, ID.STNE, 22); q.place(19 * w + 10, ID.GOLD, 22); // L-Form 4×2
  const c = C.copyRect(q, 10, 19, 13, 20);
  ok('Kopie hat 4×2 Pixel mit 5 gefüllten Zellen', c && c.w === 4 && c.h === 2 && Array.from(c.type).filter(Boolean).length === 5);
  const r = C.rotate(c); ok('Drehen: 2×4', r.w === 2 && r.h === 4 && Array.from(r.type).filter(Boolean).length === 5);
  const r4 = C.rotate(C.rotate(C.rotate(r))); ok('Vier Drehungen = Original', Array.from(r4.type).join() === Array.from(c.type).join());
  const f = C.flipH(C.flipH(c)); ok('Zweimal spiegeln = Original', Array.from(f.type).join() === Array.from(c.type).join());
  ok('Spiegeln verschiebt die Goldzelle nach rechts', C.flipH(c).type[3] === ID.GOLD && c.type[0] === ID.GOLD);
  ok('Vertikal spiegeln verschiebt sie nach unten', C.flipV(c).type[4] === ID.GOLD);
  C.stamp(q, r, 50, 40); ok('Einfügen setzt 5 Pixel', cnt(q, ID.GOLD) === 2 && cnt(q, ID.STNE) === 8);
  C.eraseRect(q, 10, 19, 13, 20); ok('Ausschneiden/Löschen leert das Rechteck', cnt(q, ID.GOLD) === 1 && cnt(q, ID.STNE) === 4);
  const big = C.copyRect(q, 0, 0, w - 1, h - 1); ok('Große Auswahl wird kopiert', !!big);
}
// Vorlagen speichern: packen und entpacken
{
  const q = mk(); q.paint(40, 40, 4, 'WATR'); q.place(30 * w + 30, ID.METL, 500); for (let i = 0; i < 4; i++) q.place(31 * w + 30 + i, ID.BRCK, 22);
  const c = C.copyRect(q, 25, 25, 50, 50), p = C.packClip(c), u = C.unpackClip({ ...p, data: p.data.slice(0) });
  ok('Vorlage: Pack/Unpack ergibt dieselben Stoffe', u && Array.from(u.type).join() === Array.from(c.type).join());
  ok('Vorlage: Temperatur bleibt erhalten', u.temp[5 * u.w + 5] === 500);
  ok('Beschädigte Vorlage wird abgelehnt', C.unpackClip({ ...p, data: new ArrayBuffer(10) }) === null);
}
// Speicherplatz: komprimiert speichern und wieder laden
(async () => {
  const { snapshotBytes, parseSnapshotBytes } = require(dir + '/exportState.js'); const { gunzip } = require(dir + '/store.js');
  const q = mk(); q.paint(40, 40, 5, 'SAND'); q.place(30 * w + 30, ID.VILG, 22); for (let f = 0; f < 20; f++) q.step();
  const { data, gz } = await snapshotBytes(q);
  const { sim, skipped } = await parseSnapshotBytes(await gunzip(data, gz));
  ok('Speicherplatz: Welt kommt gleich wieder (Sand ' + cnt(sim, ID.SAND) + ' = ' + cnt(q, ID.SAND) + ', komprimiert: ' + gz + ')', skipped === 0 && cnt(sim, ID.SAND) === cnt(q, ID.SAND) && sim.w === w && sim.h === h);
  ok('Speicherplatz: Dorfbewohner werden neu aufgebaut', sim.villagers.length === 1);
})().catch((e) => { console.log('FEHLER ' + e.message); });
// Markierten Bereich direkt in der Welt drehen (wie im Werkzeug): Stoffmenge bleibt gleich
{
  const q = mk(); for (let x = 10; x < 20; x++) for (let y = 30; y < 33; y++) q.place(y * w + x, ID.STNE, 22);
  q.place(30 * w + 10, ID.GOLD, 22);
  const cl = C.copyRect(q, 10, 30, 19, 32); C.eraseRect(q, 10, 30, 19, 32);
  const n = C.rotate(cl), nx = 10 + ((cl.w - n.w) >> 1), ny = 30 + ((cl.h - n.h) >> 1);
  C.stamp(q, n, nx, ny);
  ok('Drehen in der Welt: 3×10 wird 10×3 mit gleicher Stoffmenge', n.w === 3 && n.h === 10 && cnt(q, ID.STNE) === 29 && cnt(q, ID.GOLD) === 1 && q.type[ny * w + nx] !== 0);
}
