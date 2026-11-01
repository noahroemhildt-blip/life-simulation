import { useEffect, useRef, useState } from 'react';
import { Sim, View } from '../sim/engine';

export interface Controls {
  selected: string;
  size: number;
  paused: boolean;
  view: View;
  stepOnce: boolean;
  clear: boolean;
}

export interface Status {
  fps: number;
  count: number;
  probe: { key: string; temp: number; pressure: number; density: number } | null;
}


export default function SimCanvas({ controls, onStatus, onSize }: {
  controls: React.MutableRefObject<Controls>;
  onStatus: (s: Status) => void;
  onSize: (delta: number) => void;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // 1,5 Bildschirmpunkte pro Simulationspixel; fällt auf 2 zurück, wenn der Rechner zu langsam ist
  const [scale, setScale] = useState(1.5);

  useEffect(() => {
    const wrap = wrapRef.current!, canvas = canvasRef.current!;
    const w = Math.max(80, Math.floor(wrap.clientWidth / scale));
    const h = Math.max(60, Math.floor(wrap.clientHeight / scale));
    canvas.width = w; canvas.height = h;
    const sim = new Sim(w, h);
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
      if (pointer.down) paintLine();
      if (!c.paused || c.stepOnce) { sim.step(); c.stepOnce = false; }
      sim.render(img.data, c.view);
      ctx.putImageData(img, 0, 0);
      frames++;
      const now = performance.now();
      if (now - last > 400) {
        fps = Math.round((frames * 1000) / (now - last)); frames = 0; last = now;
        if (scale < 2 && now - started > 3000) { slow = fps < 35 ? slow + 1 : 0; if (slow >= 4) setScale(2); }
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
  }, [scale]);

  return (
    <div ref={wrapRef} className="flex-1 min-h-0 flex items-center justify-center bg-black/40 overflow-hidden">
      <canvas
        ref={canvasRef}
        className="w-full h-full cursor-crosshair touch-none"
        style={{ imageRendering: 'pixelated' }}
      />
    </div>
  );
}
