/**
 * City Destroy – Modelle aller Bauteile (Seitenschnitt, 1 px = 1 m, Wände und Decken 1 px dick).
 * Raster: Zeile 0 oben. Zeichen siehe legend.ts. Raumvorlagen enthalten nur die lichte Höhe (3 Zeilen); der Fußboden ist die Decke darunter.
 */
export type Group = 'room' | 'stair' | 'shaft' | 'roof' | 'balcony' | 'shop' | 'park' | 'bridge' | 'street' | 'special' | 'vehicle' | 'hall' | 'furniture';
export interface Part {
  id: string; group: Group; name: string; w: number; h: number; rows: string[];
  /** Nutzung/Raumart, steuert die Auswahl im Generator */
  use?: string;
  /** Mindest- und Höchstbreite, in der die Vorlage gedehnt werden darf (Leerraum rechts) */
  stretch?: [number, number];
  /** Brandlast-Sollbereich: Anteil brennbarer Pixel an der Rasterfläche (min, max) */
  fire?: [number, number];
  /** Zeile, in der die Geländeoberfläche liegt (Zeilen darunter liegen unter der Erde); nur bei Bauteilen, die ins Gelände reichen */
  ground?: number;
  /** Möbel-Platzierungen (relativ zur Rasterecke) für die hochaufgelöste Darstellung */
  props?: Placement[];
}
import { SPRITES, compose, resolve, rowOf, Item, Placement } from './furniture';
const mk = (id: string, group: Group, name: string, rows: string[], extra: Partial<Part> = {}): Part => ({ id, group, name, w: rows[0].length, h: rows.length, rows, ...extra });
/** Rechteck aus einem Zeichen */
const fill = (w: number, h: number, c: string) => Array.from({ length: h }, () => c.repeat(w));

// ───────────────────────── Raumvorlagen (lichte Höhe 4, aus Möbel-Sprites zusammengesetzt, siehe furniture.ts) ─────────────────────────
const room = (id: string, name: string, use: string, w: number, items: Item[], fire: [number, number]) => {
  let rows = compose(w, items), cut = 0;
  if (use === 'store') { while (rows.length > 1 && !/[^.]/.test(rows[0])) { rows = rows.slice(1); cut++; } } // Lagerräume: leere Kopfzeile weg, damit gestapelte Regale ohne Lücke aufeinanderstehen
  return mk(id, 'room', name, rows, { use, fire, props: resolve(items).filter((p) => p.name !== 'rows' && p.name !== 'clight').map((p) => ({ ...p, y: p.y - cut })) });
};
export const ROOMS: Part[] = [
  // Wohnen
  room('living12', 'Living room (bookcase, sofa)', 'living', 12, [['bookshelf5', 0], ['sofa7', 5], ['clight', 8, 0]], [0.25, 0.6]),
  room('living9', 'Living room (TV unit, armchair)', 'living', 9, [['tvbench5', 0], ['tv5', 0, 0], ['armchair4', 5], ['clight', 7, 0]], [0.25, 0.6]),
  room('bedroom13', 'Bedroom (wardrobe, bed, night stand)', 'living', 13, [['wardrobe3', 0], ['bed8', 3], ['nightstand2', 11], ['clight', 12, 1], ['clight', 6, 0]], [0.2, 0.5]),
  room('kidroom10', 'Child room (desk, chair, shelf)', 'living', 10, [['monitor3', 1], ['desk5', 0], ['chair3', 5], ['bookshelf3', 7], ['clight', 5, 0]], [0.2, 0.5]),
  room('kitchen10', 'Kitchen (fridge, cabinets, table)', 'living', 10, [['fridge2', 0], ['wallcab4', 2, 0], ['cabinet4', 2], ['ktable4', 6], ['clight', 6, 0]], [0.3, 0.6]),
  room('bath8', 'Bathroom (tub, toilet, mirror)', 'living', 8, [['tub5', 0], ['toilet3', 5], ['mirror2', 5, 0], ['clight', 2, 0]], [0, 0.05]),
  // Flur, Eingang
  room('corridor8', 'Corridor (plant, bench, picture)', 'hall', 8, [['plant3', 0], ['bench4', 3], ['picture3', 3, 0], ['plant1', 7], ['clight', 7, 0]], [0, 0.4]),
  room('lobby14', 'Lobby (plant, reception desk, armchair)', 'hall', 14, [['plant3', 0], ['recdesk7', 3], ['armchair4', 10], ['clight', 5, 0], ['clight', 12, 0]], [0, 0.35]),
  // Büro
  room('office_open16', 'Open-plan office (2 workstations)', 'office', 16, [['desk5', 0], ['monitor3', 1], ['chair3', 5], ['desk5', 8], ['monitor3', 9], ['chair3', 13], ['clight', 4, 0], ['clight', 12, 0]], [0.2, 0.4]),
  room('office_open10', 'Workstation with file cabinet', 'office', 10, [['desk5', 0], ['monitor3', 1], ['chair3', 5], ['filecab2', 8], ['clight', 4, 0]], [0.2, 0.4]),
  room('office_boss16', 'Manager office (bookcase, plant, desk)', 'office', 16, [['bookshelf5', 0], ['plant3', 5], ['desk5', 8], ['monitor3', 9], ['chair3', 13], ['clight', 4, 0]], [0.25, 0.5]),
  room('meeting14', 'Meeting room (long table, board)', 'office', 14, [['chair3', 0], ['conftable8', 3], ['chair3', 11], ['board5', 3, 0], ['clight', 9, 0]], [0.1, 0.35]),
  room('reception10', 'Reception (desk, plant)', 'office', 10, [['recdesk7', 0], ['plant3', 7], ['clight', 4, 0]], [0.1, 0.4]),
  room('breakroom11', 'Break room (coffee, fridge, table)', 'office', 11, [['cabinet4', 0], ['coffee2', 1, 0], ['fridge2', 4], ['ktable4', 7], ['clight', 6, 0]], [0.15, 0.4]),
  room('copy8', 'Copy room (copier, cabinet, plant)', 'office', 8, [['copier4', 0], ['filecab2', 5], ['plant1', 7], ['clight', 4, 0]], [0.2, 0.5]),
  room('nook6', 'Office nook (plant, cabinet)', 'office', 6, [['plant3', 0], ['filecab2', 4], ['clight', 3, 0]], [0.1, 0.3]),
  room('archive10', 'Archive (shelving with files)', 'office', 10, [['files5', 0], ['files5', 5]], [0.8, 1]),
  room('wc11', 'Toilets (stalls, washbasin, mirror)', 'office', 11, [['toilet3', 0], ['divider3', 3], ['toilet3', 4], ['divider3', 7], ['sink3', 8], ['mirror2', 9, 0], ['clight', 5, 0]], [0, 0.05]),
  // Technik
  room('server11', 'Server room (racks, duct)', 'tech', 11, [[rowOf('H', 11), 0, 0], ['rack3', 0], ['rack3', 4], ['rack3', 8]], [0.4, 0.7]),
  room('plant12', 'Plant room (pipes, air handler, tanks)', 'tech', 12, [[rowOf('q', 12), 0, 0], ['hvac3', 0], ['gcyl2', 4], ['oiltank3', 7], ['elbox2', 10]], [0.1, 0.5]),
  // Lager und Laden
  room('store10', 'Warehouse bay (racks with goods)', 'store', 10, [['shelf5', 0], ['shelf5', 5]], [0.6, 0.85]),
  room('store8', 'Warehouse bay (rack, crates)', 'store', 8, [['shelf5', 0], ['crate3', 5]], [0.5, 0.85]),
  room('gasstore6', 'Gas cylinder store', 'store', 6, [['gcyl2', 0], ['gcyl2', 3]], [0, 0.1]),
  room('shop11', 'Shop floor (two shelf units)', 'shop', 11, [['shelf5', 0], ['shelf5', 6], ['clight', 5, 0]], [0.5, 0.8]),
  room('shop9', 'Shop floor (shelf, display dress)', 'shop', 9, [['shelf5', 0], ['dress3', 6], ['clight', 5, 0]], [0.4, 0.8]),
  room('checkout8', 'Checkout (counter, till, cashier chair)', 'shop', 8, [['cabinet4', 0], ['till3', 0, 0], ['chair3', 4], ['plant1', 7]], [0.2, 0.5]),
  room('cloth12', 'Clothing department (two racks)', 'shop', 12, [['clothrack6', 0], ['clothrack6', 6]], [0.6, 0.9]),
];
/** Möbel einzeln als Katalog-Einträge */
export const FURNITURE: Part[] = Object.entries(SPRITES).map(([id, rows]) => mk('furn_' + id, 'furniture', id, rows));

// ───────────────────────── Fahrzeuge ─────────────────────────
export const VEHICLES: Part[] = [
  mk('car', 'vehicle', 'Car', ['.VV.', 'VfVV'], { fire: [0.1, 0.2] }),
  mk('van', 'vehicle', 'Van', ['.VVV.', 'VVfVV'], { fire: [0.1, 0.2] }),
  mk('truck', 'vehicle', 'Truck', ['.....VV.', 'AAAA.VVV', 'VVVfVVVV'], {}),
];

// ───────────────────────── Treppen, Schächte ─────────────────────────
// Treppenhaus je Geschoss: 8 breit (Wände 1 px), Deckenzeile oben (Zeile 0) + 4 lichte Zeilen. Ein Lauf 45° (1 px Stufe), Podest am Kopf,
// Öffnung in der Decke über dem Lauf; das nächste Geschoss läuft gespiegelt weiter (Wendeltreppe im Schnitt).
export const stairCell = (rise: 'r' | 'l', mat = '#'): Part => {
  const rows = ['#....###', '#...M..#', '#..M...#', '#.M....#', '#M.....#'].map((r) => r.replace(/M/g, mat));
  const p = rise === 'r' ? rows : rows.map((r) => r.split('').reverse().join(''));
  return mk(`stairwell_${rise}${mat === 'T' ? '_wood' : ''}`, 'stair', `Stairwell cell, flight rising ${rise === 'r' ? 'right' : 'left'} (1 storey)`, p);
};
export const STAIRS: Part[] = [stairCell('r'), stairCell('l'), stairCell('r', 'T'), stairCell('l', 'T')];
/** Aufzugsschacht je Geschoss: Wände 1 px, Seil in der Mitte, Stahltür 2 px; unten Kabine */
export const SHAFTS: Part[] = [
  mk('elevator', 'shaft', 'Elevator shaft (per storey, cable, steel door)', ['#...#', '#.Z.#', '#.Z.#', '#.Z.d', '#.Z.d']),
  mk('elevator_car', 'shaft', 'Elevator shaft with cabin', ['#...#', '#.Z.#', '#.Z.#', '#AAAd', '#A.Ad']),
  mk('duct', 'shaft', 'Service shaft (cables, pipes)', ['#qQ#', '#qQ#', '#qQ#', '#qQ#']),
];

// ───────────────────────── Dächer ─────────────────────────
/** Flachdach auf der obersten Decke: Bitumen, Attika 1 px an beiden Enden, optional Wassertank 4 × 2 */
export const roofFlat = (w: number, tank = false): Part => {
  const pad = (r: string) => r.padEnd(w, '.').slice(0, w);
  const edge = (r: string) => (pad(r).slice(0, w - 1) + '#');
  // Wassertank: Stahlhülle 1 px (6 × 3) mit Wasser innen, steht auf der Dachhaut; die Unterkante der Hülle liegt in der Attika-Zeile
  const rows = tank && w >= 12 ? [pad('.SSSSSS'), pad('.SWWWWS'), edge('#SSSSSS'), 'u'.repeat(w)] : ['#' + '.'.repeat(w - 2) + '#', 'u'.repeat(w)];
  return mk(`roof_flat${w}${tank ? 't' : ''}`, 'roof', 'Flat roof (bitumen, parapet)', rows);
};
/** Satteldach auf der obersten Balkenlage: Holzstuhl, Ziegel außen, Höhe = halbe Breite */
export const roofGable = (w: number): Part => {
  const h = Math.floor(w / 2), rows: string[] = [];
  for (let r = 0; r < h; r++) {
    const left = h - 1 - r, a = Array.from({ length: w }, () => '.');
    a[left] = 'z'; a[w - 1 - left] = 'z';
    for (let x = left + 1; x <= w - 2 - left; x++) a[x] = (r === h - 1 || x === (w >> 1)) ? 'T' : '.';
    rows.push(a.join(''));
  }
  rows.push('T'.repeat(w)); // Balkenlage
  return mk(`roof_gable${w}`, 'roof', 'Gable roof (timber truss, tiles)', rows);
};
/** Hallendach: Blech auf Fachwerk */
export const roofHall = (w: number): Part => mk(`roof_hall${w}`, 'roof', 'Hall roof (sheet on truss)', ['A'.repeat(w), Array.from({ length: w }, (_, x) => (x % 2 ? '.' : 'h')).join('')]);
export const ROOF_EXTRAS: Part[] = [
  mk('antenna', 'roof', 'Antenna mast', ['J', 'J', 'J', 'J', 'S', 'S']),
  mk('plant_box', 'roof', 'Rooftop plant (HVAC)', ['HHHH', 'HeeH', 'AAAA']),
  mk('chimney', 'roof', 'Brick chimney', ['BB', 'B.', 'B.', 'B.', 'B.', 'BB']),
];

// ───────────────────────── Balkone, Ladenfront ─────────────────────────
export const BALCONIES: Part[] = [
  mk('balcony_l', 'balcony', 'Balcony (left of wall)', ['J..', '###']),
  mk('balcony_r', 'balcony', 'Balcony (right of wall)', ['..J', '###']),
];
export const SHOPFRONTS: Part[] = [
  mk('shopfront', 'shop', 'Shopfront (full-height glass, 1 px)', ['#', 'G', 'G', 'G']),
  mk('shopfront_door', 'shop', 'Shopfront with door (2 px opening)', ['#', 'G', '.', '.']),
];

// ───────────────────────── Straßen, Boden ─────────────────────────
/** Straße im Querschnitt: Gehweg 2, Bordstein 1 (liegt 1 px über der Fahrbahn), Fahrbahn, Bordstein, Gehweg; Zeile 0 = Gehwegniveau */
export const street = (lane: number, lanes: number): Part => {
  const road = Array.from({ length: lane * lanes }, (_, i) => (i > 0 && i % lane === 0 ? 'M' : 'a')).join('');
  const w = road.length + 6;
  return mk(`street${lanes}`, 'street', `${lanes}-lane street (${lane * lanes} px)`, ['PPK' + '.'.repeat(road.length) + 'KPP', 'PPK' + road + 'KPP', 'R'.repeat(w)], { ground: 0 });
};
export const STREETS = [street(4, 2), street(4, 4)];
/** Spalte der Untergrundschichten unter der Oberfläche (je 1 px Breite): Asphalt/Schotter gehören zur Straße, hier Erde und Fels */
export const GROUND_COLUMN = [...Array.from({ length: 12 }, () => 'E'), ...Array.from({ length: 20 }, () => 'L')];

// ───────────────────────── Brücken (Fahrbahn schließt bündig an die Straße an) ─────────────────────────
/** Balkenbrücke: Fahrbahn 3 px (Asphalt, Spannbeton), Widerlager an beiden Ufern, Pfeiler ab Spannweite 28 */
export const bridgeGirder = (span: number, depth: number): Part => {
  const w = span + 6, rows: string[] = [];
  const mid = span >= 28 ? (w >> 1) : -1;
  rows.push(Array.from({ length: w }, (_, x) => (x % 4 === 0 ? 'J' : '.')).join(''));
  rows.push('a'.repeat(w));
  rows.push('X'.repeat(w));
  rows.push('X'.repeat(w));
  for (let d = 0; d < depth; d++) rows.push(Array.from({ length: w }, (_, x) => (x < 3 || x >= w - 3 || (mid >= 0 && (x === mid || x === mid - 1)) ? 'X' : (d >= depth - 4 ? 'w' : '.'))).join(''));
  return mk(`bridge_girder${span}`, 'bridge', `Girder bridge, span ${span}`, rows, { ground: 4 });
};
/** Schrägseilbrücke: Pylon in der Mitte (2 px, 3/5 der Spannweite hoch), Seile alle 4 px zum Fahrbahnträger */
export const bridgeCable = (span: number, depth: number): Part => {
  const g = bridgeGirder(span, depth), w = g.w, py = Math.round(span * 0.6), rows = Array.from({ length: py }, () => '.'.repeat(w).split(''));
  const cx = w >> 1;
  for (let r = 0; r < py; r++) { rows[r][cx - 1] = 'X'; rows[r][cx] = 'X'; }
  for (let k = 1; cx - 1 - k * 4 >= 3; k++) for (const sgn of [-1, 1]) {
    const x = sgn < 0 ? cx - 1 - k * 4 : cx + k * 4;
    // Seil: gerade von der Pylonspitze (Bereich oben) zum Fahrbahnpunkt x, Zeichen Z
    const top = Math.max(1, 3 + (k - 1) * 2), dx = x - (sgn < 0 ? cx - 1 : cx), dy = py - top;
    for (let s = 0; s <= Math.abs(dx); s++) { const rx = (sgn < 0 ? cx - 1 : cx) + Math.sign(dx) * s, ry = Math.round(top + (dy * s) / Math.abs(dx)); if (rows[ry]) rows[ry][rx] = 'Z'; }
  }
  const out = rows.map((r) => r.join('')).concat(g.rows);
  return mk(`bridge_cable${span}`, 'bridge', `Cable-stayed bridge, span ${span}`, out, { ground: py + 4 });
};

// ───────────────────────── Park ─────────────────────────
export const PARK: Part[] = [
  mk('tree_s', 'park', 'Small tree', ['.n.', 'nnn', '.N.', '.N.'], { fire: [0.5, 0.8] }),
  mk('tree_m', 'park', 'Medium tree', ['.nnn.', 'nnnnn', 'nnnnn', '.nnn.', '..N..', '..N..', '..N..'], { fire: [0.7, 0.9] }),
  mk('tree_l', 'park', 'Large tree', ['..nnn..', '.nnnnn.', 'nnnnnnn', 'nnnnnnn', '.nnnnn.', '..nnn..', '...N...', '...N...', '...N...', '...N...', '..NNN..'], { fire: [0.6, 0.85] }),
  mk('bench', 'park', 'Bench', ['j..', 'jjj']),
  mk('lamp', 'park', 'Lamp post', ['J', 'J', 'J', 'J', 'J']),
  mk('flowerbed', 'park', 'Flower bed', ['U.U.U', 'KKKKK']),
  mk('pond', 'park', 'Pond (generator excavates the box and lines it with soil)', ['wwwwwww', 'wwwwwww', '.wwwww.'], { ground: 0 }),
  mk('fountain', 'park', 'Fountain', ['..w..', '.JwJ.', 'PPPPP']),
];

// ───────────────────────── Spezialbauten (aus Skizzen im Raster) ─────────────────────────
const canvas = (w: number, h: number) => Array.from({ length: h }, () => Array.from({ length: w }, () => '.'));
const rect = (c: string[][], x0: number, y0: number, w: number, h: number, ch: string) => { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if (c[y] && x >= 0 && x < c[0].length) c[y][x] = ch; };
const box = (c: string[][], x0: number, y0: number, w: number, h: number, ch: string) => { rect(c, x0, y0, w, 1, ch); rect(c, x0, y0 + h - 1, w, 1, ch); rect(c, x0, y0, 1, h, ch); rect(c, x0 + w - 1, y0, 1, h, ch); };
const out = (c: string[][]) => c.map((r) => r.join(''));
/** Tankstelle: Dach auf zwei Stützen, zwei Zapfsäulen, im Boden zwei Tanks in Betonwanne */
export const GAS_STATION = ((): Part => {
  const c = canvas(14, 9); rect(c, 0, 0, 14, 1, 'A'); rect(c, 0, 1, 1, 3, 'S'); rect(c, 13, 1, 1, 3, 'S');
  rect(c, 3, 2, 3, 2, 'k'); c[3][4] = 'f'; rect(c, 8, 2, 3, 2, 'k'); c[3][9] = 'f'; rect(c, 0, 4, 14, 1, 'P'); // Zapfsäule: Gehäuse mit Benzin innen
  box(c, 1, 5, 12, 4, '#'); rect(c, 2, 6, 4, 2, 'f'); rect(c, 8, 6, 4, 2, 'f');
  return mk('gas_station', 'special', 'Filling station (canopy, pumps, underground tanks)', out(c), { ground: 4 });
})();
/** Kirche: Schiff 14 × 8 mit Satteldach, Turm 5 × 22 mit Spitze, Strebepfeiler außen 1 px, Natursteinwände 1 px */
export const CHURCH = ((): Part => {
  const W = 24, H = 32, c = canvas(W, H), y0 = H - 1;
  box(c, 8, y0 - 8, 14, 9, 'B'); rect(c, 9, y0 - 8, 12, 1, 'T'); // Schiff mit Balkenlage
  for (const x of [12, 16, 19]) { rect(c, x, y0 - 6, 1, 3, 'G'); }
  for (const x of [8, 21]) for (let k = 1; k <= 3; k++) rect(c, x + (x < 10 ? -k : k), y0 - 8 + k * 2, 1, 8 - k * 2 + 1 - 0, 'B'); // Strebepfeiler (1 px)
  for (let r = 0; r < 4; r++) { c[y0 - 9 - r][8 + 1 + r] = 'z'; c[y0 - 9 - r][21 - 1 - r] = 'z'; } // Dach (flach geneigt)
  rect(c, 9 + 4, y0 - 12, 6, 1, 'T');
  box(c, 1, y0 - 21, 6, 22, 'B'); rect(c, 2, y0 - 21, 4, 1, 'T'); rect(c, 3, y0 - 14, 2, 3, 'G'); rect(c, 3, y0 - 6, 2, 3, 'G');
  for (let r = 0; r < 6; r++) rect(c, 1 + r, y0 - 22 - r, 6 - 2 * r, 1, r % 2 ? 'A' : 'A'); // Spitze (Blech)
  rect(c, 0, y0 + 0, 0, 0, 'P');
  return mk('church', 'special', 'Church with tower (stone walls 1 px, buttresses)', out(c), { ground: H - 1 });
})();
/** Schornstein: Backstein, 2 Wände je 1 px, innen hohl, 40 px hoch */
export const CHIMNEY = mk('smokestack', 'special', 'Industrial chimney (brick, hollow)', Array.from({ length: 40 }, (_, r) => (r < 2 ? 'BBBB' : 'B..B')).concat(['BBBB']), { ground: 40 });
/** Wasserturm: Stahlstützen, Tank 8 × 5 mit Hülle 1 px */
export const WATER_TOWER = ((): Part => {
  const c = canvas(10, 20); box(c, 0, 0, 10, 6, 'S'); rect(c, 1, 1, 8, 4, 'W');
  for (const x of [1, 8]) rect(c, x, 6, 1, 13, 'S');
  for (let k = 0; k < 3; k++) for (let x = 2; x <= 7; x++) if ((x + k) % 2 === 0) c[8 + k * 4][x] = 'S';
  rect(c, 0, 19, 10, 1, '#');
  return mk('water_tower', 'special', 'Water tower (steel frame, tank)', out(c), { ground: 19 });
})();
/** U-Bahn-Station unter der Straße: Betonkasten 26 × 9, Stützen alle 6 px, Bahnsteig, Zug, Zugang */
export const SUBWAY = ((): Part => {
  const c = canvas(26, 10); box(c, 0, 0, 26, 10, 'X');
  for (let x = 6; x < 25; x += 6) rect(c, x, 1, 1, 8, '#');
  rect(c, 1, 7, 24, 2, 'P'); rect(c, 10, 5, 8, 2, 'V'); rect(c, 11, 5, 6, 1, 'G'); rect(c, 3, 6, 1, 1, 'e');
  return mk('subway', 'special', 'Subway station box (under the street)', out(c), { ground: 0 });
})();
/** Hallenrahmen: Stahlstützen alle 12 px, Blechwand außen 1 px, Fachwerkdach, Kranbahn */
export const hallFrame = (w: number, h: number): Part => {
  const c = canvas(w, h + 2); rect(c, 0, 2, 1, h, 'A'); rect(c, w - 1, 2, 1, h, 'A');
  for (let x = 0; x < w; x += 12) rect(c, x, 2, 1, h, 'S'); rect(c, w - 1, 2, 1, h, 'S');
  rect(c, 0, 0, w, 1, 'A'); for (let x = 0; x < w; x++) c[1][x] = x % 2 ? '.' : 'h';
  rect(c, 1, 4, w - 2, 1, 'S');
  rect(c, 0, h + 1, w, 1, '#');
  return mk(`hall_frame${w}x${h}`, 'hall', 'Hall frame (steel columns, sheet walls, truss roof, crane rail)', out(c));
};
/** Parkhausrampe, 25 % Steigung: 4 px Höhe auf 16 px Länge */
export const rampRight = mk('ramp_r', 'hall', 'Parking ramp (rising right)', ['............####', '........####....', '....####........', '####............'].map((r) => r.padEnd(16, '.').slice(-16)));
export const rampLeft = mk('ramp_l', 'hall', 'Parking ramp (rising left)', rampRight.rows.map((r) => r.split('').reverse().join('')));

/** Alle Bauteile auf einen Blick (Katalog) */
export const ALL_PARTS: Part[] = [
  ...ROOMS, ...FURNITURE, ...VEHICLES, ...STAIRS, ...SHAFTS, roofFlat(12), roofFlat(12, true), roofGable(13), roofHall(24), ...ROOF_EXTRAS,
  ...BALCONIES, ...SHOPFRONTS, ...STREETS, bridgeGirder(24, 12), bridgeGirder(36, 12), bridgeCable(48, 12), ...PARK,
  GAS_STATION, CHURCH, CHIMNEY, WATER_TOWER, SUBWAY, hallFrame(36, 8), rampRight, rampLeft,
];
