/** Gepixelte Effekte: Explosion, Rauch, Einschläge, Feuer. Alles aus halben Weltpixeln. */
export type FxKind = 'boom' | 'smoke' | 'dust' | 'spark' | 'deploy';
export interface Fx { kind: FxKind; x: number; y: number; size: number; age: number; seed: number }

export const fxLife = (f: Fx) => f.kind === 'boom' ? 14 + Math.round(f.size) : f.kind === 'smoke' ? 14 : f.kind === 'spark' ? 4 : 8;

const half = (v: number) => Math.round(v * 2) / 2;
const rnd = (seed: number, i: number) => { const v = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453; return v - Math.floor(v); };
const px = (ctx: CanvasRenderingContext2D, x: number, y: number, color: string, s = 0.5) => { ctx.fillStyle = color; ctx.fillRect(half(x), half(y), s, s); };
/** Pixelkreis aus Zeilen */
export function pixelDisc(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.fillStyle = color;
  for (let dy = -r; dy <= r; dy += 0.5) {
    const w = half(Math.sqrt(Math.max(0, r * r - dy * dy)));
    if (w > 0) ctx.fillRect(half(x - w), half(y + dy), w * 2, 0.5);
  }
}

export function drawFx(ctx: CanvasRenderingContext2D, f: Fx) {
  const t = f.age / fxLife(f), s = f.size;
  if (f.kind === 'smoke') {
    ctx.globalAlpha = 0.75 * (1 - t);
    pixelDisc(ctx, f.x, f.y - t * 3, s * (0.6 + t), f.age < 2 ? '#e8c9a0' : '#c4c2bc');
  } else if (f.kind === 'dust' || f.kind === 'deploy') {
    ctx.globalAlpha = 1 - t;
    const n = f.kind === 'deploy' ? 12 : 5;
    for (let i = 0; i < n; i++) {
      const vx = (rnd(f.seed, i) - 0.5) * s * 2, vy = -rnd(f.seed, i + 9) * s;
      px(ctx, f.x + vx * t, f.y + vy * t + t * t * s * 0.7, i % 2 ? '#c9b48a' : '#8d7a58', f.kind === 'deploy' ? 1 : 0.5);
    }
  } else if (f.kind === 'spark') {
    ctx.globalAlpha = 1;
    if (f.age < 2) { px(ctx, f.x - 0.5, f.y - 0.5, '#ffffff', 1.5); }
    for (let i = 0; i < 4; i++) {
      const a = rnd(f.seed, i) * Math.PI * 2, d = 1 + f.age * 1.1;
      px(ctx, f.x + Math.cos(a) * d, f.y + Math.sin(a) * d, f.age < 2 ? '#fff1a8' : '#ff9a2a');
    }
  } else {
    // Blitz, dann Feuerball aus mehreren Ballen, der zu aufsteigendem Rauch wird
    ctx.globalAlpha = 1;
    if (f.age < 2) {
      pixelDisc(ctx, f.x, f.y, s * (0.8 + f.age * 0.35), '#ffd54a');
      pixelDisc(ctx, f.x, f.y, s * (0.55 + f.age * 0.25), '#ffffff');
    } else {
      const ease = 1 - (1 - t) * (1 - t), blobs = 8;
      const layers: [number, string][] = t < 0.25 ? [[1, '#ff8c1a'], [0.7, '#ffd54a'], [0.35, '#fff6c8']]
        : t < 0.45 ? [[1, '#b5321c'], [0.72, '#ff8c1a'], [0.35, '#ffd54a']]
        : t < 0.65 ? [[1, '#57514a'], [0.7, '#b5321c'], [0.3, '#ff8c1a']]
        : [[1, '#5f5c57'], [0.65, '#85827b']];
      ctx.globalAlpha = t < 0.6 ? 1 : Math.max(0, (1 - t) / 0.4);
      for (const [scale, color] of layers) for (let i = 0; i < blobs; i++) {
        const a = i / blobs * Math.PI * 2 + rnd(f.seed, i), d = s * (0.25 + rnd(f.seed, i + 3) * 0.75) * ease;
        const r = s * (0.3 + rnd(f.seed, i + 7) * 0.3) * (1 - t * 0.35);
        pixelDisc(ctx, f.x + Math.cos(a) * d, f.y + Math.sin(a) * d * 0.7 - t * s * 0.9, r * scale, color);
      }
    }
    // Splitter mit Schwerkraft
    ctx.globalAlpha = Math.max(0, 1 - t * 1.2);
    for (let i = 0; i < 4 + s; i++) {
      const a = -rnd(f.seed, i + 20) * Math.PI, v = s * (0.14 + rnd(f.seed, i + 40) * 0.22);
      const x = f.x + Math.cos(a) * v * f.age, y = f.y + Math.sin(a) * v * f.age + f.age * f.age * 0.09;
      px(ctx, x, y, i % 3 ? '#ffb13b' : '#2c2a27', 1);
    }
    // Druckring am Boden
    if (f.age < 6) {
      ctx.globalAlpha = 0.6 * (1 - f.age / 6);
      for (const side of [-1, 1]) { ctx.fillStyle = '#e6dcc4'; ctx.fillRect(half(f.x + side * (s + f.age * s * 0.3) - 1.5), half(f.y), 3, 0.5); }
    }
  }
  ctx.globalAlpha = 1;
}

/** Flammen und Rauchfahne über einem Wrack */
export function drawFire(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, time: number, strength: number) {
  const base = ctx.globalAlpha;
  for (let i = 0; i < 6; i++) {
    const p = ((time + i * 4) % 24) / 24;
    ctx.globalAlpha = base * 0.6 * (1 - p) * strength;
    pixelDisc(ctx, x + Math.sin(time / 5 + i * 2) * 1.5 + p * 3, y - size - p * size * 3.5, size * (0.3 + p * 0.7), '#6b6760');
  }
  ctx.globalAlpha = base;
  for (const [scale, color] of [[1, '#c73d1d'], [0.7, '#ff8c1a'], [0.4, '#ffd54a']] as const) {
    for (let i = -2; i <= 2; i++) {
      const h = size * strength * scale * (1.1 + 0.7 * Math.sin(time * 1.3 + i * 2.1)) * (1 - Math.abs(i) * 0.22);
      for (let k = 0; k < h; k += 0.5) {
        const w = Math.max(0.5, half(size * 0.45 * scale * (1 - k / Math.max(h, 1))));
        ctx.fillStyle = color;
        ctx.fillRect(half(x + i * size * 0.45 + Math.sin(time * 0.9 + k + i) * 0.5 - w / 2), half(y - k), w, 0.5);
      }
    }
  }
}
