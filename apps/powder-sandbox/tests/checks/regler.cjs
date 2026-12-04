// Physik-Regler (Zahnrad → Physics tuning): 22 Regler, Standardwerte innerhalb der Grenzen, Setzen wirkt auf das Konfigurationsobjekt, Zurücksetzen stellt alles wieder her
const dir = process.argv[2]; const { TUNE, setTune, resetTune, getTune, isChanged } = require(dir + '/tuning.js'); const { airCfg, fireCfg } = require(dir + '/engine.js');
const ok = (c, m) => console.log((c ? 'OK  ' : 'FEHLER ') + m);
ok(TUNE.length === 22, `22 Regler (${TUNE.length})`);
ok(new Set(TUNE.map((p) => p.id)).size === TUNE.length, 'jede Regler-ID nur einmal');
const bad = TUNE.filter((p) => !(Number.isFinite(p.def) && p.def >= p.min && p.def <= p.max)); ok(!bad.length, `Standardwerte liegen innerhalb der Grenzen ${bad.map((p) => p.id).join(', ')}`);
const fg = TUNE.find((p) => p.key === 'grav'); setTune(fg, -0.2); ok(fireCfg.grav === -0.2 && isChanged(fg), 'Regler „Flame gravity“ setzt fireCfg.grav');
const tp = TUNE.find((p) => p.key === 'tpt'); ok(!fireCfg.tpt, 'Standard ist das bisherige Feuer'); setTune(tp, 1); ok(fireCfg.tpt, 'Schalter „Powder Toy fire“ schaltet auf Powder-Toy-Feuer'); setTune(tp, 0.2); ok(!fireCfg.tpt, 'Schalter „Powder Toy fire“ schaltet zurück auf das bisherige Feuer');
const cv = TUNE.find((p) => p.key === 'convect'); setTune(cv, 0.5); ok(airCfg.convect === 0.5, 'Regler „Hot air rises“ setzt airCfg.convect');
const ss = TUNE.find((p) => p.key === 'substeps'); setTune(ss, 2.6); ok(airCfg.substeps === 3, 'ganzzahlige Regler runden (Luftschritte)');
resetTune(); ok(TUNE.every((p) => getTune(p) === p.def && !isChanged(p)), 'Zurücksetzen stellt alle Standardwerte wieder her');
