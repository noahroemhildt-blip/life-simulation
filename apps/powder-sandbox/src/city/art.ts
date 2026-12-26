/** City Destroy – handgepixelte Bilder der Waffen (ein Bildpunkt = halber Meter). Gezeichnet wird nur mit Rechtecken. */
export type Art = string[];
const PAL: Record<string, string> = {
  k: '#14161b', d: '#414a39', m: '#66735a', l: '#95a385', w: '#a6e4ff', r: '#d7322f', R: '#8f1d1d', y: '#f2c230', Y: '#fff08a', o: '#ff8c1a',
  s: '#8d96a6', S: '#d9dee8', W: '#ffffff', b: '#6e4221', B: '#ad7640', g: '#3a6230', G: '#6fa055', c: '#cfc8b4', C: '#efeadb', n: '#2a2f3a',
};
/** Bild mit Mittelpunkt (x, y) in Weltpixeln zeichnen */
export function blit(c: CanvasRenderingContext2D, art: Art, x: number, y: number, flip = false) {
  const w = art[0].length, x0 = Math.round((x - w / 4) * 2) / 2, y0 = Math.round((y - art.length / 4) * 2) / 2;
  art.forEach((row, j) => {
    for (let i = 0; i < row.length;) {
      const ch = row[i]; let n = 1; while (row[i + n] === ch) n++;
      if (PAL[ch]) { c.fillStyle = PAL[ch]; c.fillRect(x0 + (flip ? w - i - n : i) / 2, y0 + j / 2, n / 2, 0.5); }
      i += n;
    }
  });
}
/** Um 90° gedreht (verlustfrei) */
export const turn = (a: Art): Art => [...a[0]].map((_, i) => a.map((row) => row[i]).reverse().join(''));
const turns = (a: Art) => { const b = turn(a), c = turn(b); return [a, b, c, turn(c)]; };

const HAMMER_UP: Art = [
  '....kkkkkkkkkk....',
  '...kSSSSSSSSSSk...',
  '...kSssssssssnk...',
  '...kssssssssnnk...',
  '...kssssssssnnk...',
  '...knnnnnnnnnnk...',
  '....kkkkBBkkkk....',
  '.......kBbk.......',
  '.......kBbk.......',
  '.......kBbk.......',
  '.......kBbk.......',
  '.......kBbk.......',
  '.......kBbk.......',
  '.......kBbk.......',
  '.......krrk.......',
  '.......kRrk.......',
  '.......krRk.......',
  '........kk........',
];
const HAMMER_MID: Art = [
  '............kk....',
  '...........kSSk...',
  '..........kSSssk..',
  '.........kSsssssk.',
  '..........kssssnnk',
  '.........kBksnnnk.',
  '........kBbk.knk..',
  '.......kBbk...k...',
  '......kBbk........',
  '.....kBbk.........',
  '....kBbk..........',
  '...kBbk...........',
  '..krrk............',
  '.kRrk.............',
  'krRk..............',
  '.kk...............',
];
export const HAMMER = [HAMMER_UP, HAMMER_MID, turn(HAMMER_UP)];

const GRENADE_A: Art = [
  '....kkkk....',
  '...kSSssk...',
  '...kkssk.k..',
  '..kGGGGGkSk.',
  '.kGWGgGgGksk',
  '.kGGggggggsk',
  '.kggkggkggk.',
  '.kGGgggggdk.',
  '.kggkggkgdk.',
  '..kggggddk..',
  '...kddddk...',
  '....kkkk....',
];
export const GRENADE = turns(GRENADE_A);
export const GRENADE_ARMED: Art = GRENADE_A.map((row) => row.replace(/G/g, 'r').replace(/W/g, 'Y'));

export const DYNAMITE: Art = [
  '..kkk..kkk..kkk..',
  '..kCk..kCk..kCk..',
  '.kkkkkkkkkkkkkkk.',
  '.kWrRkrWrRkrrRRk.',
  '.kWrRkrWrRkrrRRk.',
  '.kWrRkrWrRkrrRRk.',
  'kBBBBBBBBBBBBBBBk',
  'kbbbbbbbbbbbbbbbk',
  '.kWrRkrWrRkrrRRk.',
  '.kWrRkrWrRkrrRRk.',
  '.kWrRkrWrRkrrRRk.',
  '.kWrRkrWrRkrrRRk.',
  'kBBBBBBBBBBBBBBBk',
  'kbbbbbbbbbbbbbbbk',
  '.kWrRkrWrRkrrRRk.',
  '.kWrRkrWrRkrrRRk.',
  '.kkkkkkkkkkkkkkk.',
];
export const SPARK: Art[] = [
  ['...y...', '.y.Y.y.', '..YWY..', 'yYWWWYy', '..YWY..', '.y.Y.y.', '...y...'],
  ['.o...o.', '..y.y..', '...W...', '..WYW..', '...W...', '..y.y..', '.o...o.'],
];

const MOLOTOV_A: Art = [
  '...oYo...',
  '..oYYo...',
  '...cCk...',
  '..kcCck..',
  '...kGk...',
  '...kWk...',
  '..kGWgk..',
  '.kGWgggk.',
  '.kGWgggk.',
  '.kCCCCCk.',
  '.kCrrrCk.',
  '.kgooogk.',
  '.kgoyogk.',
  '..kkkkk..',
];
export const MOLOTOV = turns(MOLOTOV_A);

export const ROCKET: Art[] = [
  [
    '......kkkk..................',
    '......krrrk.................',
    '..y....kRrrk................',
    '.oYo.kkkkkkkkkkkkkkkkkkk....',
    'oYWYyknSSSSSSSSSSrrSSSSSkk..',
    'YWWWYknSssssswwssrrssssssrrk',
    'oYWYyknssssssssssrrsssssRk..',
    '.oYo.kkkkkkkkkkkkkkkkkkk....',
    '..y....kRRRk................',
    '......kRRRk.................',
    '......kkkk..................',
  ],
  [
    '......kkkk..................',
    '......krrrk.................',
    '.......kRrrk................',
    '..y..kkkkkkkkkkkkkkkkkkk....',
    '.ooYyknSSSSSSSSSSrrSSSSSkk..',
    'oyYWWknSssssswwssrrssssssrrk',
    '.ooYyknssssssssssrrsssssRk..',
    '..y..kkkkkkkkkkkkkkkkkkk....',
    '.......kRRRk................',
    '......kRRRk.................',
    '......kkkk..................',
  ],
];

const BOMBER_BODY: Art = [
  '..kkkk..................................................',
  '..kmmkk.................................................',
  '..kmmmmk................................................',
  '..kmmmmmk.........................kkkkkkk...............',
  '..kmmrrmmk......................kkwwwkwwwkk.............',
  '..kmmrrmmmkkkkkkkkkkkkkkkkkkkkkkkwwwwkwwwwkkkkkk........',
  '.kkmmmmmmllllllllllllllllllllllllkkkkkkkkkklllllkkk.....',
  'kmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmkk...',
  'kmmmmmmmmmmmmmmmmmyymmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmk..',
  '.kkmmmmmmmmmmmmmmyrryyyyyymkkkkkkkkkkkkkkkkmmmmwwmmmmmk.',
  '...kkkkddddddddddddyyddddddkllllllllllllllllkdddwwddddk.',
  '.kmmmmmkkkkkdddddddddddddddkmmmmmmmmmmmmmmkdddddddddkk..',
  '.kkkkkkk....kkkkkkddddddddddkmmmmmmmmmmmmkddddddkkkk....',
  '..................kkkkkkkkkkkkddddddddddkkkkkkkk........',
  '.............................knnk.knnk.knnk.............',
  '..............................kk...kk...kk..............',
];
/** Flugzeug mit drehender Luftschraube (2 Bilder) */
export const BOMBER: Art[] = [0, 1].map((f) => BOMBER_BODY.map((row, j) => {
  const prop = j >= 2 && j <= 14 ? (f === 0 ? (Math.abs(j - 8) < 6 ? 'S' : 's') : Math.abs(j - 8) < 3 ? 's' : '.') : '.';
  return row + (j === 8 ? 'kk' : '.' + prop);
}));

const BOMB_DOWN: Art = [
  'kk....kk',
  'kdk..kdk',
  'kddkkddk',
  '.kkddkk.',
  '..kmdk..',
  '.kmmmdk.',
  'kyyyyyyk',
  'klmmmmdk',
  'klmmmmdk',
  'klmmmmdk',
  'kmmmmmdk',
  '.kmmmdk.',
  '..kmdk..',
  '...kk...',
];
const BOMB_SLANT: Art = [
  'kk..k.......',
  'kdk.kk......',
  '.kdkddk.....',
  '..kddkkk....',
  'kkddkmmmk...',
  '.kkkmmyymk..',
  '...kmyylmmk.',
  '...kmylmmmk.',
  '....kmmmmdk.',
  '.....kmmddk.',
  '......kdddk.',
  '.......kkk..',
];
/** fallende Bombe: waagrecht (frisch abgeworfen), schräg, senkrecht */
export const BOMB = [turn(turn(turn(BOMB_DOWN))), BOMB_SLANT, BOMB_DOWN];

export const CANISTER: Art = [
  '.kk......kk.',
  '.ksk....ksk.',
  '.kssk..kssk.',
  '.ksskkkkssk.',
  '..kkSssskk..',
  '..kSSsssnk..',
  '..kyyyyyyk..',
  '..kkykkykk..',
  '..kSSsssnk..',
  '..kSSsssnk..',
  '..kSSsssnk..',
  '..kkykkykk..',
  '..kyyyyyyk..',
  '..kSSsssnk..',
  '..kSsssnnk..',
  '...kSssnk...',
  '....kssk....',
  '.....kk.....',
];
export const SHELL: Art = CANISTER.map((row) => row.slice(0, 6));
export const BOMBLET: Art[] = [
  ['...k...', '..kyk..', '.kSsnk.', 'kSsssnk', '.ksnnk.', '..knk..', '...k...'],
  ['.......', '.kkkkk.', '.kSsnk.', '.kyyyk.', '.ksnnk.', '.kkkkk.', '.......'],
];

const CHUTE: Art = [
  '..............kkkkkkkkkkk..............',
  '.........kkkkkCCCCrrrCCCCkkkkk.........',
  '......kkkCCCCCCCCrrrrrCCCCCCCCkkk......',
  '....kkCCrrrrCCCCCrrrrrCCCCCrrrrCCkk....',
  '..kkCCCrrrrrCCCCrrrrrrrCCCCrrrrrCCCkk..',
  '.kCCCCrrrrrrCCCCrrrrrrrCCCCrrrrrrCCCCk.',
  'kCCCCCrrrrrrCCCCrrrrrrrCCCCrrrrrrCCCCCk',
  'kkkkCCkkkkrrkkkkkkkkkkkkkkkkrrkkkkCCkkk',
  '....kk....kk.......k.......kk....kk....',
  '.....k.....k.......k.......k.....k.....',
  '......k....k.......k.......k....k......',
  '.......k....k......k......k....k.......',
  '........k...k......k......k...k........',
  '.........k..k......k......k..k.........',
  '..........k..k.....k.....k..k..........',
  '...........k.k.....k.....k.k...........',
  '............kk.....k.....kk............',
  '.............kk....k....kk.............',
];
const WARHEAD: Art = [
  '...kkkkkkkkkk...',
  '...kddkkkkddk...',
  '...kddk..kddk...',
  '...kkkddddkkk...',
  '....kkddddkk....',
  '...kllmmmmddk...',
  '..kllmmmmmmddk..',
  '.kllmmmmmmmmddk.',
  '.kyyyyyyyyyyyyk.',
  '.kykyykyykyykyk.',
  '.kllmmmyymmmddk.',
  '.kllmmykkymmddk.',
  '.kllmyykkyymddk.',
  '.kllmmmyymmmddk.',
  '.kyyyyyyyyyyyyk.',
  '.kllmmmmmmmmddk.',
  '..kllmmmmmmddk..',
  '..klmmmmmmmddk..',
  '...kllmmmmddk...',
  '....klmmmddk....',
  '.....kkmmkk.....',
  '.......kk.......',
];
export const NUKE = { chute: CHUTE, bomb: WARHEAD };

/** Runder Gesteins- bzw. Metallkörper mit Licht von links oben; `hot` = glühende Unterseite */
function ball(n: number, tones: string, hot: number): Art {
  return Array.from({ length: n }, (_, j) => Array.from({ length: n }, (_, i) => {
    const x = (i - (n - 1) / 2) / (n / 2), y = (j - (n - 1) / 2) / (n / 2), d = Math.hypot(x, y);
    if (d > 1) return '.';
    if (d > 0.88) return 'k';
    // grobe Körnung aus 3×3-Flecken
    const h = Math.sin(((i / 3) | 0) * 127.1 + ((j / 3) | 0) * 311.7 + hot * 74.7) * 43758.5453, noise = h - Math.floor(h);
    if (hot && y - x * 0.6 + noise * 0.5 > 0.35) return y - x * 0.6 > 0.85 ? 'Y' : noise > 0.3 ? 'o' : 'r';
    return tones[Math.max(0, Math.min(tones.length - 1, Math.floor(((x + y) * 0.7 + 0.7 + noise * 0.25) * tones.length / 1.5)))];
  }).join(''));
}
export const IRON_BALL = ball(19, 'Sssnnk', 0);
export const METEOR = [1, 2, 3].map((f) => ball(31, 'BBbbnk', f));

const JET_BODY: Art = [
  '...kk.........................................',
  '...kSk........................................',
  '...ksSk.......................................',
  '...ksSSk......................................',
  '...krrSSk.....................................',
  '...ksSSSSk................kkkkkkk.............',
  '...kssSSSSk.............kkwwwWkwwkk...........',
  '.kkkkkkkkkkkkkkkkkkkkkkkkwwwwwkwwwwkkkk.......',
  'knnkSSSSSSSSSSSSSSSSSSSSSkkkkkkkkkSSSSSkkkk...',
  'knnkssssssssssssssrrsssssssssssssssssssssssskk',
  'knnkssssssssssssssrrsssssssssssssssssssskkkk..',
  '.kkkkkkkknnnnnnnnnnnnnnnnnnnnnnnnnkkkkkk......',
  '...kSSSSSk....kSSSSSSSSSsssskkkkk.............',
  '...kkkkkkk......kkssssssssk...................',
  '..................kkkyyyyyk...................',
  '....................kkkkkk....................',
];
/** Kampfjet: ohne Schub, Schub, Nachbrenner (Flamme links vom Heck) */
export const JET: Art[] = [['', '', ''], ['.oY', 'oYW', '.oY'], ['ooooYY', 'rooYWW', 'ooooYY']].map((flame) =>
  JET_BODY.map((row, j) => { const f = flame[j - 8] ?? ''; return '.'.repeat(6 - f.length) + f + row; }));
/** Schräglage verlustfrei: jede Spalte wird etwas verschoben (slope > 0 = Nase nach unten) */
export function shear(a: Art, slope: number): Art {
  if (!slope) return a;
  const w = Math.max(...a.map((r) => r.length)), pad = Math.ceil((Math.abs(slope) * w) / 2);
  return Array.from({ length: a.length + pad * 2 }, (_, j) => Array.from({ length: w }, (_, i) => a[j - pad - Math.round((i - w / 2) * slope)]?.[i] ?? '.').join(''));
}
