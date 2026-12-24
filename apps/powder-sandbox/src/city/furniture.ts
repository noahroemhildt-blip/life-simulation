/**
 * City Destroy – Möbel und Einrichtung als eigene Sprites (Frontalansicht im Raumschnitt, 1 px = 1 m).
 * Jedes Möbel besteht aus mehreren Materialien mit eigener Farbe und Form: Rahmen, Polster, Holzarten, Bücher, Stahl, Glas.
 * Zeile 0 = oben. Bodenmöbel stehen unten in der Raumvorlage (Raumhöhe 4); Wandstücke (Bilder, Tafeln) und Lampen hängen oben.
 */
export const SPRITES: Record<string, string[]> = {
  // Sitzmöbel: dunkler Rahmen/Armlehnen (1), helle Sitzkissen (2), Orange-Rot (3), Stahlfuß (9)
  sofa7: ['.11111.', '1222221', '1202021'],
  sofa5: ['.111.', '12221', '12021'],
  armchair4: ['.11.', '1221', '1221'],
  chair3: ['.3.', '333', '.9.', '999'],
  stool2: ['55', '99'],
  bench4: ['5555', '9..9'],
  // Tische und Ablagen: dunkles Holz (4), helles Holz (5), Stahl (9)
  desk5: ['44444', '9...9'],
  ktable4: ['5555', '9..9', '9..9'],
  conftable8: ['44444444', '9......9'],
  recdesk7: ['5555555', '4444444', '4444444'],
  tvbench5: ['44444', '9...9'],
  cabinet4: ['5555', '4994'],
  wallcab4: ['4444', '4994'],
  nightstand2: ['55', '99'],
  // Regale: Seitenwände (4), Böden (5), Bücher in drei Farben (6 7 8), Papier (p), Ordner (b)
  bookshelf5: ['47684', '45554', '48764', '45554'],
  bookshelf3: ['676', '555', '787', '555'],
  files5: ['4ppb4', '45554', '4bpp4', '45554'],
  shelf5: ['9Y1s9', '95559', '9s3Y9', '95559'],
  // Schlafen
  bed8: ['4.......', '40001111', '4mmmmmmm', '9......9'],
  wardrobe3: ['444', '454', '454', '444'],
  // Bildschirme und Technik: schwarzer Rahmen (=), Display (v), Platine (e)
  tv5: ['=vvv=', '====='],
  monitor3: ['=v=', '.9.'],
  board5: ['0v00v', '99999'],
  picture3: ['444', '4U4'],
  mirror2: ['GG', 'GG'],
  till3: ['=v=', 'kkk'],
  rack3: ['eve', 'eoe', '999'],
  copier4: ['.pp.', 'kkkk', 'k=ek', '9..9'],
  filecab2: ['99', '9=', '99'],
  coffee2: ['k=', 'kk'],
  // Küche und Bad: Haushaltsgerät (k), Sanitärkeramik (I), Wasser (w)
  fridge2: ['kk', 'k9', 'kk', 'kk'],
  toilet3: ['I..', 'III'],
  tub5: ['I...I', 'IwwwI', 'IIIII'],
  sink3: ['III', '.I.'],
  divider3: ['9', '9', '9'],
  // Pflanzen: Blattwerk (n), Stamm (N), Tontopf (*)
  plant3: ['.n.', 'nnn', '.N.', '***'],
  plant1: ['n', 'N', '*'],
  // Technik
  hvac3: ['HHH', 'HeH', 'HHH'],
  gcyl2: ['gg', 'gg', 'gg'],
  oiltank3: ['999', '9O9', '999'],
  elbox2: ['9e', '9e', '99'],
  // Laden und Lager
  clothrack6: ['999999', 's1s3s2', 's1s3s2', '9....9'],
  dress3: ['.0.', 's1s', 's1s', '.9.'],
  crate3: ['xxx', 'x5x'],
  clight: ['o'],
};
const NO_FLOOR = new Set(['picture3', 'mirror2', 'board5', 'monitor3', 'till3', 'tv5', 'clight', 'wallcab4', 'coffee2']);
export type Item = [name: string | string[], x: number, y?: number];
export interface Placement { name: string; x: number; y: number; rows: string[] }
/** Platzierungen auflösen (Bodenmöbel unten, Wandstücke oben, y erzwingt eine Zeile) */
export const resolve = (items: Item[], h = 4): Placement[] => items.map(([n, x, y]) => {
  const sp = typeof n === 'string' ? SPRITES[n] : n;
  if (!sp) throw new Error('unbekanntes Sprite ' + n);
  return { name: typeof n === 'string' ? n : 'rows', x, y: y ?? (NO_FLOOR.has(n as string) ? 0 : h - sp.length), rows: sp };
});
/** Raumvorlage aus Sprites zusammensetzen; Fehler bei Überlauf. */
export const compose = (w: number, items: Item[], h = 4): string[] => {
  const g = Array.from({ length: h }, () => Array.from({ length: w }, () => '.'));
  for (const pl of resolve(items, h)) pl.rows.forEach((row, dy) => [...row].forEach((ch, dx) => {
    if (ch === '.') return;
    const X = pl.x + dx, Y = pl.y + dy;
    if (X < 0 || X >= w || Y < 0 || Y >= h) throw new Error(`Sprite ${pl.name} außerhalb (${X},${Y}) in Breite ${w}`);
    g[Y][X] = ch;
  }));
  return g.map((r) => r.join(''));
};
export const rowOf = (ch: string, len: number) => [ch.repeat(len)];
