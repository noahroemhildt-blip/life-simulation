// Physik-Regler (Zahnrad → Physics tuning): 22 Regler, Standardwerte innerhalb der Grenzen, Setzen wirkt auf das Konfigurationsobjekt, Zurücksetzen stellt alles wieder her
const dir = process.argv[2]; const { TUNE, setTune, resetTune, getTune, isChanged } = require(dir + '/tuning.js'); const { airCfg, fireCfg } = require(dir + '/engine.js');
const ok = (c, m) => console.log((c ? 'OK  ' : 'FEHLER ') + m);
ok(TUNE.length === 22, `22 Regler (${TUNE.length})`);
ok(new Set(TUNE.map((p) => p.id)).size === TUNE.length, 'jede Regler-ID nur einmal');
const bad = TUNE.filter((p) => !(Number.isFinite(p.def) && p.def >= p.min && p.def <= p.max)); ok(!bad.length, `Standardwerte liegen innerhalb der Grenzen ${bad.map((p) => p.id).join(', ')}`);
const fw = TUNE.find((p) => p.key === 'fireWalk'); setTune(fw, 0.8); ok(airCfg.fireWalk === 0.8 && isChanged(fw), 'Regler „Flame jitter“ setzt airCfg.fireWalk');
const sp = TUNE.find((p) => p.key === 'spread'); setTune(sp, 0.5); ok(fireCfg.spread === 0.5, 'Regler „Ignite neighbours“ setzt fireCfg.spread');
const ss = TUNE.find((p) => p.key === 'substeps'); setTune(ss, 2.6); ok(airCfg.substeps === 3, 'ganzzahlige Regler runden (Luftschritte)');
resetTune(); ok(TUNE.every((p) => getTune(p) === p.def && !isChanged(p)), 'Zurücksetzen stellt alle Standardwerte wieder her');
