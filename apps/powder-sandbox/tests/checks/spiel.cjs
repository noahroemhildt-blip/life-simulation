// Kampagne: Daten, Freischaltungen, Lösbarkeit, Aufgabenprüfung
const G = process.env.GAME_OUT; if (!G) { console.log('FEHLER GAME_OUT fehlt'); process.exit(1); }
const M = require(G + '/game/missions.js'), P = require(G + '/game/progress.js'), R = require(G + '/game/runner.js');
const { Sim } = require(G + '/sim/engine.js'); const { ELEMENTS, ID } = require(G + '/sim/elements.js');
const ok = (n, c) => console.log((c ? 'OK  ' : 'FEHLER ') + n);
const keys = new Set(ELEMENTS.map((e) => e.key));
// Daten
ok('Aufgaben-IDs sind eindeutig', new Set(M.MISSIONS.map((m) => m.id)).size === M.MISSIONS.length);
const allKeys = [...M.START, ...M.MISSIONS.flatMap((m) => [...m.unlock, ...m.need]), ...M.CHAPTERS.flatMap((c) => c.gift), ...M.BUNDLES.flatMap((b) => b.keys)];
const bad = allKeys.filter((k) => !keys.has(k)); ok('Alle Stoffe in den Daten existieren (' + (bad.join(',') || 'keine fehlenden') + ')', bad.length === 0);
const badCond = []; const walk = (c, m) => { if (c.t === 'have' && !keys.has(c.key)) badCond.push(m.id + ':' + c.key); if (c.t === 'all') c.of.forEach((x) => walk(x, m)); };
M.MISSIONS.forEach((m) => walk(m.cond, m)); ok('Alle Bedingungen nennen existierende Stoffe', badCond.length === 0);
ok('Jedes Kapitel hat Aufgaben', M.CHAPTERS.every((c) => M.MISSIONS.some((m) => m.chapter === c.id)));
// Lösbarkeit: in Listenreihenfolge nacheinander erledigen – jede Aufgabe muss mit den bis dahin freien Stoffen machbar sein
{
  const p = P.freshProgress(); let stuck = null, steps = 0;
  while (P.availableMissions(p).length) {
    const m = P.currentMission(p), u = P.unlockedSet(p), miss = m.need.filter((k) => !u.has(k));
    if (miss.length) { stuck = m.id + ' braucht ' + miss.join(','); break; }
    R.complete(p, m); steps++;
  }
  ok('Alle ' + M.MISSIONS.length + ' Aufgaben sind der Reihe nach lösbar' + (stuck ? ' – hängt bei ' + stuck : ''), !stuck && steps === M.MISSIONS.length);
  ok('Kapitel öffnen sich nach und nach (Kapitel 7 zu Beginn zu)', !P.chapterOpen(P.freshProgress(), 7) && P.chapterOpen(P.freshProgress(), 1) && !P.chapterOpen(P.freshProgress(), 2));
  ok('Forschung wird mit verdienten Punkten bezahlbar (' + p.rp + ' RP, Bündel kosten ' + M.BUNDLES.reduce((s, b) => s + b.cost, 0) + ')', p.rp >= M.BUNDLES.reduce((s, b) => s + b.cost, 0));
}
// Erreichbarkeit: jeder sichtbare Stoff kommt irgendwann frei
{
  const r = P.reachableAll(), lost = ELEMENTS.filter((e) => !e.hidden && !r.has(e.key)).map((e) => e.key);
  ok('Jeder Palettenstoff ist in der Kampagne erreichbar (' + (lost.join(',') || 'alle') + ')', lost.length === 0);
  const s0 = P.unlockedSet(P.freshProgress()); ok('Start: nur ' + s0.size + ' Stoffe frei', s0.size === M.START.length && s0.has('SAND') && !s0.has('WATR'));
}
// Freischaltung durch Aufgabe, Kauf
{
  const p = P.freshProgress(); const m1 = M.MISSIONS[0]; R.complete(p, m1);
  ok('Erste Aufgabe schaltet Wasser frei', P.unlockedSet(p).has('WATR') && p.rp === m1.rp);
  ok('Aufgabe zählt nur einmal', R.complete(p, m1) === false && p.rp === m1.rp);
  const b = M.BUNDLES[0]; p.rp = 100; ok('Bündel noch gesperrt, solange das Kapitel zu ist', !P.canBuy(p, b));
  M.MISSIONS.filter((m) => m.chapter <= 2).forEach((m) => R.complete(p, m)); p.rp = 100; p.spent = 0;
  ok('Bündel kaufbar, wenn Kapitel offen und Punkte reichen', P.canBuy(p, b)); p.bought.push(b.id); p.spent += b.cost;
  ok('Kauf schaltet die Stoffe frei', P.unlockedSet(p).has('SODM') && P.rpAvailable(p) === 100 - b.cost);
}
// Messen und Prüfen in einer echten Welt
{
  const w = 100, h = 60, q = new Sim(w, h); for (let x = 0; x < w; x++) q.place((h - 1) * w + x, ID.WALL, 22);
  for (let y = 40; y < 59; y++) for (let x = 1; x < w - 1; x++) q.place(y * w + x, ID.SAND, 22);
  const p = P.freshProgress(); let st = R.worldStats(q);
  ok('Messung zählt Sand', st.counts[ID.SAND] > 1000 && R.finishedMissions(p, st).some((m) => m.id === 'sand'));
  for (let i = 0; i < 60; i++) q.place(30 * w + 10 + i, ID.STNE, 22);
  st = R.worldStats(q); const info = R.condParts(M.MISSIONS.find((m) => m.id === 'pond').cond, st, new Set());
  ok('Teilziele zeigen Fortschritt (Stein erfüllt, Wasser offen)', info.length === 2 && info[0].done && !info[1].done && info[1].cur === 0);
  q.place(20 * w + 50, ID.LAVA, 1500); st = R.worldStats(q); ok('Heißestes Pixel wird gemessen', st.maxTemp >= 1500);
  q.place(10 * w + 5, ID.VILG, 22); ok('Dorfbewohner werden gezählt', R.worldStats(q).villagers === 1);
  const pe = P.freshProgress(); ok('Ereignis wird nur gemerkt, wenn eine Aufgabe es braucht', R.recordEvent(pe, 'view_pressure') === false);
  M.MISSIONS.filter((m) => m.chapter === 1 && m.id !== 'paste').forEach((m) => R.complete(pe, m));
  ok('…und danach in der Aufgabe "Copy and paste" erfüllt', R.recordEvent(pe, 'paste') && R.finishedMissions(pe, R.worldStats(q)).some((m) => m.id === 'paste'));
}
ok('Ränge steigen mit Punkten', M.rankOf(0) === 'Novice' && M.rankOf(130) === 'Tinkerer');
