/** Gemeinsame Pixel-Helfer: Zeichen-Bilder (ein Bildpunkt = halber Weltpixel) */
export type Art = string[];

export const BASE: Record<string, string> = {
  k: '#11130f', S: '#e0a878', s: '#b07c52', g: '#2b2f36', G: '#767f8c', w: '#a6e4ff', b: '#2a211a', B: '#7a5230', y: '#ffd54a', o: '#ff8c1a', W: '#ffffff',
  d: '#23262b', m: '#4a515b', M: '#9aa3ae', r: '#d8452f', c: '#8b8d86', C: '#b4b6ae', n: '#5c5e58', a: '#b59a64', A: '#8a7348',
};
export const TEAM = {
  1: { U: '#5f7a4a', u: '#3f5434', L: '#86a266', T: '#53cfff' },
  2: { U: '#a98a55', u: '#7a6239', L: '#cdb079', T: '#ff914f' },
} as const;
/** ausgebrannt */
export const CHARRED: Record<string, string> = { U: '#38362f', L: '#4d4a41', u: '#232219', T: '#2c2b25', c: '#5d5e58', C: '#6e6f68', n: '#3e3f3a', w: '#15171a', M: '#63676d', a: '#5e5138', A: '#45391f', r: '#3a1d15', y: '#4a3c1c' };

/** Bild zeichnen; (left, top) in Weltpixeln, flip = nach links schauend */
export function blit(ctx: CanvasRenderingContext2D, art: Art, pal: Record<string, string>, left: number, top: number, flip: boolean) {
  const w = art[0].length;
  art.forEach((row, j) => {
    for (let i = 0; i < w;) {
      const ch = row[i]; let n = 1; while (row[i + n] === ch) n++;
      if (ch !== '.') { ctx.fillStyle = pal[ch]; ctx.fillRect(left + (flip ? w - i - n : i) / 2, top + j / 2, n / 2, 0.5); }
      i += n;
    }
  });
}
