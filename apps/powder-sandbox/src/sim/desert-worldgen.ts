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

/** Seeded, gently hilly desert at the lower edge of the world, with traversable ruins and palms. */
export function generateDesertWorld(sim: Sim, seed = Math.floor(Math.random() * 999999) + 1): number {
  const { w, h } = sim, random = mulberry32(seed >>> 0), surface = new Int16Array(w);
  sim.clearAll();
  sim.pal = null; sim.interior = null; sim.city = false;

  const base = h - Math.max(26, Math.round(h * 0.17));
  for (let x = 0; x < w; x++) {
    const broad = (hash(Math.floor(x / 95), seed) - 0.5) * 8;
    const mid = (hash(Math.floor(x / 31), seed + 17) - 0.5) * 4;
    const fine = (hash(x, seed + 39) - 0.5) * 1.5;
    surface[x] = Math.max(Math.round(h * 0.68), Math.min(h - 18, Math.round(base + broad + mid + fine)));
  }
  const put = (x: number, y: number, type: number) => {
    if (x >= 1 && x < w - 1 && y >= 1 && y < h - 1) sim.place(y * w + x, type);
  };

  for (let x = 0; x < w; x++) {
    const ground = surface[x];
    for (let y = ground; y < h; y++) put(x, y, y < ground + 9 ? ID.SAND : y < ground + 13 ? ID.CLAY : ID.STNE);
    put(x, ground - 1, ID.SAND);
  }

  const house = (start: number, width: number, height: number) => {
    const ground = surface[Math.min(w - 1, start + (width >> 1))];
    const left = start, right = Math.min(w - 2, start + width - 1), top = ground - height;
    if (left < 2 || right >= w - 2 || top < 8) return;
    for (let x = left; x <= right; x++) {
      put(x, top, ID.STNE);
      if (x % 3 !== 1) put(x, top + 1, ID.CLAY);
      put(x, ground - 1, ID.STNE);
    }
    for (let y = top + 1; y < ground - 1; y++) {
      if (y > top + 1) put(left, y, ID.STNE);
      if (y > top + 1) put(right, y, ID.STNE);
      if ((y + left) % 5 === 0) put(left + 1, y, ID.CLAY);
      if ((y + right) % 4 === 0) put(right - 1, y, ID.CLAY);
    }
    const doorX = left + 2 + Math.floor(random() * Math.max(1, width - 4));
    for (let y = ground - 13; y < ground; y++) {
      sim.place(y * w + left, 0);
      sim.place(y * w + right, 0);
      sim.place(y * w + doorX, 0);
    }
    put(left + 1, top + 2, ID.STNE); put(right - 1, top + 2, ID.STNE);
    for (let x = left + 3; x < right - 2; x += 3) if (random() < 0.55) put(x, top + 2, ID.CLAY);
  };

  const houseStep = Math.max(90, Math.floor(w / 7));
  for (let x = Math.max(8, Math.floor(w * 0.07)); x < w - 24; x += houseStep) {
    const offset = Math.floor(random() * 22) - 11;
    const width = 9 + Math.floor(random() * 5);
    house(x + offset, width, 15 + Math.floor(random() * 5));
  }

  const palm = (x: number) => {
    const ground = surface[x];
    const height = 13 + Math.floor(random() * 6), lean = Math.floor(random() * 5) - 2;
    for (let y = 1; y <= height; y++) {
      const sway = Math.round((y / height) * lean + Math.sin(y * 0.4 + x) * 0.5);
      put(x + sway, ground - y, ID.WOOD);
      if (y % 4 === 0) put(x + sway - 1, ground - y, ID.WOOD);
    }
    const crownX = x + lean, crownY = ground - height;
    for (const side of [-1, 1]) {
      for (let i = 1; i <= 7; i++) {
        const dx = side * i, dy = Math.round(-i * 0.42 + i * i * 0.035);
        put(crownX + dx, crownY + dy, ID.LEAF);
        if (i > 3 && i % 2 === 0) put(crownX + dx, crownY + dy + 1, ID.LEAF);
      }
    }
    put(crownX, crownY - 1, ID.LEAF);
  };
  for (let x = 20; x < w - 20; x += Math.max(48, Math.floor(w / 11))) {
    if (random() < 0.82) palm(Math.max(5, Math.min(w - 6, x + Math.floor(random() * 23) - 11)));
  }

  for (let x = 0; x < w; x++) {
    if (random() < 0.035) {
      const g = surface[x];
      put(x, g - 1, ID.WOOD);
      put(x - 1, g - 2, ID.LEAF); put(x + 1, g - 2, ID.LEAF);
    }
  }
  const bg = new Uint32Array(w * h);
  for (let y = 0; y < h; y++) {
    const t = Math.min(1, y / base), r = 34 + 126 * t, g = 48 + 116 * t, b = 77 + 104 * t;
    const color = (0xff000000 | (Math.round(b) << 16) | (Math.round(g) << 8) | Math.round(r)) >>> 0;
    bg.fill(color, y * w, (y + 1) * w);
  }
  sim.backdrop = bg;
  for (let y = 0; y < h; y++) { sim.place(y * w, ID.STNE); sim.place(y * w + w - 1, ID.STNE); }
  sim.wakeAll();
  return seed;
}
