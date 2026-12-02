/** Feste Simulationsrate: die Simulation läuft unabhängig von der Bildwiederholrate des Monitors */
export const SIM_HZ = 60;
/** Höchstzahl nachgeholter Schritte pro Bild (verhindert eine Abwärtsspirale auf langsamen Rechnern) */
export const MAX_CATCHUP = 2;
/** Toleranz (ms): ein Bild, das um etwas weniger als einen Schritt zu kurz ist, zählt trotzdem – glättet Jitter */
const TOLERANCE_MS = 1.5;
/** Bilder, die nur um Timer-Jitter von genau einem Schritt abweichen, zählen exakt als ein Schritt (vsync-Monitore mit 60 Hz) */
const SNAP_MS = 3;

export function createStepper(hz = SIM_HZ, maxCatchup = MAX_CATCHUP) {
  const dt = 1000 / hz;
  let acc = 0;
  let last: number | null = null;
  return {
    dt,
    /** Anzahl der Simulationsschritte für ein Bild zum Zeitpunkt `now` (ms). Pausiert: immer 0 und Zeitkonto geleert. */
    advance(now: number, running: boolean): number {
      if (last === null) last = now;
      let elapsed = Math.max(0, now - last);
      if (Math.abs(elapsed - dt) < SNAP_MS) elapsed = dt;
      last = now;
      if (!running) { acc = 0; return 0; }
      acc = Math.min(acc + elapsed, dt * maxCatchup);
      const n = Math.max(0, Math.floor((acc + TOLERANCE_MS) / dt));
      acc -= n * dt;
      return n;
    },
    reset() { acc = 0; last = null; },
  };
}
