// Physik-Regler (Zahnrad → Physics tuning): 13 Regler, Standardwerte innerhalb der Grenzen, Setzen wirkt auf das Konfigurationsobjekt, Zurücksetzen stellt alles wieder her
const dir = process.argv[2]; const { TUNE, setTune, resetTune, getTune, isChanged } = require(dir + '/tuning.js'); const { airCfg } = require(dir + '/engine.js');
const ok = (c, m) => console.log((c ? 'OK  ' : 'FEHLER ') + m);
ok(TUNE.length === 13, `13 Regler (${TUNE.length})`);
ok(new Set(TUNE.map((p) => p.id)).size === TUNE.length, 'jede Regler-ID nur einmal');
const bad = TUNE.filter((p) => !(Number.isFinite(p.def) && p.def >= p.min && p.def <= p.max)); ok(!bad.length, `Standardwerte liegen innerhalb der Grenzen ${bad.map((p) => p.id).join(', ')}`);
const gg = TUNE.find((p) => p.key === 'gasGain'); setTune(gg, 0.5); ok(airCfg.gasGain === 0.5 && isChanged(gg), 'Regler „Gas drag on air“ setzt airCfg.gasGain');
const ss = TUNE.find((p) => p.key === 'substeps'); setTune(ss, 5.6); ok(airCfg.substeps === 6, 'ganzzahlige Regler runden (Luftschritte)');
resetTune(); ok(TUNE.every((p) => getTune(p) === p.def && !isChanged(p)), 'Zurücksetzen stellt alle Standardwerte wieder her');
