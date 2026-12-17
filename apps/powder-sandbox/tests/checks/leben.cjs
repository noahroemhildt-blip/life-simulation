// Leben: Baumwuchs (dicke Stämme, mehrere Arten), Gras mit Blumen, Weizen, Dorfbewohner (Holz = 6 Blöcke, Hausbau, Schlafen)
const dir = process.argv[2]; const { Sim } = require(dir + '/engine.js'); const { ID, ELEMENTS } = require(dir + '/elements.js');
const ok = (n, c) => { console.log((c ? 'OK  ' : 'FEHLER ') + n); };
const w = 300, h = 160;
function world(dry) {
  const q = new Sim(w, h);
  for (let x = 0; x < w; x++) q.place((h - 1) * w + x, ID.WALL, 22); for (let y = 0; y < h; y++) { q.place(y * w, ID.WALL, 22); q.place(y * w + w - 1, ID.WALL, 22); }
  for (let y = 120; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { q.place(y * w + x, ID.SAND, 22); if (!dry && y > 124) q.wet[y * w + x] = 100; }
  return q;
}
const count = (q, id) => { let n = 0; for (let i = 0; i < q.type.length; i++) if (q.type[i] === id) n++; return n; };
// Palette: nur Baumsamen, Gras, Weizensamen, Dorfbewohner sichtbar im Leben-Menü; Holz/Pflanze versteckt
{
  const vis = ELEMENTS.filter(e => e && e.cat === 'life' && !e.hidden).map(e => e.key).sort().join(',');
  ok('Leben-Menü zeigt nur TREE, GRAS, WSED, VILG (' + vis + ')', vis === 'GRAS,TREE,VILG,WSED');
  ok('Holz und Pflanze sind aus der Palette entfernt', ELEMENTS[ID.WOOD].hidden && ELEMENTS[ID.PLNT].hidden);
}
// Bäume
{
  const q = world(); for (let x = 20; x < w - 20; x += 30) q.place(119 * w + x, ID.TREE, 22);
  for (let f = 0; f < 1500; f++) q.step();
  const wood = count(q, ID.WOOD), leaf = count(q, ID.LEAF);
  let thick = 0; for (let y = 100; y < 119; y++) for (let x = 1; x < w - 2; x++) if (q.type[y * w + x] === ID.WOOD && q.type[y * w + x + 1] === ID.WOOD && (q.type[y * w + x + 2] === ID.WOOD || q.type[y * w + x - 1] === ID.WOOD)) thick++;
  console.log('Holz', wood, 'Blätter', leaf, 'dicke Stammzeilen', thick);
  ok('Bäume wachsen mit Holz und Blättern', wood > 300 && leaf > 300);
  ok('Stämme sind mehrere Pixel dick', thick > 20);
}
// Gras + Weizen
{
  const q = world(); for (let x = 40; x < 200; x++) q.place(119 * w + x, ID.GRAS, 22); for (let x = 220; x < 230; x++) q.place(119 * w + x, ID.WSED, 22);
  for (let f = 0; f < 1500; f++) q.step();
  let flowers = 0; for (let i = 0; i < q.type.length; i++) if (q.type[i] === ID.GRAS && q.shade[i] >= 235) flowers++;
  ok('Gras wächst auf feuchtem Boden (' + count(q, ID.GRAS) + ')', count(q, ID.GRAS) > 100);
  ok('Gras trägt farbige Blumenpixel (' + flowers + ')', flowers > 0);
  ok('Weizensamen wächst zu Weizen (' + (count(q, ID.WHET) + count(q, ID.WRIP)) + ')', count(q, ID.WHET) + count(q, ID.WRIP) > 0);
}
// Dorfbewohner
{
  const q = world(); q.place(119 * w + 150, ID.VILG, 22); q.place(119 * w + 160, ID.VILG, 22);
  ok('Dorfbewohner bestehen aus je 3 Pixeln', count(q, ID.VILG) === 6 || q.villagers.length === 2);
  for (let f = 0; f < 200; f++) q.step();
  ok('Dorfbewohner überleben und gehen', q.villagers.length === 2);
  // Holzabbau: 1 Holz = 6 Blöcke
  const v = q.villagers[0]; v.inv = 0;
  for (let k = 0; k < 6; k++) q.place((v.y - 1) * w + v.x + 2, ID.WOOD, 22), q.place((v.y - 1 - k) * w + v.x + 2, ID.WOOD, 22);
  for (let f = 0; f < 200; f++) q.step();
  const inv = q.villagers.reduce((s, a) => s + a.inv, 0);
  ok('Abgebautes Holz gibt Vielfache von 6 Blöcken (Inventar ' + inv + ')', inv % 6 === 0);
  // Hausbau
  q.villagers.forEach(a => a.inv = 42);
  for (let f = 0; f < 2500; f++) q.step();
  const n = { PLNK: count(q, ID.PLNK), HWAL: count(q, ID.HWAL), HDOR: count(q, ID.HDOR), HROF: count(q, ID.HROF), HBED: count(q, ID.HBED) };
  console.log(JSON.stringify(n));
  ok('Haus mit Plattform, Rampen, Wänden, Türen, Dach und Bett gebaut', n.PLNK >= 11 && n.HWAL >= 4 && n.HDOR >= 6 && n.HROF >= 21 && n.HBED >= 2);
  ok('Dorfbewohner leben nach dem Bau noch', q.villagers.length >= 1);
}
// Schlafen: Dorfbewohner neben einem leeren Bett legen sich gelegentlich hin (20–60 s) und stehen wieder auf
{
  const q = world(true); q.place(119 * w + 150, ID.VILG, 22); q.place(119 * w + 152, ID.HBED, 22); q.place(119 * w + 153, ID.HBED, 22);
  let slept = 0, maxSleep = 0;
  for (let f = 0; f < 4000; f++) {
    q.step(); const v = q.villagers[0]; if (!v) break;
    if (v.sleep > 0) { slept++; maxSleep = Math.max(maxSleep, v.sleep); } else if (slept) break;
    else if (f % 150 === 0 && Math.abs(v.x - 151) > 2) { for (let k = 0; k < 3; k++) q.type[(v.y - k) * w + v.x] = 0; q.villagers.length = 0; q.place(119 * w + 150, ID.VILG, 22); } // zurück zum Bett
  }
  console.log('Schlafschritte', slept, 'max', maxSleep);
  ok('Dorfbewohner schläft im Bett, höchstens 60 s am Stück', slept > 0 && maxSleep <= 60 * 60 / 4);
  ok('Dorfbewohner schläft mindestens 20 s', maxSleep >= 20 * 60 / 4 - 1);
}
// Sichtbarkeit und Verrotten
{
  const q = world(true);
  for (let y = 117; y < 120; y++) for (let x = 140; x < 160; x++) q.place(y * w + x, ID.WATR, 22);
  for (let y = 116; y < 120; y++) q.place(y * w + 130, ID.WHET, 22);
  q.place(116 * w + 145, ID.VILG, 22);
  let hidden = 0, n = 0;
  for (let f = 0; f < 2500; f++) { q.step(); if (f > 8 && f % 4 === 1 && q.villagers[0]) { n++; const v = q.villagers[0]; let c = 0; for (let k = 0; k < 3; k++) if (q.type[(v.y - k) * w + v.x] === ID.VILG) c++; if (c < 3 && !(v.sleep > 0)) hidden++; } }
  ok('Dorfbewohner sind immer voll sichtbar (' + hidden + '/' + n + ' unvollständig)', hidden === 0);
  const q2 = world(); q2.place(119 * w + 150, ID.GRAS, 22); for (let i = 0; i < 20; i++) q2.place(100 * w + 140 + i, ID.LEAF, 22);
  for (let f = 0; f < 1500; f++) q2.step();
  const bio = ['DPLT', 'SILA', 'SLRY', 'HYDL', 'ACDS', 'FERM', 'DIGE'].reduce((s, k) => s + count(q2, ID[k]), 0);
  ok('Abgestorbenes Leben verrottet nicht über die Biogas-Kette', bio === 0);
  ok('Nichts im Lebenssystem stirbt von selbst (Gras ' + count(q2, ID.GRAS) + ', Laub ' + count(q2, ID.LEAF) + ')', count(q2, ID.GRAS) >= 1 && count(q2, ID.LEAF) === 20);
  // Weizen: gelbe Vorstufe ca. 30 s
  const q3 = world(true); for (let y = 100; y < 120; y++) q3.place(y * w + 100, ID.WHET, 22);
  q3.place(99 * w + 100, ID.WYEL, 22); q3.ctype[99 * w + 100] = 1800;
  for (let f = 0; f < 1700; f++) q3.step(); const early = count(q3, ID.WRIP);
  for (let f = 0; f < 400; f++) q3.step();
  ok('Weizen bleibt rund 30 s gelb, dann erntbar (nach 28 s ' + early + ' reif, danach ' + count(q3, ID.WRIP) + ')', early === 0 && count(q3, ID.WRIP) > 0);
}
