import { useEffect, useRef, useState } from 'react';
import { Sim, View } from '../sim/engine';
import { downloadSnapshot, resetExportMemory } from '../sim/exportState';
import { generateWorld } from '../sim/worldgen';
import { createStepper } from '../sim/stepper';

// Screen pixels per simulation pixel when the grid is created.
// Multiplying by √2 halves the number of simulated pixels (50 % fewer).
const SCALE_BASE = 1.5 * Math.SQRT2;

export interface Controls {
  selected: string;
  size: number;
  paused: boolean;
  view: View;
  stepOnce: boolean;
  clear: boolean;
  exportReq: boolean;
  /** A simulation loaded from a save file; replaces the running one on the next frame */
  importSim: Sim | null;
  /** Generate a world: seed number (0 = random seed); null = nothing to do */
  generate: number | null;
}

export interface Status {
  fps: number;
  /** Simulationsschritte pro Sekunde (fest, unabhängig von der Bildrate) */
  sps: number;
  count: number;
  probe: { key: string; temp: number; pressure: number; density: number; info: string } | null;
}


export default function SimCanvas({ controls, onStatus, onSize, onNotice }: {
  controls: React.MutableRefObject<Controls>;
  onStatus: (s: Status) => void;
  onSize: (delta: number) => void;
  onNotice: (msg: string) => void;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const simRef = useRef<Sim | null>(null);

  // Observe the container size (debounced)
  useEffect(() => {
    const wrap = wrapRef.current!;
    let t = 0;
    const measure = () => setBox((b) => {
      const w = Math.floor(wrap.clientWidth), h = Math.floor(wrap.clientHeight);
      return b && Math.abs(b.w - w) < 8 && Math.abs(b.h - h) < 8 ? b : { w, h };
    });
    measure();
    const ro = new ResizeObserver(() => { clearTimeout(t); t = window.setTimeout(measure, 200); });
    ro.observe(wrap);
    return () => { ro.disconnect(); clearTimeout(t); };
  }, []);

  useEffect(() => {
    if (!box) return;
    const canvas = canvasRef.current!;

    // The grid only ever GROWS (never shrinks), so changing the window size or format
    // can no longer cut off or delete parts of the world. If the window is smaller than the grid,
    // the view is scaled down to fit instead.
    const needW = Math.max(80, Math.floor(box.w / SCALE_BASE));
    const needH = Math.max(60, Math.floor(box.h / SCALE_BASE));
    const old = simRef.current;
    let sim = old && old.w >= needW && old.h >= needH ? old : new Sim(Math.max(old?.w ?? 0, needW), Math.max(old?.h ?? 0, needH));
    if (old && sim !== old) sim.copyFrom(old); // new grid is >= old in both directions: nothing is lost
    simRef.current = sim;

    const ctx = canvas.getContext('2d')!;
    let img = ctx.createImageData(sim.w, sim.h);
    const pointer = { down: false, button: 0, x: -1, y: -1, lx: -1, ly: -1 };

    /** Sizes the canvas to the current grid; square simulation pixels, uniformly scaled to fit the container */
    const layout = () => {
      canvas.width = sim.w; canvas.height = sim.h;
      const s = Math.min(box.w / sim.w, box.h / sim.h);
      canvas.style.width = `${sim.w * s}px`;
      canvas.style.height = `${sim.h * s}px`;
      img = ctx.createImageData(sim.w, sim.h);
    };
    layout();

    /** Replaces the running simulation (used by import) */
    const adopt = (ns: Sim) => {
      sim = ns; simRef.current = ns;
      resetExportMemory();
      pointer.down = false; pointer.x = -1; pointer.lx = -1; pointer.ly = -1;
      layout();
    };

    const toGrid = (e: PointerEvent | WheelEvent) => {
      const r = canvas.getBoundingClientRect();
      return [Math.floor(((e.clientX - r.left) / r.width) * sim.w), Math.floor(((e.clientY - r.top) / r.height) * sim.h)];
    };
    const paintLine = () => {
      const c = controls.current;
      const key = pointer.button === 2 ? 'ERAS' : c.selected;
      const r = c.size - 1;
      const dx = pointer.x - pointer.lx, dy = pointer.y - pointer.ly;
      const steps = Math.max(1, Math.abs(dx), Math.abs(dy));
      for (let s = 1; s <= steps; s++) {
        const px = Math.round(pointer.lx + (dx * s) / steps), py = Math.round(pointer.ly + (dy * s) / steps);
        sim.paint(px, py, r, key, { dx, dy });
      }
      pointer.lx = pointer.x; pointer.ly = pointer.y;
    };
    const onDown = (e: PointerEvent) => {
      canvas.setPointerCapture(e.pointerId);
      [pointer.x, pointer.y] = toGrid(e);
      pointer.lx = pointer.x; pointer.ly = pointer.y;
      pointer.down = true; pointer.button = e.button;
      sim.resetPipe();
    };
    const onMove = (e: PointerEvent) => { [pointer.x, pointer.y] = toGrid(e); };
    const onUp = () => { pointer.down = false; };
    const onLeave = () => { if (!pointer.down) pointer.x = -1; };
    const onWheel = (e: WheelEvent) => { e.preventDefault(); onSize(e.deltaY < 0 ? 1 : -1); };
    const noMenu = (e: Event) => e.preventDefault();
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointerleave', onLeave);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('contextmenu', noMenu);

    let raf = 0, frames = 0, simSteps = 0, last = performance.now(), fps = 0, sps = 0;
    // Feste Simulationsrate (60 Hz): auf 144-Hz-Monitoren läuft die Simulation nicht schneller, auf langsamen Rechnern holt sie bis zu 4 Schritte pro Bild nach
    const stepper = createStepper();
    const loop = () => {
      const c = controls.current;
      const nowT = performance.now();
      const dueSteps = stepper.advance(nowT, !c.paused);
      if (c.importSim) { adopt(c.importSim); c.importSim = null; }
      if (c.clear) { sim.clearAll(); c.clear = false; }
      if (c.generate !== null) {
        const seed = generateWorld(sim, c.generate > 0 ? c.generate : undefined);
        c.generate = null;
        onNotice(`World generated · seed ${seed}`);
      }
      if (c.exportReq) {
        c.exportReq = false;
        downloadSnapshot(sim)
          .then((r) => {
            if (r.status === 'saved') onNotice(`Saved ${r.filename} (${(r.bytes / 1024).toFixed(0)} KB)`);
            else if (r.status === 'unchanged') onNotice('Already exported – nothing changed since the last export');
            // 'busy': an export is already running, ignore the extra request silently
          })
          .catch(() => onNotice('Export failed'));
      }
      if (pointer.down) paintLine();
      if (c.stepOnce) { sim.step(); simSteps++; c.stepOnce = false; }
      else for (let s = 0; s < dueSteps; s++) { sim.step(); simSteps++; }
      sim.render(img.data, c.view);
      ctx.putImageData(img, 0, 0);
      frames++;
      const now = performance.now();
      if (now - last > 400) {
        fps = Math.round((frames * 1000) / (now - last)); sps = Math.round((simSteps * 1000) / (now - last)); frames = 0; simSteps = 0; last = now;
        onStatus({ fps, sps, count: sim.count, probe: pointer.x >= 0 ? sim.probe(pointer.x, pointer.y) : null });
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('contextmenu', noMenu);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [box]);

  return (
    <div ref={wrapRef} className="flex-1 min-h-0 min-w-0 flex items-center justify-center bg-black/40 overflow-hidden">
      <canvas
        ref={canvasRef}
        className="block shrink-0 cursor-crosshair touch-none"
        style={{ imageRendering: 'pixelated' }}
      />
    </div>
  );
}
