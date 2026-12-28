import { ID } from './elements';
import type { Sim } from './engine';

function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(x: number, seed: number) {
  let n = Math.imul(x ^ seed, 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
/** weiches Rauschen (-0.5 … 0.5) */
function noise(x: number, size: number, seed: number) {
  const i = Math.floor(x / size), f = x / size - i, s = f * f * (3 - 2 * f);
  return hash(i, seed) * (1 - s) + hash(i + 1, seed) * s - 0.5;
}

/** Seeded: Dünen und darin ein zerfallenes Lehmdorf mit Ruinen, Schutt, Turm, Brunnen, Mauerresten und Palmen. Alles begehbar. */
export function generateDesertWorld(sim: Sim, seed = Math.floor(Math.random() * 999999) + 1): number {
  const { w, h } = sim, random = mulberry32(seed >>> 0), surface = new Int16Array(w);
  const int = (a: number, b: number) => a + Math.floor(random() * (b - a + 1));
  sim.clearAll();
  sim.pal = null; sim.interior = null; sim.city = false;

  const base = h - Math.max(30, Math.round(h * 0.2));
  for (let x = 0; x < w; x++) {
    const y = base + noise(x, 120, seed) * 18 + noise(x, 41, seed + 17) * 7 + noise(x, 11, seed + 39) * 2;
    surface[x] = Math.max(Math.round(h * 0.68), Math.min(h - 18, Math.round(y)));
  }
  const inside = (x: number, y: number) => x >= 1 && x < w - 1 && y >= 1 && y < h - 1;
  const put = (x: number, y: number, type: number) => { if (inside(x, y)) sim.place(y * w + x, type); };
  /** nur in die Luft setzen */
  const add = (x: number, y: number, type: number) => { if (inside(x, y) && !sim.type[y * w + x]) sim.place(y * w + x, type); };

  const rgb = (r: number, g: number, b: number) => (0xff000000 | (Math.round(b) << 16) | (Math.round(g) << 8) | Math.round(r)) >>> 0;
  // Kulisse (nicht begehbar, nicht fest): Rückwände, Türpfosten, untere Stämme
  const scenery = new Map<number, number>();
  const paint = (x: number, y: number, color: number) => { if (inside(x, y)) scenery.set(y * w + x, color); };
  const plaster = (x: number, y: number, shade: number) => {
    const n = noise(x + y * 5, 9, seed + 201) * 16 + (hash(x * 31 + y, seed) - 0.5) * 10 - (y % 4 === 0 ? 8 : 0);
    return rgb(shade + 34 + n, shade + n, shade - 14 + n);
  };
  /** Rückwand mit ausgefranster Krone und Fensterlöchern */
  const backWall = (left: number, right: number, ground: number, height: number) => {
    for (let x = left; x <= right; x++) {
      const top = height + Math.round(noise(x, 6, seed + 211) * 14 + noise(x, 2, seed + 212) * 4);
      for (let n = 0; n < top; n++) {
        const hole = (x - left) % 14 >= 6 && (x - left) % 14 <= 10 && n % 20 >= 9 && n % 20 <= 15;
        if (!hole) paint(x, ground - 1 - n, plaster(x, ground - n, 104));
      }
    }
  };

  for (let x = 0; x < w; x++) {
    for (let y = surface[x]; y < h; y++) put(x, y, y < surface[x] + 10 ? ID.SAND : y < surface[x] + 15 ? ID.CLAY : ID.STNE);
  }

  /** Mauerstoff: Lehmziegel mit Putzresten und Steinsockel */
  const wall = (x: number, y: number, ground: number) =>
    y >= ground - 2 ? ID.STNE : noise(x * 3 + y * 7, 13, seed + 5) > 0.12 ? ID.CNCR : ID.BRCK;

  /** ebener Bauplatz (leicht in die Düne eingegraben bzw. aufgeschüttet) */
  const level = (left: number, right: number) => {
    const ground = surface[Math.max(0, Math.min(w - 1, (left + right) >> 1))];
    for (let x = left - 14; x <= right + 14; x++) {
      if (x < 1 || x >= w - 1) continue;
      const edge = Math.max(0, left - x, x - right); // weich auslaufen
      const target = Math.round(ground + (surface[x] - ground) * edge / 15);
      for (let y = Math.min(target, surface[x]); y < Math.max(target, surface[x]); y++) put(x, y, target < surface[x] ? ID.SAND : 0);
      surface[x] = target;
    }
    return ground;
  };

  /** Schutthaufen: flach genug, dass man darüberlaufen kann */
  const rubble = (cx: number, height: number) => {
    for (let dx = -height * 2; dx <= height * 2; dx++) {
      const x = cx + dx;
      if (x < 1 || x >= w - 1) continue;
      const top = Math.round(height - Math.abs(dx) / 2 + noise(x, 3, seed + 71) * 2);
      for (let y = surface[x] - 1, n = 0; n < top; y--, n++) add(x, y, random() < 0.6 ? ID.CLAY : random() < 0.5 ? ID.GRVL : ID.SAND);
    }
  };

  const ruin = (left: number) => {
    const width = int(26, 44), right = left + width, storeys = random() < 0.4 ? 2 : 1, storey = int(24, 27);
    if (right >= w - 4) return;
    const ground = level(left, right), full = storey * storeys;
    backWall(left + 1, right - 1, ground, full - 3);
    // zwei Außenmauern mit Türöffnung, oben ausgefranst; eine oft stärker eingestürzt
    const fallen = random() < 0.5 ? left : right - 2;
    for (const wx of [left, right - 2]) {
      const height = wx === fallen ? int(21, Math.max(22, full - 4)) : full + int(-2, 4);
      for (let c = 0; c < 3; c++) {
        const jag = height + Math.round(noise(wx + c, 2, seed + wx) * 6);
        for (let y = ground - 1; y >= ground - jag; y--) if (y < ground - 19) put(wx + c, y, wall(wx + c, y, ground)); else paint(wx + c, y, plaster(wx + c, y, c === 1 ? 118 : 132));
      }
    }
    for (let x = left; x <= right; x++) put(x, ground, ID.STNE); // Boden
    // Decken: eingebrochen, mit Loch; Balkenreste hängen herab
    for (let s = 1; s <= storeys; s++) {
      const y = ground - storey * s, hole = int(left + 5, right - 14), holeWidth = int(8, 15);
      for (let x = left + 3; x < right - 2; x++) {
        if (x >= hole && x < hole + holeWidth) continue;
        if (s === storeys && x > hole + holeWidth && random() < 0.08) continue;
        put(x, y, ID.WOOD); if ((x - left) % 3) put(x, y - 1, wall(x, y - 1, ground));
      }
      for (let i = 0; i < int(5, 9); i++) paint(hole + i, y + Math.round(i * 0.8), rgb(120, 78, 42)); // gebrochener Balken
    }
    // Fenster
    for (let s = 1; s < storeys; s++) for (const wx of [left, right - 2]) for (let y = 0; y < 7; y++) for (let c = 0; c < 3; c++) put(wx + c, ground - storey * s - 5 - y, 0);
    rubble(fallen === left ? left - int(3, 7) : right + int(3, 7), int(3, 6));
    if (random() < 0.7) rubble(int(left + 8, right - 8), int(2, 4));
    if (random() < 0.5) for (let i = 0; i < 3; i++) { const jx = int(left + 6, right - 7); put(jx, ground - 1, ID.CLAY); put(jx, ground - 2, ID.CLAY); put(jx + 1, ground - 1, ID.CLAY); } // Krüge
  };

  /** alter Turm, Spitze weggebrochen */
  const tower = (left: number) => {
    if (left + 24 >= w - 4) return;
    const ground = level(left, left + 20), height = Math.min(int(60, 82), ground - 14);
    backWall(left + 3, left + 17, ground, height - 8);
    for (const [wx, extra] of [[left, int(-14, 0)], [left + 17, int(0, 8)]]) for (let c = 0; c < 4; c++) {
      const top = height + extra + Math.round(noise(wx + c, 2, seed + 91) * 9);
      for (let y = ground - 1; y >= ground - top; y--) if (y < ground - 19) put(wx + c, y, wall(wx + c, y, ground)); else paint(wx + c, y, plaster(wx + c, y, 126));
    }
    for (const at of [22, 42]) for (let x = left + 4; x < left + 17; x++) if (at < height - 10 && (x < left + 9 || x > left + 13)) put(x, ground - at, ID.WOOD);
    for (let y = 0; y < 6; y++) for (let c = 0; c < 4; c++) put(left + 17 + c, ground - 30 - y, 0);
    rubble(left - 6, 6); rubble(left + 27, 4);
  };

  const well = (left: number) => {
    if (left + 18 >= w - 4) return;
    const ground = level(left, left + 14);
    for (let x = 2; x <= 12; x++) for (let y = 0; y < 7; y++) put(left + x, ground + y, x === 2 || x === 12 || y === 6 ? ID.STNE : ID.WATR);
    for (const x of [2, 12]) { put(left + x, ground - 1, ID.STNE); put(left + x, ground - 2, ID.STNE); }
    if (random() < 0.6) for (let y = 3; y <= 17; y++) paint(left + 2, ground - y, rgb(130, 85, 45));
  };

  /** Rest der Dorfmauer mit Lücken */
  const boundary = (left: number) => {
    const length = int(14, 30);
    for (let x = left; x < left + length && x < w - 2; x++) {
      const top = Math.round(7 + noise(x, 5, seed + 23) * 7);
      for (let n = 0; n < top; n++) add(x, surface[x] - 1 - n, n < 2 ? ID.STNE : ID.BRCK);
    }
    rubble(left + length + 6, 3);
  };

  const palm = (x: number, dead: boolean) => {
    const ground = surface[x];
    const height = int(16, 24), lean = int(-3, 3);
    let tx = x;
    for (let y = 1; y <= height; y++) {
      tx = x + Math.round((y / height) ** 2 * lean * 1.6);
      paint(tx, ground - y, rgb(130, 85 + (y % 3) * 6, 45)); // Stamm ist Kulisse, man geht davor vorbei
    }
    const crown = ground - height;
    for (const side of [-1, 1]) for (let i = 1; i <= (dead ? 3 : 8); i++) {
      const fy = crown + Math.round(-i * 0.45 + i * i * 0.07);
      if (dead) paint(tx + side * i, fy, rgb(120, 88, 56)); else add(tx + side * i, fy, ID.PLNT);
      if (!dead) add(tx + side * i, crown - 2 + Math.round(-i * 0.3 + i * i * 0.1), ID.PLNT);
    }
  };

  // Dorf: in Abschnitten, mit freien Dünen an den Rändern zum Aufmarschieren
  const start = Math.round(w * 0.12), end = Math.round(w * 0.88);
  const towerAt = int(Math.round(w * 0.3), Math.round(w * 0.6)), wellAt = int(Math.round(w * 0.55), Math.round(w * 0.75));
  let towerDone = false, wellDone = false;
  for (let x = start; x < end;) {
    if (!towerDone && x >= towerAt) { tower(x + 6); towerDone = true; x += 42; }
    else if (!wellDone && x >= wellAt) { well(x + 4); wellDone = true; x += 30; }
    else if (random() < 0.3) { boundary(x + 4); x += int(130, 180); }
    else { ruin(x + int(4, 10)); x += int(210, 280); } // nur vereinzelte Ruinen, viel freier Sand
  }
  // verwehter Sand, Trümmer, Sträucher und Palmen dazwischen
  for (let x = 10; x < w - 10; x += int(30, 60)) if (random() < 0.2) rubble(x, int(1, 3));
  for (let x = 16; x < w - 16; x += int(46, 90)) palm(x, x > start && x < end && random() < 0.65);
  for (let x = 4; x < w - 4; x += int(9, 26)) if (random() < 0.4) for (const [dx, dy] of [[0, 1], [-1, 2], [1, 3], [-2, 3], [0, 2]]) paint(x + dx, surface[x] - dy, rgb(128, 96, 60));

  // Himmel mit fernen Dünen und Ruinen als Kulisse
  const bg = new Uint32Array(w * h);
  for (let y = 0; y < h; y++) {
    const t = Math.min(1, y / base);
    bg.fill(rgb(34 + 126 * t, 48 + 116 * t, 77 + 104 * t), y * w, (y + 1) * w);
  }
  for (let x = 0; x < w; x++) {
    const far = Math.round(base - 14 + noise(x, 70, seed + 101) * 22);
    const block = Math.floor(x / 23), tall = hash(block, seed + 103) < 0.35 && x % 23 > 4 ? Math.round(8 + hash(block, seed + 104) * 26 + noise(x, 3, seed + 105) * 7) : 0;
    for (let y = Math.max(0, far - tall); y < h; y++) bg[y * w + x] = y < far ? rgb(128, 120, 132) : rgb(150, 126, 118);
  }
  for (const [i, color] of scenery) bg[i] = color;
  sim.backdrop = bg;
  for (let y = 0; y < h; y++) { sim.place(y * w, ID.STNE); sim.place(y * w + w - 1, ID.STNE); }
  sim.wakeAll();
  return seed;
}
