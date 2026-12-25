import { ID } from './elements';
import type { Sim } from './engine';

/**
 * Weltgenerator mit Seed: gleicher Seed → gleiche Welt.
 * Aufbau (von oben nach unten): Himmel · Oberfläche mit Biomen (Wüste mit Sand, Wiese mit Ton und Gras, Fels mit Geröll) ·
 * Erdschichten (Ton → Sand/Kies → Gestein mit Granit- und Marmoradern → Basalt in der Tiefe) · Erze (Kohle, Eisen, Gold) ·
 * Höhlen (Kavernen + Tunnelnetz) mit Grundwasser und Lava tief unten · Meere/Seen in den Senken der Oberfläche.
 * Boden und Seitenränder sind aus Stein, damit nichts hinausrutscht.
 */

function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Gitter-Hash → 0..1 */
function hash2(x: number, y: number, s: number) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Glattes Wertrauschen 0..1 */
function vnoise(x: number, y: number, s: number) {
  const ix = Math.floor(x), iy = Math.floor(y);
  let tx = x - ix, ty = y - iy;
  tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
  const a = hash2(ix, iy, s), b = hash2(ix + 1, iy, s), c = hash2(ix, iy + 1, s), d = hash2(ix + 1, iy + 1, s);
  return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
}

/** Fraktales Rauschen 0..1 */
function fbm(x: number, y: number, s: number, oct = 4) {
  let sum = 0, amp = 0.5, f = 1, norm = 0;
  for (let o = 0; o < oct; o++) { sum += amp * vnoise(x * f, y * f, s + o * 101); norm += amp; amp *= 0.5; f *= 2; }
  return sum / norm;
}

export interface WorldOptions { caves?: boolean; water?: boolean }

/** Erzeugt eine Welt in `sim` (der bisherige Inhalt wird gelöscht) und liefert den verwendeten Seed. */
export function generateWorld(sim: Sim, seed: number = Math.floor(Math.random() * 999999) + 1, opts: WorldOptions = {}): number {
  const { w: W, h: H } = sim;
  const rnd = mulberry32(seed);
  const S = (seed % 100000) + 17;
  sim.clearAll();
  sim.backdrop = null; sim.interior = null; sim.pal = null; sim.city = false;

  const edge = Math.max(3, Math.round(W / 120)), floor = Math.max(5, Math.round(H * 0.035));
  const base = H * 0.38, amp = H * 0.11;
  const rx = rnd() * 1000; // Verschiebung → andere Ausschnitte desselben Rauschens

  // Oberfläche und Biom je Spalte
  const surf = new Float32Array(W), biome = new Float32Array(W), soil = new Float32Array(W);
  for (let x = 0; x < W; x++) {
    const bi = fbm((x + rx) / (W * 0.30), 3.3, S + 1, 2);
    biome[x] = bi;
    let h = base + (fbm((x + rx) / (W * 0.22), 0.5, S, 4) - 0.5) * 2 * amp;
    if (bi > 0.62) h -= (bi - 0.62) * amp * 5; // Felsbiom: Gebirge
    h += (vnoise((x + rx) / 5, 9.1, S + 3) - 0.5) * 1.6; // feine Unebenheit
    surf[x] = Math.max(H * 0.18, Math.min(H * 0.62, h));
    soil[x] = bi < 0.38 ? 9 + vnoise(x / 9, 2.2, S + 4) * 8 : bi > 0.62 ? 0.5 : 3 + vnoise(x / 8, 7.7, S + 5) * 4;
  }
  // Oberfläche leicht glätten (keine Nadeln)
  { const t = Float32Array.from(surf); for (let x = 1; x < W - 1; x++) surf[x] = (t[x - 1] + 2 * t[x] + t[x + 1]) / 4; }

  // Meeresspiegel: so, dass etwa ein Viertel bis ein Drittel der Spalten unter Wasser liegt (Seen/Meer in den Senken)
  const sorted = Float32Array.from(surf).sort();
  const seaY = sorted[Math.floor(W * (0.66 + rnd() * 0.1))];
  const place = (x: number, y: number, t: number) => sim.place(y * W + x, t);
  const air = new Uint8Array(W * H); // 1 = Höhlenluft
  const deepStart = H * 0.80;

  for (let x = 0; x < W; x++) {
    const sy = Math.floor(surf[x]);
    for (let y = sy; y < H; y++) {
      const d = y - surf[x];
      const bi = biome[x];
      // Höhlen nur unterhalb der lockeren Deckschicht (sonst rutscht der Sand nach)
      const capDepth = soil[x] + 6;
      if (opts.caves !== false && d > capDepth && y < H - floor - 3) {
        const blob = fbm(x / (W * 0.24), y / (H * 0.30), S + 20, 3);
        const ridge = Math.abs(fbm(x / (W * 0.10), y / (H * 0.13), S + 30, 3) - 0.5);
        const ridge2 = Math.abs(fbm(x / (W * 0.06) + 40, y / (H * 0.07), S + 40, 3) - 0.5);
        const depthK = Math.min(1, (d - capDepth) / 14); // oben dünnere Höhlen
        if ((blob > 0.73 - 0.03 * (1 - depthK) && depthK > 0.2) || ridge < 0.008 * depthK + 0.002 || ridge2 < 0.005 * depthK) { air[y * W + x] = 1; continue; }
      }
      // Schichten
      let t: number;
      if (bi < 0.38) { // Wüste: dicke Sandschicht, darunter Ton und Kies
        t = d < soil[x] ? ID.SAND : d < soil[x] + 4 ? (vnoise(x / 4, y / 4, S + 6) > 0.5 ? ID.CLAY : ID.GRVL) : ID.STNE;
      } else if (bi > 0.62) { // Fels: Geröll an der Oberfläche
        t = d < 2 && vnoise(x / 3, y / 3, S + 7) > 0.45 ? ID.GRVL : ID.STNE;
      } else { // Wiese: Ton als Oberboden, Kiesübergang
        t = d < soil[x] ? ID.CLAY : d < soil[x] + 2 + vnoise(x / 6, y / 6, S + 8) * 4 ? (vnoise(x / 5, y / 5, S + 9) > 0.55 ? ID.GRVL : ID.SAND) : ID.STNE;
      }
      if (t === ID.STNE) {
        const g = fbm(x / (W * 0.05), y / (H * 0.07), S + 50, 3);
        const m = fbm(x / (W * 0.04) + 70, y / (H * 0.06), S + 60, 3);
        if (y > deepStart + (vnoise(x / 8, 3.3, S + 61) - 0.5) * H * 0.06 || fbm(x / 20, y / 20, S + 62, 2) > 0.7 && y > H * 0.6) t = ID.BASL;
        else if (g > 0.64) t = ID.GRNT;
        else if (m > 0.68) t = ID.MARB;
        // Erze
        const deepK = (y - surf[x]) / (H - surf[x]);
        if (deepK > 0.12 && deepK < 0.75 && vnoise(x / 5, y / 5, S + 70) > 0.80) t = ID.COAL;
        else if (deepK > 0.35 && vnoise(x / 4, y / 4, S + 71) > 0.855) t = ID.METL;
        else if (deepK > 0.55 && vnoise(x / 3.5, y / 3.5, S + 72) > 0.905) t = ID.GOLD;
      }
      place(x, y, t);
    }
  }

  // Wasser: Meer/See in den Senken der Oberfläche
  if (opts.water !== false) {
    for (let x = 0; x < W; x++) for (let y = Math.ceil(seaY); y < surf[x]; y++) place(x, y, ID.WATR);
  }

  // Höhlen: Grundwasser und Lava (je zusammenhängender Höhle)
  const seen = new Uint8Array(W * H), stack: number[] = [];
  for (let i0 = 0; i0 < W * H; i0++) {
    if (!air[i0] || seen[i0]) continue;
    const cells: number[] = [];
    seen[i0] = 1; stack.push(i0);
    while (stack.length) {
      const i = stack.pop()!; cells.push(i);
      const x = i % W, y = (i / W) | 0;
      if (x > 0 && air[i - 1] && !seen[i - 1]) { seen[i - 1] = 1; stack.push(i - 1); }
      if (x < W - 1 && air[i + 1] && !seen[i + 1]) { seen[i + 1] = 1; stack.push(i + 1); }
      if (y > 0 && air[i - W] && !seen[i - W]) { seen[i - W] = 1; stack.push(i - W); }
      if (y < H - 1 && air[i + W] && !seen[i + W]) { seen[i + W] = 1; stack.push(i + W); }
    }
    if (cells.length < 50) continue;
    let ymin = H, ymax = 0;
    for (const i of cells) { const y = (i / W) | 0; if (y < ymin) ymin = y; if (y > ymax) ymax = y; }
    const r = rnd();
    if (ymax > H * 0.84 && r < 0.5) { // tiefe Höhle: Lavasee
      const lv = ymax - (ymax - ymin) * (0.25 + rnd() * 0.3);
      for (const i of cells) if (((i / W) | 0) >= lv) place(i % W, (i / W) | 0, ID.LAVA);
    } else if (opts.water !== false && r < 0.62 && ymax - ymin > 3) { // Grundwasser
      const lv = ymin + (ymax - ymin) * (0.3 + rnd() * 0.55);
      for (const i of cells) if (((i / W) | 0) >= lv) place(i % W, (i / W) | 0, ID.WATR);
    }
  }

  // Gras auf der Wiese (nicht direkt am Ufer; ohne Grundwasser in Wurzeltiefe verdorrt es mit der Zeit)
  for (let x = edge + 3; x < W - edge - 3; x++) {
    if (biome[x] < 0.38 || biome[x] > 0.62) continue;
    let dry = true;
    for (let k = -3; k <= 3; k++) if (surf[x + k] >= seaY - 2) dry = false;
    if (!dry || rnd() > 0.55) continue;
    const y = Math.floor(surf[x]) - 1;
    if (y > 0 && !sim.type[y * W + x]) { place(x, y, ID.PLNT); if (rnd() < 0.3 && y > 1 && !sim.type[(y - 1) * W + x]) place(x, y - 1, ID.PLNT); }
  }

  // Baumsamen auf der Wiese: keimen beim Start und wachsen zu Bäumen (etwa alle 28–50 Pixel)
  for (let x = edge + 8; x < W - edge - 8; x += 28 + ((rnd() * 22) | 0)) {
    if (biome[x] < 0.38 || biome[x] > 0.62) continue;
    let dry = true;
    for (let k = -4; k <= 4; k++) if (surf[x + k] >= seaY - 2) dry = false;
    const y = Math.floor(surf[x]) - 1;
    if (dry && y > 8 && !sim.type[y * W + x]) place(x, y, ID.TREE);
  }

  // Fester Rahmen aus Stein: Seitenränder (voller Höhe) und Boden
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (x < edge || x >= W - edge || y >= H - floor) place(x, y, ID.STNE);

  sim.wakeAll();
  return seed;
}
