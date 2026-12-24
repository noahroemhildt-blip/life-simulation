// Prüft die Stadt-Bauteile und generierten Gebäude (1 px = 1 m): Rechteck-Raster, nur Legendenzeichen, Seed-Determinismus, Struktur, Brennstoff.
const path = require('path'); const OUT = process.argv[2];
const C = path.join(OUT, 'city');
const { ALL_PARTS } = require(path.join(C, 'parts.js')); const { RECIPES } = require(path.join(C, 'types.js'));
const { assemble } = require(path.join(C, 'assemble.js')); const { LEGEND } = require(path.join(C, 'legend.js'));
const { HI_SPRITES, hiRows, HI } = require(path.join(C, 'hires.js')); const { SPRITES } = require(path.join(C, 'furniture.js'));
let fails = 0; const bad = (m) => { fails++; console.log('FEHLER ' + m); };
const okc = (ch) => ch === '.' || ch === ' ' || LEGEND[ch];
const chk = (name, rows) => {
  const w = rows[0].length;
  rows.forEach((r, i) => { if (r.length !== w) bad(`${name}: Zeile ${i} Länge ${r.length}≠${w}`); for (const ch of r) if (!okc(ch)) { bad(`${name}: unbekanntes Zeichen '${ch}'`); break; } });
};
const ids = new Set();
for (const p of ALL_PARTS) { if (ids.has(p.id)) bad('doppelte Part-ID ' + p.id); ids.add(p.id); chk('part ' + p.id, p.rows); if (p.rows.length !== p.h || p.rows[0].length !== p.w) bad(`part ${p.id}: w/h passen nicht`); }
console.log(`${ALL_PARTS.length} Bauteile geprüft`);
for (const name of Object.keys(SPRITES)) { const lo = SPRITES[name], hi = hiRows(name); chk('hires ' + name, hi); if (hi.length !== lo.length * HI || hi[0].length !== lo[0].length * HI) bad(`hires ${name}: ${hi[0].length}×${hi.length} statt ${lo[0].length * HI}×${lo.length * HI}`); }
for (const name of Object.keys(HI_SPRITES)) if (!SPRITES[name]) bad('hires ohne Sprite: ' + name);
console.log(`${Object.keys(HI_SPRITES).length} Sprites von Hand in ${HI}x Auflösung, Rest hochgerechnet`);
const BURN = new Set(Object.keys(LEGEND).filter((c) => LEGEND[c].burn && LEGEND[c].burn !== 'none'));
const hash = (b) => b.rows.join('|');
let n = 0;
for (const r of RECIPES) {
  let fire = [];
  for (let seed = 1; seed <= 25; seed++) {
    const b = assemble(r, seed); n++;
    const tag = `${r.key} seed ${seed}`;
    chk(tag, b.rows);
    if (b.rows.length !== b.h || b.rows[0].length !== b.w) bad(tag + ': Maße');
    for (const p of b.props) { const sp = SPRITES[p.name]; if (!sp || p.x < 0 || p.y < 0 || p.x + sp[0].length > b.w || p.y + sp.length > b.h) { bad(`${tag}: Möbel ${p.name} außerhalb`); break; } }
    if (!b.props.length && r.key !== 'parking') bad(tag + ': keine Möbel');
    if (hash(b) !== hash(assemble(r, seed))) bad(tag + ': nicht deterministisch');
    if (b.w > 130 || b.h > 300) bad(`${tag}: zu groß ${b.w}×${b.h}`);
    const solid = b.rows.reduce((a, row) => a + [...row].filter((c) => c !== "." && c !== " ").length, 0);
    const burn = b.rows.reduce((a, row) => a + [...row].filter((c) => BURN.has(c)).length, 0);
    if (!(solid > b.w * 3)) bad(tag + ': fast leer');
    // Fundament: unterste Zeile ist am Boden durchgehend fest (mind. 60 %)
    const last = b.rows[b.rows.length - 1]; const sol = [...last].filter((c) => c !== "." && c !== " ").length;
    if (sol < b.w * 0.6) bad(`${tag}: Fundament lückenhaft (${sol}/${b.w})`);
    // keine schwebenden Teile: alles muss mit dem Boden zusammenhängen (8er-Nachbarschaft, ohne Fenster/Luft)
    const W = b.w, H = b.h, seen = new Uint8Array(W * H), st = [];
    const fill = (x, y) => b.rows[y][x] !== '.' && b.rows[y][x] !== ' ';
    for (let x = 0; x < W; x++) if (fill(x, H - 1)) { seen[(H - 1) * W + x] = 1; st.push([x, H - 1]); }
    while (st.length) { const [x, y] = st.pop(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= H || seen[Y * W + X] || !fill(X, Y)) continue; seen[Y * W + X] = 1; st.push([X, Y]); } }
    let float = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (fill(x, y) && !seen[y * W + x]) float++;
    if (float > solid * 0.03) bad(`${tag}: ${float} schwebende Pixel (${(100 * float / solid).toFixed(1)} %)`);
    fire.push(burn / solid);
  }
  const avg = fire.reduce((a, b) => a + b, 0) / fire.length;
  console.log(`${r.key}: Brennstoffanteil Ø ${(avg * 100).toFixed(1)} %`);
  if (avg < 0.01 || avg > 0.8) bad(`${r.key}: Brennstoffanteil unplausibel`);
}
console.log(`${n} Gebäude erzeugt`);
if (fails) process.exit(1); console.log('OK Stadt-Modelle');
