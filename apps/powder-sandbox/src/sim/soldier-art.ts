import { BASE, TEAM, blit, type Art } from './pixel';

/** Gepixelte Soldaten (ein Bildpunkt = halber Weltpixel), aus Kopf, Rumpf, Beinen und Waffe zusammengesetzt. Blickrichtung rechts. */
export type Soldier = 'infantry' | 'sniper' | 'machine-gunner' | 'rocketeer' | 'grenadier' | 'medic' | 'engineer' | 'flamer' | 'mortar' | 'aa' | 'para' | 'shield' | 'officer';
export type Pose = 'idle' | 'walk' | 'aim' | 'fire' | 'die' | 'crouch' | 'prone' | 'pronefire' | 'hurt' | 'down';

export const FRAMES: Record<Pose, number> = { idle: 2, walk: 4, aim: 1, fire: 2, die: 4, crouch: 1, prone: 2, pronefire: 2, hurt: 1, down: 2 };
/** Größe eines Bildes und Lage der Körpermitte; die Füße stehen auf der unteren Kante */
export const W = 34, H = 28, MID = 11;

const HEAD: Record<Soldier, Art> = {
  infantry: ['..kkkk..', '.kLLUUk.', 'kLUUUUuk', 'kTTTTTTk', 'kkkSSkSk', '.kSSSSk.', '..kssk..'],
  sniper: ['...kkk...', '..kLUUk..', '.kTTTTTk.', 'kuUUUUUuk', '.kSSkSk..', '.kuUUuk..', '..kkkk...'],
  'machine-gunner': ['..kkkkk..', '.kLLUUUk.', 'kLUUUUUuk', 'kTTTTTTTk', 'kuGwwGwwk', '.kSSSSsk.', '..kkkkk..'],
  grenadier: ['..kkkk..', '.kLLUUk.', 'kLUUUUuk', 'kTTTTTTk', 'kkkSSkSk', '.kSbbSk.', '..kbbk..'],
  medic: ['..kkkk..', '.kWWWWk.', 'kWWrrWWk', 'kWrrrrWk', 'kkkSSkSk', '.kSSSSk.', '..kssk..'],
  engineer: ['..kkkk..', '.kyyyyk.', 'kyyyyyyk', 'kTTTTTTk', 'kkkSSkSk', '.kSSSSk.', '..kssk..'],
  rocketeer: ['..kkkk..', '.kLUUUk.', 'kLUUUUuk', 'kTTTTTTk', 'kuwwkwwk', '.kSSSSk.', '..kssk..'],
  // Gasmaske, Stahlhelm mit Fernglas, Kopfhörer
  flamer: ['..kkkk..', '.kmMmmk.', 'kmmmmmmk', 'kTTTTTTk', 'kgwwgwwk', '.kggGGk.', '..kGGk..'],
  mortar: ['..kkkk..', '.kLLUUk.', 'kLUnUnuk', 'kTTTTTTk', 'kkGwkSkk', '.kSSSSk.', '..kssk..'],
  aa: ['..kkkk..', '.kLUUUk.', 'kLUUUUuk', 'kmTTTTTk', 'kmmkSSkk', '.kmSggk.', '..kssk..'],
  // rotes Barett, Helm mit Visier, Schirmmütze
  para: ['..kkkkk..', '.krrrrrk.', 'krrrrrkk.', 'kTTTTTTk.', 'kkkSSkSk.', '.kSSSSk..', '..kssk...'],
  shield: ['..kkkk..', '.kmMMmk.', 'kmMMMMmk', 'kTTTTTTk', 'kmwwwwwk', '.kwSSwk.', '..kkkk..'],
  officer: ['..kkkkk..', '.kuUUUuk.', 'kuuuyyuuk', 'kTTTTTTTk', 'kkkSSkkkk', '.kSSSsk..', '..kssk...'],
};
const TORSO: Record<Soldier, Art> = {
  infantry: ['.kkkkkk.', 'kLUUUUuk', 'kTTUBUuk', 'kLUUBUuk', 'kUBBUBBk', 'kUBBUBBk', 'kbbbybbk'],
  sniper: ['.kkkkkk.', 'kLuUULuk', 'kTTUuUuk', 'kuLUUuLk', 'kLUuLUuk', 'kUuULuUk', 'kbbbybbk'],
  'machine-gunner': ['.kkkkkkk.', 'kLUUUUyuk', 'kTTUUyUuk', 'kLUUyUUuk', 'kUUyUBBuk', 'kUyUUBBuk', 'kbbbbybbk'],
  grenadier: ['.kkkkkk.', 'kLUUUUuk', 'kTTUyUyk', 'kLUyUyUk', 'kUyUyUBk', 'kUBBUBBk', 'kbbbybbk'],
  medic: ['.kkkkkk.', 'kLUUUUuk', 'kWWWUUuk', 'kWrWUUuk', 'krrrUUuk', 'kWrWUBBk', 'kbbbybbk'],
  engineer: ['.kkkkkk.', 'kBUUUUBk', 'kTBUUBuk', 'kLUBBUuk', 'kUBUUBBk', 'kBUBBUBk', 'kbbbybbk'],
  rocketeer: ['.kkkkkk.', 'kLUUUUuk', 'kTTUUBuk', 'kBBUUBuk', 'kBrUBUuk', 'kBBBUUuk', 'kbbbybbk'],
  flamer: ['.kkkkkk.', 'kddUUUuk', 'kTdUUUuk', 'kLdUUUuk', 'kUddUUuk', 'kyyddBBk', 'kbbbybbk'],
  mortar: ['.kkkkkk.', 'kBUUUUBk', 'kTBUUBuk', 'kLUBBUUk', 'kyByByBk', 'kyByByBk', 'kbbbybbk'],
  aa: ['.kkkkkk.', 'kLUUUUuk', 'kTTUUUuk', 'kmmUUUuk', 'kmMUUBBk', 'kUUUUBBk', 'kbbbybbk'],
  para: ['.kkkkkk.', 'kLbUUbuk', 'kTTbbUuk', 'kLUbbUuk', 'kUbUUbuk', 'kUBBUBBk', 'kbbbybbk'],
  shield: ['.kkkkkk.', 'kmMMmmmk', 'kTTmmddk', 'kmddddmk', 'kdmmmmdk', 'kUBBUBBk', 'kbbbybbk'],
  officer: ['.kkkkkk.', 'kyUUUUyk', 'kTTUUyuk', 'kUUUUyuk', 'kUUUUUuk', 'kBBByBBk', 'kbbbybbk'],
};
/** Rückengepäck, hinter dem Rumpf: Brennstofftanks, Bodenplatte, Ersatzrakete */
const PACK: Partial<Record<Soldier, Art>> = {
  flamer: ['.kk.kk.', 'kMMkMMk', 'krrkrrk', 'kWrkWrk', 'krrkrrk', 'krrkrrk', 'kddkddk', '.kk.kk.'],
  mortar: ['..kk...', '.kggk..', 'kmkggk.', 'kmmkggk', 'kmmkkk.', 'kmmk...', '.kk....'],
  para: ['.kk....', 'kaak...', 'kaAak..', 'kaAak..', 'kaAak..', 'kkkk...'],
  aa: ['.kk....', 'krrk...', 'kGGk...', 'kGgk...', 'kGgk...', 'kGGk...', 'kggk...', '.kk....'],
};
/** Beine: stehen, vier Schritte, knien */
const STAND: Art = ['..kUUUUUk..', '..kUUkuuk..', '..kUUkuuk..', '..kUk.kuk..', '..kUk.kuk..', '..kbk.kbk..', '..kbbkkbbk.', '..kkkk.kkk.'];
const WALK: Art[] = [
  ['...kUUUUk..', '..kuukUUk..', '..kuk.kUUk.', '.kuk...kUk.', '.kuk...kUk.', 'kbk.....kbk', 'kbbk....kbbk', 'kkk......kkk'],
  ['...kUUUk...', '...kUUuk...', '...kUuuk...', '...kUkuk...', '..kbbkUk...', '..kkk.kUk..', '......kbbk.', '......kkkk.'],
  ['...kUUUUk..', '..kUUkuuk..', '..kUk.kuuk.', '.kUk...kuk.', '.kUk...kuk.', 'kbk.....kbk', 'kbbk....kbbk', 'kkk......kkk'],
  ['...kUUUk...', '...kuUUk...', '...kuUUk...', '...kukUk...', '..kbbkuk...', '..kkk.kuk..', '......kbbk.', '......kkkk.'],
];
const KNEEL: Art = ['..kUUUUUUk..', '.kuukkUUUUk.', '.kuk..kkUUk.', 'kuuk....kUk.', 'kbuuuk..kbk.', 'kbbkkk..kbbk', 'kkk......kkk'];
/** Waffen samt Armen; [Bild, x, y-Versatz zur Schulter] */
const GUN: Record<Soldier, { art: Art; x: number; y: number; tip: [number, number] }> = {
  infantry: { x: -3, y: 1, tip: [16, 2], art: ['......kk.........', '.kkkkkgGkkkkkk...', 'kBBBkgggggGGGGkk.', 'kBBkkSSkkkSSkkk..', '.kkLUUUkkkUUk....', '....kkkk.kkk.....'] },
  sniper: { x: -3, y: 0, tip: [24, 3], art: ['.......kkkkkk...........', '.......kwGggk...........', '.kkkkkkkkgkkkkkkkkk.....', 'kBBBBkggggGGGGGGGGGGGGkk', 'kBBkkkSSkkSSkkkkkkkkkk..', '.kk.kLUUUkUUk...........', '.....kkkk.kk............'] },
  'machine-gunner': { x: -3, y: 1, tip: [19, 2], art: ['.....kkkk...........', '.kkkkGGGGkkkkkkk....', 'kBBkgggggggGkGkGkkk.', 'kBBkggggggggggggggk.', '.kkkkSSyykSSkkkkkkk.', '...kLUkyyyUUk.k..k..', '....kkkkkkkkk.......'] },
  rocketeer: { x: -6, y: -2, tip: [19, 2], art: ['....kkkkkkkkkkkkkk..', 'kkkkGGGGGGGGGGGGkrk.', 'kgggggggggggggggkrrk', 'kkkkkkkSSkkkSSkkkrk.', '.....kLUUkkkUUk.kk..', '......kkkk.kkk......'] },
  grenadier: { x: -3, y: 1, tip: [14, 1], art: ['.....kkkkkk....', '.kkkkGGGGGGkk..', 'kBBkgggggggggk.', 'kBBkkSSmmSSkkk.', '.kkLUUUmmUUk...', '....kkkkkkk....'] },
  medic: { x: -2, y: 2, tip: [9, 2], art: ['.kkkkkkk..', 'kWWWrWWWk.', 'kkSSrrSSkk', '.kWrrrrWk.', '.kkkkkkkk.'] },
  engineer: { x: -4, y: -1, tip: [14, 5], art: ['.kk..............', 'kBBkk............', '.kkBBkk..........', '...kkBBkkk.......', '.....kSSBBkkkk...', '...kLUUkkSBGGGk..', '....kkk...kGGGGk.', '...........kkkk..'] },
  flamer: { x: -3, y: 2, tip: [17, 2], art: ['...kkk..........', '..kmmkkkkkkkkkk.', 'kkmGGGGGGGGGGoyk', 'kBBkSSkkkSSkkkk.', '.kkLUUkkkUUk....', '....kkk..kk.....'] },
  mortar: { x: -2, y: -4, tip: [13, 0], art: ['..........kk..', '.........kggk.', '........kgggk.', '.......kgGgk..', '......kgGgk...', 'kBBkSSgGgk....', 'kBBkSSggkk....', '.kkkkkgk..k...', '....kkkkk..k..', '...kk.....kkk.'] },
  aa: { x: -5, y: -5, tip: [19, 1], art: ['................kk..', '.............kkkmrk.', '..........kkkGGGmk..', '.......kkkGGGkkk....', '....kkkGGGkkkw......', '..kkGGGkkSSkk.......', '.kggkkkkkSSk........', '..kk.kLUUkk.........', '......kkkk..........'] },
  para: { x: -2, y: 1, tip: [12, 2], art: ['....kk......', '.kkkgGkkkkk.', 'kkggggGGGGGk', 'kkSSkkSSkkk.', '.kLUk.gk....', '..kkk.gk....', '......kk....'] },
  shield: { x: 2, y: -4, tip: [9, 5], art: ['.kkkk....', 'kMMmmk...', 'kMwwmk...', 'kMwwmk...', 'kMmmmkkk.', 'kTTTTkgGk', 'kMmmmkSk.', 'kMmmmkk..', 'kMmmmk...', 'kMmmmk...', 'kMmmmk...', 'kkmmkk...', '.kkkk....'] },
  officer: { x: -1, y: 1, tip: [11, 1], art: ['......kkkk.', 'kk..kkgGGGk', 'kBSSSSgkkk.', '.kkLUSkk...', '...kkk.....'] },
};
/** am Boden liegende Ausrüstung, wenn sie anders aussieht als im Anschlag */
const DROPPED: Partial<Record<Soldier, Art>> = {
  shield: ['.kkkkkkkkkkkk.', 'kMMwwMMTMMMMMk', 'kmmmmmmTmmmmmk', '.kkkkkkkkkkkk.'],
};
/** Rückstrahl der Panzerfaust */
const BACKBLAST: Art[] = [['..o..', 'oyyo.', 'yWWWy', 'oyyo.', '..o..'], ['.....', '.o.o.', 'oyyyo', '.o.o.', '.....']];
const FLASH: Art[] = [['..o..', '.oy..', 'oyWyo', '.oy..', '..o..'], ['.....', 'o.y..', 'yWWyo', 'o.y..', '.....']];

const paste = (grid: string[][], art: Art, x: number, y: number) => art.forEach((row, j) => [...row].forEach((ch, i) => {
  if (ch !== '.' && grid[y + j]?.[x + i] !== undefined) grid[y + j][x + i] = ch;
}));

function compose(kind: Soldier, pose: Pose, f: number, armed = true): Art {
  const grid = Array.from({ length: H }, () => Array<string>(W).fill('.'));
  const firing = pose === 'fire', aiming = firing || pose === 'aim';
  const kneel = pose === 'crouch' || (aiming && kind !== 'infantry');
  const legs = pose === 'walk' ? WALK[f] : kneel ? KNEEL : STAND;
  const bob = pose === 'walk' ? f % 2 : pose === 'idle' ? f : 0;
  const top = H - legs.length, torsoY = top - TORSO[kind].length + 1 + bob, headY = torsoY - HEAD[kind].length + 1;
  const kick = firing && f === 0 ? -1 : 0; // Rückstoß
  paste(grid, legs, MID - 5, top);
  const pack = PACK[kind];
  if (pack) paste(grid, pack, MID - 9 + kick, torsoY - 1);
  paste(grid, TORSO[kind], MID - 4 + kick, torsoY);
  paste(grid, HEAD[kind], MID - 3 + kick + (kind === 'sniper' && aiming ? 1 : 0), headY + (kind === 'sniper' && aiming ? 1 : 0));
  const gun = GUN[kind], gx = MID + gun.x + kick, gy = torsoY + gun.y + (aiming ? 0 : 2);
  if (armed) paste(grid, gun.art, gx, gy);
  if (firing) paste(grid, FLASH[f], gx + gun.tip[0] - 1, gy + gun.tip[1] - 2);
  if (firing && (kind === 'rocketeer' || kind === 'aa')) paste(grid, BACKBLAST[f], gx - 5, gy);
  return grid.map((row) => row.join(''));
}

/** Sturz: zurückweichen, kippen, liegen (um 90° gedreht); die Waffe fällt flach daneben */
function dying(kind: Soldier, f: number): Art {
  const stand = compose(kind, 'idle', 0, f === 0);
  const grid = Array.from({ length: H }, () => Array<string>(W).fill('.'));
  if (f < 2) {
    const lean = f === 0 ? 0.18 : 0.45, drop = f === 0 ? 1 : 4;
    paste(grid, stand.map((_, j) => Array.from({ length: W }, (_, i) => stand[j - drop]?.[i + Math.round((H - j) * lean)] ?? '.').join('')), 0, 0);
  } else {
    // gegen den Uhrzeigersinn drehen: der Kopf liegt hinten
    const flat = Array.from({ length: W }, (_, j) => stand.map((row) => row[W - 1 - j]).join(''));
    const lying = flat.filter((row) => /[^.]/.test(row));
    const left = Math.min(...lying.map((row) => row.search(/[^.]/)));
    paste(grid, lying.map((row) => row.slice(left)), 0, H - lying.length);
  }
  const dropped = DROPPED[kind] ?? GUN[kind].art;
  if (f > 0) paste(grid, dropped, f === 1 ? 10 : 11, H - dropped.length);
  return grid.map((row) => row.join(''));
}

/** liegend: um 90° im Uhrzeigersinn gedreht (Kopf vorn), die Waffe im Anschlag */
function prone(kind: Soldier, f: number, firing: boolean): Art {
  const body = compose(kind, 'idle', 0, false);
  const grid = Array.from({ length: H }, () => Array<string>(W).fill('.'));
  const turned = Array.from({ length: W }, (_, j) => body.map((_, i) => body[H - 1 - i][j] ?? '.').join('')).filter((row) => /[^.]/.test(row));
  const left = Math.min(...turned.map((row) => row.search(/[^.]/)));
  paste(grid, turned.map((row) => row.slice(left)), 0, H - turned.length - (firing ? 0 : f));
  const gun = GUN[kind], gx = 13 - (firing && f === 0 ? 1 : 0), gy = H - gun.art.length;
  paste(grid, gun.art, gx, gy);
  if (firing) paste(grid, FLASH[f], gx + gun.tip[0] - 1, gy + gun.tip[1] - 2);
  return grid.map((row) => row.join(''));
}

/** schwer verwundet: liegt auf dem Rücken, Blutfleck, hebt ab und zu den Arm */
function wounded(kind: Soldier, f: number): Art {
  const grid = dying(kind, 2).map((row) => [...row]);
  const y = grid.findIndex((row) => row.some((c) => c !== '.'));
  const x = grid[Math.min(H - 1, y + 2)].findIndex((c) => c !== '.') + 6;
  for (const [dx, dy] of [[0, 2], [1, 2], [1, 1], [2, H - 1 - y], [3, H - 1 - y], [4, H - 1 - y]]) if (grid[y + dy]?.[x + dx] !== undefined) grid[y + dy][x + dx] = 'r';
  if (f) for (let dy = 1; dy <= 3; dy++) if (grid[y - dy]?.[x + 2] !== undefined) grid[y - dy][x + 2] = dy === 3 ? 'S' : 'k';
  return grid.map((row) => row.join(''));
}

const cache = new Map<string, Art>();
export function soldierFrame(kind: Soldier, pose: Pose, frame: number): Art {
  const f = ((frame % FRAMES[pose]) + FRAMES[pose]) % FRAMES[pose], key = `${kind}:${pose}:${f}`;
  let art = cache.get(key);
  if (!art) cache.set(key, (art = pose === 'die' ? dying(kind, f) : pose === 'prone' || pose === 'pronefire' ? prone(kind, f, pose === 'pronefire')
    : pose === 'down' ? wounded(kind, f) : pose === 'hurt' ? dying(kind, 0) : compose(kind, pose, f)));
  return art;
}

/** Soldat mit den Füßen bei (x, y) in Weltpixeln zeichnen */
export function drawSoldier(ctx: CanvasRenderingContext2D, kind: Soldier, team: 1 | 2, pose: Pose, frame: number, x: number, y: number, dir: 1 | -1) {
  const art = soldierFrame(kind, pose, frame), pal: Record<string, string> = { ...BASE, ...TEAM[team] };
  const left = Math.round((x - (dir > 0 ? MID : W - MID) / 2) * 2) / 2, top = Math.round((y - H / 2) * 2) / 2;
  blit(ctx, art, pal, left, top, dir < 0);
}
