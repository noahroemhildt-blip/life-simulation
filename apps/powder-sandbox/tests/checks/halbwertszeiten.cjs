// Halbwertszeiten des langlebigsten Isotops gegen Literaturwerte (NUBASE2020 / Wikipedia), unabhängig von periodic.ts abgetippt
const dir = process.argv[2]; const { PERIODIC } = require(dir + '/periodic.js');
const ok = (n, c) => console.log((c ? 'OK  ' : 'FEHLER ') + n);
const Y = 3.15576e7, D = 86400, H = 3600, M = 60;
// [Z, Isotop, Halbwertszeit in s, erlaubte Abweichung als Faktor]
const REF = [
  [43, 'Tc-97', 4.21e6 * Y, 1.05], [61, 'Pm-145', 17.7 * Y, 1.05], [84, 'Po-209', 124 * Y, 1.25], [85, 'At-210', 8.1 * H, 1.05], [86, 'Rn-222', 3.8235 * D, 1.02],
  [87, 'Fr-223', 22.0 * M, 1.05], [88, 'Ra-226', 1600 * Y, 1.02], [89, 'Ac-227', 21.772 * Y, 1.02], [90, 'Th-232', 1.405e10 * Y, 1.02], [91, 'Pa-231', 3.276e4 * Y, 1.02],
  [92, 'U-238', 4.468e9 * Y, 1.02], [93, 'Np-237', 2.144e6 * Y, 1.02], [94, 'Pu-244', 8.13e7 * Y, 1.05], [95, 'Am-243', 7364 * Y, 1.02], [96, 'Cm-247', 1.56e7 * Y, 1.05],
  [97, 'Bk-247', 1380 * Y, 1.05], [98, 'Cf-251', 898 * Y, 1.05], [99, 'Es-252', 471.7 * D, 1.05], [100, 'Fm-257', 100.5 * D, 1.05], [101, 'Md-258', 51.5 * D, 1.05],
  [102, 'No-259', 58 * M, 1.1], [103, 'Lr-266', 11 * H, 2],
  [104, 'Rf-267', 1.3 * H, 2.5], [105, 'Db-268', 16 * H, 2.5], [106, 'Sg-269', 14 * M, 3], [107, 'Bh-270', 2.4 * M, 3], [108, 'Hs-269', 16, 3], [109, 'Mt-278', 4.5, 3],
  [110, 'Ds-281', 14, 3], [111, 'Rg-282', 100, 3], [112, 'Cn-285', 30, 3], [113, 'Nh-286', 9.5, 3], [114, 'Fl-289', 1.9, 3], [115, 'Mc-290', 0.65, 3],
  [116, 'Lv-293', 0.06, 3], [117, 'Ts-294', 0.05, 3], [118, 'Og-294', 0.0007, 3],
];
const byZ = new Map(PERIODIC.map((p) => [p.z, p]));
let bad = 0;
for (const [z, iso, ref, f] of REF) {
  const hl = byZ.get(z)?.halfLife;
  const good = hl != null && hl / ref <= f && ref / hl <= f;
  if (!good) { bad++; console.log('   ' + iso + ': ' + hl + ' s statt ' + ref.toPrecision(4) + ' s'); }
}
ok('Halbwertszeiten von ' + REF.length + ' radioaktiven Elementen stimmen mit der Literatur überein (' + bad + ' Abweichungen)', bad === 0);
const radio = PERIODIC.filter((p) => p.radioactive).map((p) => p.z).sort((a, b) => a - b);
const expect = REF.map((r) => r[0]);
ok('genau Tc, Pm und alle Elemente ab Po sind radioaktiv (' + radio.length + ')', radio.length === expect.length && radio.every((z, i) => z === expect[i]));
ok('Uran zerfällt langsamer als Radium, Radium langsamer als Radon', byZ.get(92).halfLife > byZ.get(88).halfLife && byZ.get(88).halfLife > byZ.get(86).halfLife);
