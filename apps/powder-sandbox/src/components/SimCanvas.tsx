import { Rule } from '../sim/logic';
import { useEffect, useRef, useState } from 'react';
import { Sim, View } from '../sim/engine';
import { downloadSnapshot, resetExportMemory } from '../sim/exportState';
import { generateWorld } from '../sim/worldgen';
import { createStepper } from '../sim/stepper';
import { warmUp } from '../sim/warmup';

// Fixed world size (same number of simulation pixels on every device, desktop or tablet, 16:10).
// The canvas is scaled uniformly to fit the window, so a bigger or smaller window never changes the world.
export const WORLD_W = 384, WORLD_H = 240;
/** Wie viele Millisekunden pro Bild höchstens für Simulationsschritte aufgewendet werden (der Rest bleibt für Malen und Zeichnen) */
const STEP_BUDGET_MS = 13;

/** Zeichenwerkzeug: freier Pinsel, gerade Linie, Kreis (Umfang; mit Shift gefüllt) oder Lupe (Klick zoomt hinein, Rechtsklick hinaus, Ziehen verschiebt) */
export type Tool = 'brush' | 'line' | 'circle' | 'zoom';
const ZOOM_MAX = 12;

export interface Controls {
  selected: string;
  tool: Tool;
  /** Lupe auf 1× zurücksetzen */
  zoomReset?: boolean;
  /** Einstellung des ausgewählten Logik-Bauteils, gilt für neu gemalte Pixel */
  logicRule?: Rule;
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
  /** Neue, leere Welt dieser Größe (Format/Auflösung ändern); ersetzt die laufende Simulation */
  resize?: { w: number; h: number } | null;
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

    // Fixed grid: the world keeps its size when the window or format changes; only the view is scaled (letterboxed) to fit.
    // A save file from another size is adopted as it is (see `adopt`).
    warmUp(); // einmalig: gängige Code-Pfade der Simulation vorab heißlaufen lassen (kein Ruckeln beim ersten Malen)
    let sim = simRef.current ?? new Sim(WORLD_W, WORLD_H);
    simRef.current = sim;

    const ctx = canvas.getContext('2d')!;
    let img = ctx.createImageData(sim.w, sim.h);
    const pointer = { down: false, button: 0, x: -1, y: -1, lx: -1, ly: -1, sx: 0, sy: 0, cx: 0, cy: 0, moved: false, shift: false };
    // Lupe: CSS-Transform des Canvas (Ursprung links oben); z = Vergrößerung, tx/ty = Verschiebung in Bildschirmpixeln
    const zoom = { z: 1, tx: 0, ty: 0 };
    const applyZoom = () => {
      const bw = parseFloat(canvas.style.width) || 1, bh = parseFloat(canvas.style.height) || 1;
      zoom.tx = zoom.z <= 1 ? 0 : Math.min(0, Math.max(bw * (1 - zoom.z), zoom.tx));
      zoom.ty = zoom.z <= 1 ? 0 : Math.min(0, Math.max(bh * (1 - zoom.z), zoom.ty));
      canvas.style.transformOrigin = '0 0';
      canvas.style.transform = zoom.z === 1 ? '' : `translate(${zoom.tx}px, ${zoom.ty}px) scale(${zoom.z})`;
    };
    /** Zoomt um Faktor f, sodass der Punkt unter dem Mauszeiger (clientX/Y) stehen bleibt */
    const zoomAt = (clientX: number, clientY: number, f: number) => {
      const r = canvas.getBoundingClientRect();
      const nz = Math.max(1, Math.min(ZOOM_MAX, zoom.z * f));
      if (nz === zoom.z) return;
      const ux = (clientX - r.left) / zoom.z, uy = (clientY - r.top) / zoom.z, bl = r.left - zoom.tx, bt = r.top - zoom.ty;
      zoom.z = nz; zoom.tx = clientX - bl - nz * ux; zoom.ty = clientY - bt - nz * uy;
      applyZoom();
      onNotice(`Zoom ×${nz % 1 ? nz.toFixed(1) : nz}`);
    };
    const resetZoom = () => { zoom.z = 1; zoom.tx = 0; zoom.ty = 0; applyZoom(); };

    /** Sizes the canvas to the current grid; square simulation pixels, uniformly scaled to fit the container */
    const layout = () => {
      canvas.width = sim.w; canvas.height = sim.h;
      const s = Math.min(box.w / sim.w, box.h / sim.h);
      canvas.style.width = `${sim.w * s}px`;
      canvas.style.height = `${sim.h * s}px`;
      img = ctx.createImageData(sim.w, sim.h);
      resetZoom();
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
        sim.paint(px, py, r, key, { dx, dy }, c.logicRule);
      }
      pointer.lx = pointer.x; pointer.ly = pointer.y;
    };
    /** Linie von (x0,y0) nach (x1,y1) mit der aktuellen Pinselgröße */
    const stampLine = (x0: number, y0: number, x1: number, y1: number, key: string) => {
      const c = controls.current, r = c.size - 1, dx = x1 - x0, dy = y1 - y0, n = Math.max(1, Math.abs(dx), Math.abs(dy));
      sim.resetPipe();
      for (let k = 0; k <= n; k++) sim.paint(Math.round(x0 + (dx * k) / n), Math.round(y0 + (dy * k) / n), r, key, { dx, dy }, c.logicRule);
    };
    /** Kreis um (cx,cy) mit Radius R: Umfang mit Pinselgröße, mit Shift gefüllte Scheibe */
    const stampCircle = (cx: number, cy: number, R: number, key: string, filled: boolean) => {
      const c = controls.current, r = c.size - 1;
      sim.resetPipe();
      if (filled) {
        for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) if (x * x + y * y <= R * R + R) sim.paint(cx + x, cy + y, 0, key, { dx: 1, dy: 0 }, c.logicRule);
        return;
      }
      const n = Math.max(8, Math.ceil(2 * Math.PI * Math.max(R, 1) * 1.2));
      for (let k = 0; k <= n; k++) {
        const a = (k / n) * 2 * Math.PI;
        sim.paint(Math.round(cx + Math.cos(a) * R), Math.round(cy + Math.sin(a) * R), r, key, { dx: -Math.sin(a), dy: Math.cos(a) }, c.logicRule);
      }
    };
    const shapeKey = () => (pointer.button === 2 ? 'ERAS' : controls.current.selected);
    let panLast = { x: 0, y: 0 };
    const onDown = (e: PointerEvent) => {
      canvas.setPointerCapture(e.pointerId);
      [pointer.x, pointer.y] = toGrid(e);
      pointer.lx = pointer.x; pointer.ly = pointer.y; pointer.sx = pointer.x; pointer.sy = pointer.y;
      pointer.down = true; pointer.button = e.button; pointer.moved = false; pointer.shift = e.shiftKey;
      panLast = { x: e.clientX, y: e.clientY };
      sim.resetPipe();
    };
    const onMove = (e: PointerEvent) => {
      [pointer.x, pointer.y] = toGrid(e);
      pointer.shift = e.shiftKey;
      if (pointer.down && controls.current.tool === 'zoom') {
        const dx = e.clientX - panLast.x, dy = e.clientY - panLast.y;
        if (pointer.moved || Math.hypot(dx, dy) > 4) {
          pointer.moved = true;
          if (zoom.z > 1) { zoom.tx += dx; zoom.ty += dy; applyZoom(); }
          panLast = { x: e.clientX, y: e.clientY };
        }
      }
    };
    const onUp = (e: PointerEvent) => {
      if (!pointer.down) return;
      pointer.down = false;
      const tool = controls.current.tool;
      if (tool === 'line') stampLine(pointer.sx, pointer.sy, pointer.x, pointer.y, shapeKey());
      else if (tool === 'circle') stampCircle(pointer.sx, pointer.sy, Math.round(Math.hypot(pointer.x - pointer.sx, pointer.y - pointer.sy)), shapeKey(), e.shiftKey || pointer.shift);
      else if (tool === 'zoom' && !pointer.moved) zoomAt(e.clientX, e.clientY, pointer.button === 2 ? 0.5 : 2);
    };
    const onLeave = () => { if (!pointer.down) pointer.x = -1; };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (controls.current.tool === 'zoom' || e.ctrlKey) zoomAt(e.clientX, e.clientY, e.deltaY < 0 ? 1.25 : 0.8);
      else onSize(e.deltaY < 0 ? 1 : -1);
    };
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
    const frame = () => {
      const c = controls.current;
      const nowT = performance.now();
      const dueSteps = stepper.advance(nowT, !c.paused);
      if (c.importSim) { adopt(c.importSim); c.importSim = null; }
      if (c.resize) { const r = c.resize; c.resize = null; adopt(new Sim(r.w, r.h)); }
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
      if (c.zoomReset) { resetZoom(); c.zoomReset = false; }
      if (pointer.down && c.tool === 'brush') paintLine();
      const cur = c.tool === 'zoom' ? (zoom.z > 1 && pointer.down ? 'grabbing' : 'zoom-in') : 'crosshair';
      if (canvas.style.cursor !== cur) canvas.style.cursor = cur;
      if (c.stepOnce) { sim.step(); simSteps++; c.stepOnce = false; }
      else {
        // Zeitbudget statt blindem Nachholen: wird ein Schritt teuer, läuft die Simulation lieber etwas langsamer,
        // als dass das Bild einfriert (4 nachgeholte Schritte würden jedes Bild vervierfachen → Abwärtsspirale)
        const tS = performance.now();
        for (let s = 0; s < dueSteps; s++) {
          sim.step(); simSteps++;
          if (performance.now() - tS > STEP_BUDGET_MS) break;
        }
      }
      sim.render(img.data, c.view);
      ctx.putImageData(img, 0, 0);
      if (pointer.down && (c.tool === 'line' || c.tool === 'circle')) { // Vorschau der Form
        ctx.save(); ctx.strokeStyle = pointer.button === 2 ? 'rgba(255,90,90,0.9)' : 'rgba(255,255,255,0.9)'; ctx.lineWidth = Math.max(0.6, 1 / Math.max(1, zoom.z)); ctx.setLineDash([3, 2]);
        ctx.beginPath();
        if (c.tool === 'line') { ctx.moveTo(pointer.sx + 0.5, pointer.sy + 0.5); ctx.lineTo(pointer.x + 0.5, pointer.y + 0.5); }
        else ctx.arc(pointer.sx + 0.5, pointer.sy + 0.5, Math.hypot(pointer.x - pointer.sx, pointer.y - pointer.sy), 0, Math.PI * 2);
        ctx.stroke(); ctx.restore();
      }
      frames++;
      const now = performance.now();
      if (now - last > 400) {
        fps = Math.round((frames * 1000) / (now - last)); sps = Math.round((simSteps * 1000) / (now - last)); frames = 0; simSteps = 0; last = now;
        onStatus({ fps, sps, count: sim.count, probe: pointer.x >= 0 ? sim.probe(pointer.x, pointer.y) : null });
      }
    };
    // Ein Fehler in einem Bild darf die Schleife nie beenden (sonst friert das Bild für immer ein): abfangen, melden, weiterlaufen.
    let failStreak = 0;
    const loop = () => {
      try { frame(); failStreak = 0; }
      catch (err) {
        failStreak++;
        console.error('Simulation error', err);
        if (failStreak === 1) onNotice(`Simulation error (recovered): ${(err as Error)?.message ?? err}`);
        if (failStreak >= 10) { try { sim.clearAll(); } catch { /* ignore */ } failStreak = 0; onNotice('World cleared after repeated simulation errors'); }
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
