import { useEffect, useRef, useState } from 'react';
import { Sim, View } from '../sim/engine';
import { downloadSnapshot } from '../sim/exportState';

// Screen pixels per simulation pixel. Multiplying by √2 halves the number of simulated pixels (50 %).
const SCALE_BASE = 1.5 * Math.SQRT2;
const SCALE_FAST = 2 * Math.SQRT2;

export interface Controls {
  selected: string;
  size: number;
  paused: boolean;
  view: View;
  stepOnce: boolean;
  clear: boolean;
  exportReq: boolean;
}

export interface Status {
  fps: number;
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
  // ≈2.12 screen pixels per simulation pixel (50 % fewer than before); falls back to ≈2.83 if the machine is too slow
  const [scale, setScale] = useState(SCALE_BASE);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const simRef = useRef<Sim | null>(null);

  // Containergröße beobachten → Raster passt sich bei Fenstergröße an (entprellt)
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
    const w = Math.max(80, Math.floor(box.w / scale));
    const h = Math.max(60, Math.floor(box.h / scale));
    canvas.width = w; canvas.height = h;
    // Exakt quadratische Simulationspixel: CSS-Größe = Raster × Skalierung (kein Verzerren)
    canvas.style.width = `${w * scale}px`;
    canvas.style.height = `${h * scale}px`;
    const old = simRef.current;
    const sim = old && old.w === w && old.h === h ? old : new Sim(w, h);
    if (old && sim !== old) sim.copyFrom(old); // Inhalt bleibt bei Größenänderung erhalten
    simRef.current = sim;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(w, h);
    const pointer = { down: false, button: 0, x: -1, y: -1, lx: -1, ly: -1 };

    const toGrid = (e: PointerEvent | WheelEvent) => {
      const r = canvas.getBoundingClientRect();
      return [Math.floor(((e.clientX - r.left) / r.width) * w), Math.floor(((e.clientY - r.top) / r.height) * h)];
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
      sim.lastPipe = -1;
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

    let raf = 0, frames = 0, last = performance.now(), fps = 0, slow = 0;
    const started = performance.now();
    const loop = () => {
      const c = controls.current;
      if (c.clear) { sim.clearAll(); c.clear = false; }
      if (c.exportReq) {
        c.exportReq = false;
        downloadSnapshot(sim)
          .then((r) => onNotice(`Saved ${r.filename} (${(r.bytes / 1024).toFixed(0)} KB)`))
          .catch(() => onNotice('Export failed'));
      }
      if (pointer.down) paintLine();
      if (!c.paused || c.stepOnce) { sim.step(); c.stepOnce = false; }
      sim.render(img.data, c.view);
      ctx.putImageData(img, 0, 0);
      frames++;
      const now = performance.now();
      if (now - last > 400) {
        fps = Math.round((frames * 1000) / (now - last)); frames = 0; last = now;
        if (scale < SCALE_FAST && now - started > 3000) { slow = fps < 35 ? slow + 1 : 0; if (slow >= 4) setScale(SCALE_FAST); }
        onStatus({ fps, count: sim.count, probe: pointer.x >= 0 ? sim.probe(pointer.x, pointer.y) : null });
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
  }, [scale, box]);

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
