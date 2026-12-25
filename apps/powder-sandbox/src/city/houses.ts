/** City Destroy – kleine Häuser (Einfamilien- und Reihenhäuser): Ziegel- oder Putzwände, Fenster mit Rahmen, Satteldach mit Schornstein, eingerichtete Räume. */
import { Part, ROOMS } from './parts';

export function house(R: () => number): Part {
  const rooms = ROOMS.filter((r) => r.w >= 6 && r.w <= 14 && r.h === 4 && r.use !== 'store');
  const floors = 1 + (R() < 0.6 ? 1 : 0), inner = 13, w = inner + 4; // je 1 px Dachüberstand und Wand
  const wall = ['B', 'B', 'y', 'T'][(R() * 4) | 0];
  const roofH = 8, H = roofH + floors * 5 + 1;
  const g = Array.from({ length: H }, () => Array.from({ length: w }, () => '.'));
  const props: NonNullable<Part['props']> = [];
  const put = (x: number, y: number, c: string) => { if (x >= 0 && x < w && y >= 0 && y < H) g[y][x] = c; };
  // Dach: Ziegel, Kehlbalken, Giebelfenster
  for (let r = 0; r < roofH; r++) { const a = roofH - 1 - r; put(a, r + 1, 'z'); put(w - 1 - a, r + 1, 'z'); if (r > 0) { put(a + 1, r + 1, 'T'); put(w - 2 - a, r + 1, 'T'); } }
  for (let y = 5; y < 7; y++) { put((w >> 1) - 1, y, 'G'); put(w >> 1, y, 'G'); }
  for (let y = 0; y < 6; y++) { put(w - 5, y, 'B'); put(w - 4, y, 'B'); } // Schornstein
  for (let f = 0; f < floors; f++) {
    const top = roofH + f * 5;
    for (let x = 1; x < w - 1; x++) put(x, top, f === 0 ? 'T' : 'l');
    for (let y = top + 1; y < top + 5; y++) { put(1, y, wall); put(w - 2, y, wall); }
    for (let y = top + 2; y < top + 4; y++) { put(1, y, 'G'); put(w - 2, y, 'G'); }
    put(0, top + 4, '0'); put(w - 1, top + 4, '0'); // Fensterbänke
    const fit = rooms.filter((r) => r.w <= inner);
    const room = fit[(R() * fit.length) | 0];
    if (room) {
      const off = 2 + ((inner - room.w) >> 1);
      room.rows.forEach((row, y) => [...row].forEach((c, x) => { if (c !== '.') put(off + x, top + 1 + y, c); }));
      for (const p of room.props ?? []) props.push({ ...p, x: off + p.x, y: top + 1 + p.y });
    }
  }
  for (let y = H - 4; y < H - 1; y++) put(1, y, 'D');
  for (let x = 1; x < w - 1; x++) put(x, H - 1, '#');
  const rows = g.map((r) => r.join(''));
  return { id: 'house', group: 'special', name: 'House', w, h: H, rows, props };
}
