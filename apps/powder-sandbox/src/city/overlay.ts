/** City Destroy – scharfe Möbel: zeichnet die 4× feineren Sprites über die noch unversehrten Weltpixel des sichtbaren Ausschnitts. */
import { ID } from '../sim/elements';
import type { Sim } from '../sim/engine';
import type { Prop } from './assemble';
import { SPRITES } from './furniture';
import { HI, hiRows, mirrorRows, renderRGBA } from './hires';
import { LEGEND } from './legend';

const cache = new Map<string, HTMLCanvasElement>();
function sprite(name: string, mirror: boolean) {
  const key = name + (mirror ? '<' : '');
  let c = cache.get(key);
  if (!c) {
    const r = renderRGBA(mirror ? mirrorRows(hiRows(name)) : hiRows(name));
    c = document.createElement('canvas'); c.width = r.w; c.height = r.h;
    const img = new ImageData(r.w, r.h); img.data.set(r.data); c.getContext('2d')!.putImageData(img, 0, 0);
    cache.set(key, c);
  }
  return c;
}

/** ctx ist (x1 − x0)·d breit (d = Bildschirmpixel je Weltpixel) und beginnt bei Weltspalte x0 */
export function drawProps(ctx: CanvasRenderingContext2D, sim: Sim, props: Prop[], x0: number, x1: number, d: number) {
  ctx.imageSmoothingEnabled = false; // harte Kanten
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  for (const p of props) {
    const rows = SPRITES[p.name]; if (!rows) continue;
    const w = rows[0].length;
    if (p.x + w <= x0 || p.x >= x1) continue;
    const img = sprite(p.name, p.mirror);
    for (let dy = 0; dy < rows.length; dy++) for (let dx = 0; dx < w; dx++) {
      const ch = rows[dy][p.mirror ? w - 1 - dx : dx]; if (ch === '.') continue;
      const key = LEGEND[ch]?.fallback;
      if (!key || sim.type[(p.y + dy) * sim.w + p.x + dx] !== ID[key]) continue;
      // die ganze 4×4-Kachel des Sprites ersetzt das Weltpixel
      ctx.drawImage(img, dx * HI, dy * HI, HI, HI, (p.x + dx - x0) * d, (p.y + dy) * d, d, d);
    }
  }
}
