/** Welt-Format und -Auflösung: Seitenverhältnisse, Auflösungsstufen und Umrechnung (rein, ohne Abhängigkeiten zur Engine). */

export interface WorldFormat { id: string; label: string; ratio: number }

/** Feste Seitenverhältnisse; 'custom' ("Anpassen") ist kein Eintrag, sondern der freie Modus mit Breite × Höhe */
export const FORMATS: WorldFormat[] = [
  { id: '16:10', label: '16:10', ratio: 16 / 10 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '21:9', label: '21:9', ratio: 21 / 9 },
  { id: '3:2', label: '3:2', ratio: 3 / 2 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '1:1', label: '1:1', ratio: 1 },
];
export const CUSTOM = 'custom';

/** Auflösungsstufen = Zeilen (Höhe in Simulationspixeln); alle durch 8 teilbar (Luftzellen/Chunks) */
export const RESOLUTIONS = [120, 160, 240, 320, 480];

export const MIN_SIDE = 64, MAX_SIDE = 1024;
/** Obergrenze für Breite × Höhe: darüber wird die Simulation auf üblichen Rechnern zu langsam */
export const MAX_PIXELS = 400_000;
export const DEFAULT_SIZE = { w: 384, h: 240 };

export interface Size { w: number; h: number }

/** breiter als 21:9 (lange Wüstenkarte): wird nicht eingepasst, sondern seitlich gescrollt */
export const isScrolling = (w: number, h: number) => w / h > 2.6;

/** Breite zu Höhe und Seitenverhältnis, auf Vielfache von 8 gerundet (16:10 bei 240 Zeilen = 384 × 240, wie bisher) */
export function sizeFor(ratio: number, h: number): Size {
  return { w: Math.max(8, Math.round((h * ratio) / 8) * 8), h };
}

/** Begrenzt auf [MIN_SIDE, MAX_SIDE] und auf MAX_PIXELS (beide Seiten gleichmäßig verkleinert) */
export function clampSize(w: number, h: number): Size {
  let cw = Math.min(MAX_SIDE, Math.max(MIN_SIDE, Math.round(w) || MIN_SIDE));
  let ch = Math.min(MAX_SIDE, Math.max(MIN_SIDE, Math.round(h) || MIN_SIDE));
  if (cw * ch > MAX_PIXELS) {
    const f = Math.sqrt(MAX_PIXELS / (cw * ch));
    cw = Math.max(MIN_SIDE, Math.floor(cw * f)); ch = Math.max(MIN_SIDE, Math.floor(ch * f));
  }
  return { w: cw, h: ch };
}

/** Ordnet eine Weltgröße (z. B. aus einem importierten Spielstand) einem Format zu; passt keines, ist es 'custom' */
export function describeSize(w: number, h: number): { fmt: string; w: number; h: number } {
  const r = w / h;
  const f = FORMATS.find((x) => Math.abs(r - x.ratio) < 0.02);
  return { fmt: f ? f.id : CUSTOM, w, h };
}
