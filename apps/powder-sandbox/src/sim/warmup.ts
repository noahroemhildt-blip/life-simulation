import { Sim } from './engine';
import { ID } from './elements';

let done = false;

/**
 * Lässt die gängigen Code-Pfade der Simulation einmal auf einer kleinen, unsichtbaren Welt laufen, damit der JavaScript-Compiler
 * sie schon vor dem ersten Malen übersetzt hat. Sonst ruckelt es beim ersten Gas, Feuer oder bei Neutronen für einige Bilder.
 */
export function warmUp() {
  if (done) return;
  done = true;
  try {
    const W = 120, H = 80, s = new Sim(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (y >= H - 3 || x < 2 || x >= W - 2) s.place(y * W + x, ID.STNE, 22);
    const spots: [string, number][] = [['SAND', 20], ['WATR', 40], ['GAS', 60], ['OIL', 80], ['LAVA', 100], ['SNOW', 30], ['SMKE', 50], ['NEUT', 70], ['TNT', 90], ['PLNT', 25]];
    const img = new Uint8ClampedArray(W * H * 4);
    for (let round = 0; round < 3; round++) {
      spots.forEach(([key, x], k) => s.paint(x, 20 + ((k + round * 3) % 4) * 8, 5, key));
      s.paint(60, 60, 2, 'FIRE');
      for (let k = 0; k < 25; k++) s.step();
      s.render(img, 'normal'); s.render(img, 'pressure'); s.render(img, 'heat');
    }
  } catch { /* Aufwärmen ist nur eine Optimierung */ }
}
