/** Gepixelte Soldaten (ein Bildpunkt = halber Weltpixel), aus Kopf, Rumpf, Beinen und Waffe zusammengesetzt. Blickrichtung rechts. */
export type Soldier = 'infantry' | 'sniper' | 'machine-gunner';
export type Pose = 'idle' | 'walk' | 'aim' | 'fire' | 'die';
type Art = string[];

export const FRAMES: Record<Pose, number> = { idle: 2, walk: 4, aim: 1, fire: 2, die: 4 };
/** Größe eines Bildes und Lage der Körpermitte; die Füße stehen auf der unteren Kante */
export const W = 34, H = 28, MID = 11;

const BASE: Record<string, string> = { k: '#11130f', S: '#e0a878', s: '#b07c52', g: '#2b2f36', G: '#767f8c', w: '#a6e4ff', b: '#2a211a', B: '#7a5230', y: '#ffd54a', o: '#ff8c1a', W: '#ffffff' };
const TEAM = {
  1: { U: '#5f7a4a', u: '#3f5434', L: '#86a266', T: '#53cfff' },
  2: { U: '#a98a55', u: '#7a6239', L: '#cdb079', T: '#ff914f' },
} as const;

const HEAD: Record<Soldier, Art> = {
  infantry: ['..kkkk..', '.kLLUUk.', 'kLUUUUuk', 'kTTTTTTk', 'kkkSSkSk', '.kSSSSk.', '..kssk..'],
  sniper: ['...kkk...', '..kLUUk..', '.kTTTTTk.', 'kuUUUUUuk', '.kSSkSk..', '.kuUUuk..', '..kkkk...'],
  'machine-gunner': ['..kkkkk..', '.kLLUUUk.', 'kLUUUUUuk', 'kTTTTTTTk', 'kuGwwGwwk', '.kSSSSsk.', '..kkkkk..'],
};
const TORSO: Record<Soldier, Art> = {
  infantry: ['.kkkkkk.', 'kLUUUUuk', 'kTTUBUuk', 'kLUUBUuk', 'kUBBUBBk', 'kUBBUBBk', 'kbbbybbk'],
  sniper: ['.kkkkkk.', 'kLuUULuk', 'kTTUuUuk', 'kuLUUuLk', 'kLUuLUuk', 'kUuULuUk', 'kbbbybbk'],
  'machine-gunner': ['.kkkkkkk.', 'kLUUUUyuk', 'kTTUUyUuk', 'kLUUyUUuk', 'kUUyUBBuk', 'kUyUUBBuk', 'kbbbbybbk'],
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
};
const FLASH: Art[] = [['..o..', '.oy..', 'oyWyo', '.oy..', '..o..'], ['.....', 'o.y..', 'yWWyo', 'o.y..', '.....']];

const paste = (grid: string[][], art: Art, x: number, y: number) => art.forEach((row, j) => [...row].forEach((ch, i) => {
  if (ch !== '.' && grid[y + j]?.[x + i] !== undefined) grid[y + j][x + i] = ch;
}));

function compose(kind: Soldier, pose: Pose, f: number, armed = true): Art {
  const grid = Array.from({ length: H }, () => Array<string>(W).fill('.'));
  const firing = pose === 'fire', aiming = firing || pose === 'aim';
  const kneel = aiming && kind !== 'infantry';
  const legs = pose === 'walk' ? WALK[f] : kneel ? KNEEL : STAND;
  const bob = pose === 'walk' ? f % 2 : pose === 'idle' ? f : 0;
  const top = H - legs.length, torsoY = top - TORSO[kind].length + 1 + bob, headY = torsoY - HEAD[kind].length + 1;
  const kick = firing && f === 0 ? -1 : 0; // Rückstoß
  paste(grid, legs, MID - 5, top);
  paste(grid, TORSO[kind], MID - 4 + kick, torsoY);
  paste(grid, HEAD[kind], MID - 3 + kick + (kind === 'sniper' && aiming ? 1 : 0), headY + (kind === 'sniper' && aiming ? 1 : 0));
  const gun = GUN[kind], gx = MID + gun.x + kick, gy = torsoY + gun.y + (aiming ? 0 : 2);
  if (armed) paste(grid, gun.art, gx, gy);
  if (firing) paste(grid, FLASH[f], gx + gun.tip[0] - 1, gy + gun.tip[1] - 2);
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
  if (f > 0) paste(grid, GUN[kind].art, f === 1 ? 10 : 11, H - GUN[kind].art.length);
  return grid.map((row) => row.join(''));
}

const cache = new Map<string, Art>();
export function soldierFrame(kind: Soldier, pose: Pose, frame: number): Art {
  const f = ((frame % FRAMES[pose]) + FRAMES[pose]) % FRAMES[pose], key = `${kind}:${pose}:${f}`;
  let art = cache.get(key);
  if (!art) cache.set(key, (art = pose === 'die' ? dying(kind, f) : compose(kind, pose, f)));
  return art;
}

/** Soldat mit den Füßen bei (x, y) in Weltpixeln zeichnen */
export function drawSoldier(ctx: CanvasRenderingContext2D, kind: Soldier, team: 1 | 2, pose: Pose, frame: number, x: number, y: number, dir: 1 | -1) {
  const art = soldierFrame(kind, pose, frame), pal: Record<string, string> = { ...BASE, ...TEAM[team] };
  const left = Math.round((x - (dir > 0 ? MID : W - MID) / 2) * 2) / 2, top = Math.round((y - H / 2) * 2) / 2;
  art.forEach((row, j) => {
    for (let i = 0; i < W;) {
      const ch = row[i]; let n = 1; while (row[i + n] === ch) n++;
      if (ch !== '.') { ctx.fillStyle = pal[ch]; ctx.fillRect(left + (dir > 0 ? i : W - i - n) / 2, top + j / 2, n / 2, 0.5); }
      i += n;
    }
  });
}
