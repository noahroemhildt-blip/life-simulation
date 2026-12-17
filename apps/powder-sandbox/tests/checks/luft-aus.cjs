// Druck und Wind aus: kein Druck, keine Strömung; Lufttemperatur gleicht sich trotzdem aus
const dir = process.argv[2]; const E = require(dir + '/engine.js'); const { ID } = require(dir + '/elements.js');
const ok = (n, c) => console.log((c ? 'OK  ' : 'FEHLER ') + n);
const mk = () => { const q = new E.Sim(160, 100); for (let x = 0; x < 160; x++) q.place(99 * 160 + x, ID.WALL, 22); for (let y = 0; y < 100; y++) { q.place(y * 160, ID.WALL, 22); q.place(y * 160 + 159, ID.WALL, 22); } return q; };
const maxAbs = (a) => { let m = 0; for (const v of a) m = Math.max(m, Math.abs(v)); return m; };
{ // an: Wärme erzeugt Druck
  E.airCfg.off = false; const q = mk(); for (let k = 0; k < 20; k++) for (let c = 0; c < 40; c++) q.hv[(20 + k % 5) * q.cw + 30 + c % 10] = 900;
  for (let f = 0; f < 30; f++) q.step(); ok('Luft an: erhitzte Luft erzeugt Druck oder Strömung (' + maxAbs(q.pres).toFixed(3) + ' / ' + maxAbs(q.vx).toFixed(3) + ')', maxAbs(q.pres) > 0.001 || maxAbs(q.vx) > 0.001);
}
{ // aus: kein Druck, keine Strömung, Wärme gleicht sich aus
  E.airCfg.off = true; const q = mk(); const c0 = 20 * q.cw + 30; for (let k = 0; k < 10; k++) for (let x = 0; x < 10; x++) q.hv[(20 + k) * q.cw + 30 + x] = 900;
  q.paint(60, 40, 4, 'WIND', { dx: 5, dy: 0 }); for (let i = 0; i < q.pres.length; i++) q.pres[i] = 5;
  const peak0 = q.hv[c0 + 5 * q.cw + 5];
  for (let f = 0; f < 60; f++) q.step();
  ok('Luft aus: Druck bleibt 0 (' + maxAbs(q.pres) + ')', maxAbs(q.pres) === 0);
  ok('Luft aus: keine Strömung (' + maxAbs(q.vx) + ')', maxAbs(q.vx) === 0 && maxAbs(q.vy) === 0);
  ok('Luft aus: Lufttemperatur gleicht sich aus (' + peak0.toFixed(0) + ' → ' + q.hv[c0 + 5 * q.cw + 5].toFixed(0) + ')', q.hv[c0 + 5 * q.cw + 5] < peak0 - 100);
  q.paint(80, 60, 3, 'SAND'); for (let f = 0; f < 100; f++) q.step(); ok('Luft aus: Simulation läuft normal weiter', q.count > 0);
  E.airCfg.off = false;
}
