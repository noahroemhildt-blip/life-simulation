import { soundSample, soundStart } from './sound';
import { Rule } from '../sim/logic';
import { useEffect, useRef, useState } from 'react';
import { Sim, View, airCfg } from '../sim/engine';
import type { GameEvent } from '../game/tutorial';
import { buildSnapshot, downloadSnapshot, resetExportMemory, snapshotBytes } from '../sim/exportState';
import { History } from '../sim/history';
import { Clip, copyRect, eraseRect, flipH, flipV, packClip, rotate, stamp } from '../sim/clipboard';
import { MAX_SLOTS, gzip as gzipBuf0, listSlots, putKV, putSlot, putTemplate } from '../sim/store';
const gzipBuf = (b: ArrayBuffer) => gzipBuf0(new Uint8Array(b));
import { generateWorld } from '../sim/worldgen';
import { createStepper } from '../sim/stepper';
import { warmUp } from '../sim/warmup';
import { ELEMENTS as E, ID } from '../sim/elements';
import { Gfx } from './gfx';
import type { GfxOptions } from './gfx';
import { GpuGfx, initWebGPU } from './gfx-gpu';
import { GpuAir } from './airgpu';
import type { GpuResources } from './gfx-gpu';
import { startBattle, battleStats, battleTick, type BattleStats } from '../sim/battle';
import { COMBAT_UNIT_LIMIT, clearCombat, drawCombat, spawnCombatUnit, tickCombat, listSquads, selectSquad, selectedSquad, bannerAt, commandSquad, mergeSquad, type OrderMode } from '../sim/warfare';
import type { CombatShot, CombatTeam, CombatUnit, DeployKind, Orders } from '../sim/warfare';
import { isScrolling } from '../sim/worldformat';
import { generateDesertWorld } from '../sim/desert-worldgen';
import { generateCity } from '../city/worldgen';

// Fixed world size (same number of simulation pixels on every device, desktop or tablet, 16:10).
// The canvas is scaled uniformly to fit the window, so a bigger or smaller window never changes the world.
export const WORLD_W = 384, WORLD_H = 240;
/** Wie viele Millisekunden pro Bild höchstens für Simulationsschritte aufgewendet werden (der Rest bleibt für Malen und Zeichnen) */
const STEP_BUDGET_MS = 13;

/** Zeichenwerkzeug: freier Pinsel, gerade Linie, Kreis (Umfang; mit Shift gefüllt) oder Lupe (Klick zoomt hinein, Rechtsklick hinaus, Ziehen verschiebt) */
export type Tool = 'brush' | 'line' | 'circle' | 'zoom' | 'select';
/** Ansicht: die drei Ansichten der Simulation plus Strömung (nur Grafik, die Simulation zeichnet dafür die Normalansicht) */
export type ViewMode = View | 'flow';
/** Grafik-Einstellungen (Effekte laufen auf der Grafikkarte, siehe gfx.ts) */
export interface GfxSettings { fx: boolean; night: boolean; shake: boolean; /** Formglättung 0 aus, 1 leicht; ohne Angabe automatisch (leicht bei kleiner Welt unter 240, sonst aus) */ smooth: number }
const ZOOM_MAX = 12;

/** Luft: Auto (GPU-Euler, sonst CPU) · GPU-Euler · klassische CPU-Luft · aus (kein Druck, kein Wind) */
export type AirMode = 'auto' | 'gpu' | 'cpu' | 'off';
export interface Controls {
  airMode?: AirMode;
  selected: string;
  tool: Tool;
  /** Lupe auf 1× zurücksetzen */
  zoomReset?: boolean;
  /** Zoomfaktor per Knopf, wird einmal im nächsten Bild angewendet */
  zoomBy?: number;
  /** Einstellung des ausgewählten Logik-Bauteils, gilt für neu gemalte Pixel */
  logicRule?: Rule;
  size: number;
  paused: boolean;
  view: ViewMode;
  gfx: GfxSettings;
  stepOnce: boolean;
  clear: boolean;
  exportReq: boolean;
  /** A simulation loaded from a save file; replaces the running one on the next frame */
  importSim: Sim | null;
  /** Generate a world: seed number (0 = random seed); null = nothing to do */
  generate: number | null;
  generateDesert?: number | null;
  generateCity?: number | null;
  unitType?: DeployKind | null;
  orders?: Orders;
  unitTeam?: CombatTeam;
  /** Neue, leere Welt dieser Größe (Format/Auflösung ändern); ersetzt die laufende Simulation */
  resize?: { w: number; h: number } | null;
  /** Rückgängig / Wiederholen */
  undoReq?: boolean; redoReq?: boolean;
  /** Aktion auf Auswahl/Zwischenablage */
  selAct?: 'copy' | 'cut' | 'delete' | 'paste' | 'rotate' | 'flipH' | 'flipV' | 'cancel' | 'selectAll' | null;
  /** Vorlage zum Einfügen (Einfügemodus mit Vorschau) */
  pasteClip?: Clip | null;
  /** Kampagne: gesperrte Stoffe (werden nicht gemalt); null = alles frei (Sandbox) */
  /** Kampagne: wird ca. zweimal pro Sekunde mit der laufenden Welt aufgerufen */
  /** Durchlässige Weltränder (Boden, Seitenwände, Decke) */
  edges?: { floor: boolean; walls: boolean; ceil: boolean };
  gameTick?: ((sim: Sim) => void) | null;
  /** Kampagne: Ereignisse (Einfügen, Rückgängig, Zoom, …) */
  gameEvent?: ((e: GameEvent) => void) | null;
  /** Zugriff der Oberfläche auf die laufende Welt (Speicherplätze, Vorlagen); wird von der Zeichenfläche gesetzt */
  api?: CanvasApi | null;
}

/** Asynchrone Funktionen, die die laufende Welt brauchen */
export interface CanvasApi {
  /** Aktuelle Welt im Browser speichern (id = vorhandenen Platz überschreiben) */
  saveSlot(name: string, id?: number): Promise<void>;
  /** Welt still im Browser sichern (Spieler und Modus haben je einen eigenen Schlüssel) */
  saveAuto(key: string): Promise<void>;
  /** Zwischenablage oder Auswahl als Vorlage speichern; false = nichts zu speichern */
  saveTemplate(name: string): Promise<boolean>;
  /** Befehl an den angetippten Trupp; false = keiner angetippt. „move“ wartet auf den Zielklick */
  commandSelected(order: OrderMode): boolean;
  /** angetippten Trupp auf andere Trupps verteilen */
  mergeSelected(): void;
  startBattle(): void;
}

export interface Status {
  battle?: BattleStats;
  fps: number;
  /** Simulationsschritte pro Sekunde (fest, unabhängig von der Bildrate) */
  count: number;
  probe: { key: string; temp: number; pressure: number; density: number; info: string } | null;
  /** Rückgängig-/Wiederholen-Schritte, Auswahl vorhanden, Zwischenablage gefüllt, Einfügemodus */
  undo?: number; redo?: number; sel?: boolean; clip?: boolean; pasting?: boolean;
  /** Welche Luft gerade wirklich rechnet */
  air?: 'gpu' | 'cpu' | 'off';
}

/** Kleines Vorschaubild (PNG als Data-URL) aus RGBA-Pixeln */
function thumbOf(rgba: Uint8ClampedArray, w: number, h: number, max = 96): string {
  try {
    const a = document.createElement('canvas'); a.width = w; a.height = h;
    a.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(rgba), w, h), 0, 0);
    const k = Math.min(1, max / Math.max(w, h)), b = document.createElement('canvas');
    b.width = Math.max(1, Math.round(w * k)); b.height = Math.max(1, Math.round(h * k));
    const bc = b.getContext('2d')!; bc.imageSmoothingEnabled = false; bc.drawImage(a, 0, 0, b.width, b.height);
    return b.toDataURL('image/png');
  } catch { return ''; }
}
/** Zeichnet einen Ausschnitt in Stofffarben (Vorlagen-Vorschau und Einfüge-Vorschau) */
function clipRgba(c: Clip) {
  const o = new Uint8ClampedArray(c.w * c.h * 4);
  for (let i = 0; i < c.w * c.h; i++) {
    const t = c.type[i]; if (!t) { if (c.ew[i]) { o[i * 4] = 120; o[i * 4 + 1] = 120; o[i * 4 + 2] = 130; o[i * 4 + 3] = 255; } continue; }
    const col = E[t]?.color ?? [255, 0, 255], sh = (c.shade[i] - 128) / 128 * 14;
    o[i * 4] = col[0] + sh; o[i * 4 + 1] = col[1] + sh; o[i * 4 + 2] = col[2] + sh; o[i * 4 + 3] = 255;
  }
  return o;
}
export { clipRgba, thumbOf };
type Rect = { x0: number; y0: number; x1: number; y1: number };
/** Zustand der Bearbeitungswerkzeuge; überlebt das Neuaufbauen der Zeichenfläche */
interface Tools { hist: History; clip: Clip | null; sel: Rect | null; paste: Clip | null }


export default function SimCanvas({ controls, onStatus, onSize, onNotice, onFxAutoOff }: {
  controls: React.MutableRefObject<Controls>;
  /** Die Effekte haben die Bildrate gesenkt und wurden selbst abgeschaltet */
  onFxAutoOff?: () => void;
  onStatus: (s: Status) => void;
  onSize: (delta: number) => void;
  onNotice: (msg: string) => void;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const combatRef = useRef<HTMLCanvasElement>(null);
  const scrollRef = useRef<HTMLInputElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const boxReady = box !== null;
  const boxRef = useRef(box);
  boxRef.current = box;
  const layoutRef = useRef<(() => void) | null>(null);
  const simRef = useRef<Sim | null>(null);
  const combatUnits = useRef<CombatUnit[]>([]);
  const combatShots = useRef<CombatShot[]>([]);
  const toolsRef = useRef<Tools>({ hist: new History(), clip: null, sel: null, paste: null });
  // WebGPU wird einmalig vorbereitet (async); bis dahin (undefined) startet die Zeichenschleife nicht, weil ein Canvas nur einen Kontexttyp haben kann
  const [gpu, setGpu] = useState<GpuResources | null | undefined>(undefined);
  // Neuer Canvas (React-Key): ein Canvas behält seinen Kontexttyp (webgpu/webgl2/2d) für immer – nach Kontextverlust oder Wechsel des Grafikwegs braucht es einen frischen
  const [canvasKey, setCanvasKey] = useState(0);
  const recoverRef = useRef<{ times: number[] }>({ times: [] });
  useEffect(() => {
    let alive = true;
    const t = window.setTimeout(() => { if (alive) setGpu((g) => (g === undefined ? null : g)); }, 4000);
    initWebGPU().then((r) => { if (alive) setGpu(r); });
    return () => { alive = false; clearTimeout(t); };
  }, []);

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
    if (!box || gpu === undefined) return;
    const canvas = canvasRef.current!, overlay = overlayRef.current!, combatCanvas = combatRef.current!, stage = stageRef.current!;

    // Fixed grid: the world keeps its size when the window or format changes; only the view is scaled (letterboxed) to fit.
    // A save file from another size is adopted as it is (see `adopt`).
    warmUp(); // einmalig: gängige Code-Pfade der Simulation vorab heißlaufen lassen (kein Ruckeln beim ersten Malen)
    let sim = simRef.current ?? new Sim(WORLD_W, WORLD_H);
    simRef.current = sim;
    const T = toolsRef.current;
    let pasteCv: HTMLCanvasElement | null = null, pasteSrc: Clip | null = null;
    // Luft als Strömungsmodell auf der GPU (nur mit WebGPU); ?air=cpu erzwingt die CPU-Luft
    let airG: GpuAir | null = null;
    const attachAir = (s: Sim) => {
      try { airG?.destroy(); } catch { /* ignore */ } airG = null; s.gpuAir = null;
      const m = controls.current.airMode ?? 'auto';
      if (!gpu?.air || gpu.lost || m === 'cpu' || m === 'off' || new URLSearchParams(location.search).get('air') === 'cpu') return;
      try { airG = new GpuAir(gpu, gpu.air, s); s.gpuAir = airG; } catch (err) { console.warn('GPU-Luft aus', err); airG = null; }
    };
    attachAir(sim);
    // Rückfall-Wiederherstellung: Ausfall der GPU-Luft ist meist vorübergehend (Fenster im Hintergrund, Treiberreset) → mehrfach neu versuchen, bevor es bei der CPU-Luft bleibt.
    // Der Zustand geht nicht verloren: der CPU-Spiegel enthält die Luft und wird beim Neustart als Abweichung zur Umgebung in die neue GPU-Luft geschrieben.
    const airRetry = { n: 0, at: 0, since: performance.now() };
    const cpuAirForced = new URLSearchParams(location.search).get('air') === 'cpu';
    // Grafikgerät verloren (Fenster geschlossen/Ruhezustand/Treiberreset) → neues Gerät holen, Effekt startet mit frischen Ressourcen neu; nach mehreren Fehlschlägen WebGL2/2D
    let recovering = false;
    const recoverGpu = () => {
      if (recovering) return; recovering = true;
      const now = performance.now(), R = recoverRef.current;
      R.times = R.times.filter((t) => now - t < 120000); R.times.push(now);
      if (R.times.length > 4) { onNotice('GPU keeps failing – switching to WebGL/CPU graphics'); setCanvasKey((k) => k + 1); setGpu(null); return; }
      onNotice('GPU was reset – restarting graphics');
      initWebGPU().then((r) => { if (r) setGpu(r); else { setCanvasKey((k) => k + 1); setGpu(null); } });
    };
    // WebGL2-Rückfall: Kontextverlust abfangen und nach der Wiederherstellung neu aufbauen (sonst bleibt das Bild schwarz)
    const onGlLost = (e: Event) => { e.preventDefault(); };
    const onGlRestored = () => { onNotice('Graphics context restored'); setCanvasKey((k) => k + 1); };
    canvas.addEventListener('webglcontextlost', onGlLost); canvas.addEventListener('webglcontextrestored', onGlRestored);
    const onVis = () => { if (document.visibilityState === 'visible' && gpu?.lost) recoverGpu(); };
    document.addEventListener('visibilitychange', onVis);
    if (import.meta.env.DEV) (window as unknown as { __sim: () => Sim }).__sim = () => sim; // nur Entwicklung: Zugriff für Tests

    // Grafikkarte (WebGL2) wenn möglich, sonst wie bisher Canvas 2D. Vorschau von Linie/Kreis und Pinsel liegt auf einer eigenen Ebene darüber.
    // Reihenfolge: WebGPU → WebGL2 → Canvas 2D
    let gfx: { render(sim: Sim, rgba: Uint8ClampedArray, opt: GfxOptions): void } | null = null;
    if (gpu) { try { gfx = GpuGfx.create(canvas, gpu); } catch (err) { console.warn('WebGPU aus', err); gfx = null; } }
    if (!gfx && !canvas.dataset.gfx?.startsWith('webgpu')) { try { gfx = Gfx.create(canvas); } catch (err) { console.warn('Grafik-Effekte aus', err); gfx = null; } }
    canvas.dataset.gfx = gfx instanceof GpuGfx ? 'webgpu' : gfx ? 'webgl2' : '2d';
    const ctx2d = gfx ? null : canvas.getContext('2d');
    const octx = overlay.getContext('2d')!;
    const combatCtx = combatCanvas.getContext('2d')!;
    let img = new ImageData(sim.w, sim.h);
    let bannersShown = false;
    let combatDrawn = false, combatPlaced = false; // Flaggen und Kisten allein sollen auch sofort erscheinen
    let cursorKey = '', gfxFails = 0;
    // Schutz der Bildrate: fällt sie mit Effekten unter 55 FPS, werden die Effekte kurz abgeschaltet und verglichen.
    // Läuft es ohne deutlich schneller, bleiben sie aus (die Simulation soll durch die Grafik nie langsamer werden).
    const guard = { on: (() => { try { return localStorage.getItem('cellsibar.fxguard') !== '0'; } catch { return true; } })(), warm: 0, low: 0, probe: 0, onFps: 0, offFps: 0, tries: 0, forceOff: false };
    const guardTick = (fpsNow: number) => {
      const c = controls.current;
      if (!guard.on || !gfx || gfxFails || guard.tries >= 2) return;
      if (guard.warm < 12) { guard.warm++; return; } // die ersten ~5 s (Aufwärmen, Laden) zählen nicht
      if (guard.probe) {
        // Messung: Fenster 1–3 ohne Effekte (Fenster 3 zählt), Fenster 4–6 wieder mit Effekten (Fenster 6 zählt)
        guard.probe++;
        if (guard.probe === 4) { guard.offFps = fpsNow; guard.forceOff = false; }
        if (guard.probe < 7) return;
        guard.probe = 0; guard.tries++;
        const on = Math.max(guard.onFps, fpsNow);
        if (guard.offFps > on * 1.15 && guard.offFps - on > 5) { guard.tries = 2; onFxAutoOff?.(); }
        return;
      }
      if (!c.gfx.fx || c.paused || c.view === 'heat' || c.view === 'pressure') { guard.low = 0; return; }
      guard.low = fpsNow < 55 ? guard.low + 1 : 0;
      if (guard.low >= 5) { guard.low = 0; guard.onFps = fpsNow; guard.probe = 1; guard.forceOff = true; }
    };
    const pointer = { down: false, button: 0, x: -1, y: -1, lx: -1, ly: -1, sx: 0, sy: 0, cx: 0, cy: 0, moved: false, shift: false };
    // Lupe: CSS-Transform des Canvas (Ursprung links oben); z = Vergrößerung, tx/ty = Verschiebung in Bildschirmpixeln
    const zoom = { z: 1, tx: 0, ty: 0 };
    /** so weit (in Bildschirmpixeln) lässt sich eine lange Karte verschieben; 0 = keine lange Karte */
    const scrollMax = () => isScrolling(sim.w, sim.h) && boxRef.current ? Math.max(0, (parseFloat(canvas.style.width) || 0) * zoom.z - boxRef.current.w) : 0;
    const scrollBy = (dx: number) => { zoom.tx -= dx; applyZoom(); };
    const applyZoom = () => {
      const bw = parseFloat(canvas.style.width) || 1, bh = parseFloat(canvas.style.height) || 1;
      const max = scrollMax();
      zoom.tx = max > 0 ? Math.min(0, Math.max(-max, zoom.tx)) : zoom.z <= 1 ? 0 : Math.min(0, Math.max(bw * (1 - zoom.z), zoom.tx));
      const bar = scrollRef.current;
      if (bar) { bar.style.display = max > 0 ? 'block' : 'none'; bar.value = String(max > 0 ? Math.round((-zoom.tx / max) * 1000) : 0); }
      zoom.ty = zoom.z <= 1 ? 0 : Math.min(0, Math.max(bh * (1 - zoom.z), zoom.ty));
      stage.style.transformOrigin = '0 0';
      stage.style.transform = zoom.z === 1 && !zoom.tx ? '' : `translate(${zoom.tx}px, ${zoom.ty}px) scale(${zoom.z})`;
    };
    /** Zoomt um Faktor f, sodass der Punkt unter dem Mauszeiger (clientX/Y) stehen bleibt */
    const zoomAt = (clientX: number, clientY: number, f: number, quiet = false) => {
      const r = canvas.getBoundingClientRect();
      const nz = Math.max(1, Math.min(ZOOM_MAX, zoom.z * f));
      if (nz === zoom.z) return;
      const ux = (clientX - r.left) / zoom.z, uy = (clientY - r.top) / zoom.z, bl = r.left - zoom.tx, bt = r.top - zoom.ty;
      zoom.z = nz; zoom.tx = clientX - bl - nz * ux; zoom.ty = clientY - bt - nz * uy;
      applyZoom();
      controls.current.gameEvent?.('zoom');
      if (!quiet) onNotice(`Zoom ×${nz % 1 ? nz.toFixed(1) : nz}`);
    };
    const resetZoom = () => { zoom.z = 1; zoom.tx = 0; zoom.ty = 0; applyZoom(); };

    /** Sizes the canvas to the current grid; square simulation pixels, uniformly scaled to fit the container */
    const layout = () => {
      const currentBox = boxRef.current;
      if (!currentBox) return;
      const wide = isScrolling(sim.w, sim.h); // lange Karten: volle Höhe, seitlich scrollen
      const s = wide ? currentBox.h / sim.h : Math.min(currentBox.w / sim.w, currentBox.h / sim.h), cw = sim.w * s, ch = sim.h * s;
      wrapRef.current!.style.justifyContent = wide && cw > currentBox.w ? 'flex-start' : 'center';
      if (!gfx) { canvas.width = sim.w; canvas.height = sim.h; } // mit WebGL passt gfx die Puffergröße selbst an
      overlay.width = sim.w; overlay.height = sim.h;
      for (const el of [canvas, overlay, combatCanvas, stage]) { el.style.width = `${cw}px`; el.style.height = `${ch}px`; }
      img = new ImageData(sim.w, sim.h);
      combatCanvas.width = sim.w * 2; combatCanvas.height = sim.h * 2; // doppelt so fein für die Einheitenbilder
      combatDrawn = false;
      cursorKey = '';
      resetZoom();
    };
    layoutRef.current = layout;
    layout();

    /** Replaces the running simulation (used by import) */
    const adopt = (ns: Sim) => {
      sim = ns; simRef.current = ns; attachAir(ns);
      clearCombat(combatUnits.current, combatShots.current);
      T.hist.clear(); T.sel = null; T.paste = null; cursorKey = ''; emitStatus();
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
    // Touch: zwei Finger = Zoomen (Pinch) und Verschieben, unabhängig vom Werkzeug; ein Finger malt wie die Maus
    const fingers = new Map<number, { x: number; y: number }>();
    let pinch: { d: number; cx: number; cy: number } | null = null;
    const pinchNow = () => {
      const [a, b] = [...fingers.values()];
      return { d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
    };
    const onDown = (e: PointerEvent) => {
      soundStart();
      if (e.pointerType === 'touch') {
        fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (fingers.size >= 2) { pointer.down = false; pointer.x = -1; pinch = fingers.size === 2 ? pinchNow() : pinch; return; } // Strich/Form wird verworfen
      }
      canvas.setPointerCapture(e.pointerId);
      [pointer.x, pointer.y] = toGrid(e);
      if (T.paste) { // Einfügemodus: links = einfügen (Shift = Rechteck ersetzen), rechts = beenden
        if (e.button === 2) { T.paste = null; cursorKey = ''; emitStatus(); return; }
        T.hist.push(sim);
        stamp(sim, T.paste, pointer.x - (T.paste.w >> 1), pointer.y - (T.paste.h >> 1), e.shiftKey);
        controls.current.gameEvent?.('paste');
        emitStatus(); return;
      }
      // Banner antippen: nur diesen Trupp befehligen (nochmal antippen hebt die Auswahl auf)
      if (controls.current.unitType && e.button === 0) {
        const r = canvas.getBoundingClientRect();
        const id = bannerAt(combatUnits.current, ((e.clientX - r.left) / r.width) * sim.w, ((e.clientY - r.top) / r.height) * sim.h);
        if (id !== null) { selectSquad(combatUnits.current, selectedSquad(combatUnits.current) === id ? null : id); combatPlaced = true; return; }
      }
      // Ist ein Trupp angetippt, ist jeder weitere Klick sein Zielpunkt – abgesetzt wird nichts
      if (controls.current.unitType && e.button === 0 && ['brush', 'line', 'circle'].includes(controls.current.tool)) {
        const squad = listSquads(combatUnits.current).find((s) => s.id === selectedSquad(combatUnits.current));
        if (squad) { commandSquad(combatUnits.current, squad.id, 'move', pointer.x, pointer.y); onNotice(`${squad.name}: waypoint set`); combatPlaced = true; cursorKey = ''; return; }
      }
      // Einheiten werden nur mit dem Pinsel abgesetzt; Linie und Kreis tun im Units-Reiter nichts
      if (controls.current.unitType && (controls.current.tool === 'line' || controls.current.tool === 'circle')) return;
      if (controls.current.unitType && e.button === 0 && controls.current.tool === 'brush') {
        if (!spawnCombatUnit(sim, combatUnits.current, controls.current.unitType, controls.current.unitTeam ?? 1, pointer.x, pointer.y)) {
          onNotice(controls.current.unitType === 'strike' ? 'Artillery is still reloading' : `Deployment failed: no free space here (unit limit ${COMBAT_UNIT_LIMIT})`);
        }
        combatPlaced = true;
        cursorKey = '';
        return;
      }
      pointer.lx = pointer.x; pointer.ly = pointer.y; pointer.sx = pointer.x; pointer.sy = pointer.y;
      pointer.down = true; pointer.button = e.button; pointer.moved = false; pointer.shift = e.shiftKey;
      panLast = { x: e.clientX, y: e.clientY };
      sim.resetPipe();
      const tl = controls.current.tool;
      if (tl === 'brush' || tl === 'line' || tl === 'circle') { T.hist.push(sim); emitStatus(); } // Schnappschuss vor dem Strich
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch' && fingers.has(e.pointerId)) {
        fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (fingers.size >= 2) {
          if (fingers.size === 2 && pinch && controls.current.tool !== 'zoom' && scrollMax() > 0) { // zwei Finger verschieben lange Karten
            const n = pinchNow(); scrollBy(pinch.cx - n.cx); pinch = n;
          }
          if (fingers.size === 2 && pinch && controls.current.tool === 'zoom') {
            const n = pinchNow();
            zoomAt(n.cx, n.cy, n.d / pinch.d, true);
            if (zoom.z > 1) { zoom.tx += n.cx - pinch.cx; zoom.ty += n.cy - pinch.cy; applyZoom(); }
            pinch = n;
          }
          return;
        }
      }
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
    const onCancel = (e: PointerEvent) => { // System bricht die Berührung ab (z. B. Wischgeste): nichts stempeln
      fingers.delete(e.pointerId); pinch = null; pointer.down = false; pointer.x = -1;
    };
    const onUp = (e: PointerEvent) => {
      if (e.pointerType === 'touch') { fingers.delete(e.pointerId); if (fingers.size < 2) pinch = null; }
      if (!pointer.down) return;
      pointer.down = false;
      const tool = controls.current.tool;
      if (tool === 'select') {
        if (pointer.x !== pointer.sx || pointer.y !== pointer.sy) {
          const cl = (v: number, m: number) => Math.max(0, Math.min(m - 1, v));
          T.sel = { x0: cl(pointer.sx, sim.w), y0: cl(pointer.sy, sim.h), x1: cl(pointer.x, sim.w), y1: cl(pointer.y, sim.h) };
        } else T.sel = null;
        cursorKey = ''; emitStatus();
      }
      else if (tool === 'line') stampLine(pointer.sx, pointer.sy, pointer.x, pointer.y, shapeKey());
      else if (tool === 'circle') stampCircle(pointer.sx, pointer.sy, Math.round(Math.hypot(pointer.x - pointer.sx, pointer.y - pointer.sy)), shapeKey(), e.shiftKey || pointer.shift);
      else if (tool === 'zoom' && !pointer.moved) zoomAt(e.clientX, e.clientY, pointer.button === 2 ? 0.5 : 2);
    };
    const onLeave = () => { if (!pointer.down && !T.paste) pointer.x = -1; }; // Einfüge-Vorschau bleibt an der letzten Stelle stehen, auch wenn der Mauszeiger zu den Knöpfen wandert
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const side = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.shiftKey ? e.deltaY : 0;
      if (side && scrollMax() > 0) scrollBy(side);
      else if (controls.current.tool === 'zoom') zoomAt(e.clientX, e.clientY, e.deltaY < 0 ? 1.25 : 0.8);
      else onSize(e.deltaY < 0 ? 1 : -1);
    };
    const onArrow = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || scrollMax() <= 0) return;
      e.preventDefault();
      scrollBy((e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 240 : 60));
    };
    const bar = scrollRef.current;
    const onBar = () => { if (bar) scrollBy((Number(bar.value) / 1000) * scrollMax() + zoom.tx); };
    window.addEventListener('keydown', onArrow);
    bar?.addEventListener('input', onBar);
    const noMenu = (e: Event) => e.preventDefault();
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onCancel);
    canvas.addEventListener('pointerleave', onLeave);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('contextmenu', noMenu);

    // Pinsel-Umriss unter dem Mauszeiger in der Farbe des Stoffs (nur neu zeichnen, wenn sich etwas ändert)
    const drawOverlay = () => {
      const c = controls.current;
      const shape = pointer.down && (c.tool === 'line' || c.tool === 'circle' || c.tool === 'select');
      const showBrush = !shape && !T.paste && !c.unitType && pointer.x >= 0 && c.tool !== 'zoom' && c.tool !== 'select';
      const sk = T.sel ? `${T.sel.x0},${T.sel.y0},${T.sel.x1},${T.sel.y1}` : '';
      const key = T.paste ? `p${pointer.x},${pointer.y},${sk},${pasteSrc === T.paste ? 1 : 0},${T.paste.w}x${T.paste.h}` : shape && c.tool === 'select' ? `r${pointer.sx},${pointer.sy},${pointer.x},${pointer.y},${sk}` : shape ? `s${pointer.sx},${pointer.sy},${pointer.x},${pointer.y},${pointer.button},${c.tool},${zoom.z},${sk}` : c.unitType ? `u${pointer.x},${pointer.y},${c.unitType},${c.unitTeam},${sk}` : showBrush ? `b${pointer.x},${pointer.y},${c.size},${c.selected},${pointer.button},${sk}` : `n${sk}`;
      if (key === cursorKey) return;
      cursorKey = key;
      octx.clearRect(0, 0, overlay.width, overlay.height);
      const outline = (x0: number, y0: number, x1: number, y1: number, col: string) => {
        const lw = Math.max(0.6, 1 / Math.max(1, zoom.z));
        octx.save(); octx.lineWidth = lw; octx.setLineDash([3, 2]); octx.strokeStyle = 'rgba(0,0,0,0.85)'; octx.strokeRect(x0, y0, x1 - x0, y1 - y0);
        octx.lineDashOffset = 2.5; octx.strokeStyle = col; octx.strokeRect(x0, y0, x1 - x0, y1 - y0); octx.restore();
      };
      if (T.sel && !(shape && c.tool === 'select')) outline(Math.min(T.sel.x0, T.sel.x1), Math.min(T.sel.y0, T.sel.y1), Math.max(T.sel.x0, T.sel.x1) + 1, Math.max(T.sel.y0, T.sel.y1) + 1, 'rgba(120,200,255,0.95)');
      if (T.paste) { // Vorschau der Vorlage unter dem Mauszeiger
        if (pasteSrc !== T.paste) { pasteSrc = T.paste; pasteCv = document.createElement('canvas'); pasteCv.width = T.paste.w; pasteCv.height = T.paste.h; pasteCv.getContext('2d')!.putImageData(new ImageData(clipRgba(T.paste), T.paste.w, T.paste.h), 0, 0); }
        if (pointer.x >= 0 && pasteCv) {
          const x0 = pointer.x - (T.paste.w >> 1), y0 = pointer.y - (T.paste.h >> 1);
          octx.save(); octx.globalAlpha = 0.72; octx.imageSmoothingEnabled = false; octx.drawImage(pasteCv, x0, y0); octx.restore();
          outline(x0, y0, x0 + T.paste.w, y0 + T.paste.h, 'rgba(255,255,255,0.95)');
        }
        return;
      }
      if (shape && c.tool === 'select') { outline(Math.min(pointer.sx, pointer.x), Math.min(pointer.sy, pointer.y), Math.max(pointer.sx, pointer.x) + 1, Math.max(pointer.sy, pointer.y) + 1, 'rgba(255,255,255,0.95)'); return; }
      if (shape) { // Vorschau der Form
        octx.save(); octx.strokeStyle = pointer.button === 2 ? 'rgba(255,90,90,0.9)' : 'rgba(255,255,255,0.9)'; octx.lineWidth = Math.max(0.6, 1 / Math.max(1, zoom.z)); octx.setLineDash([3, 2]);
        octx.beginPath();
        if (c.tool === 'line') { octx.moveTo(pointer.sx + 0.5, pointer.sy + 0.5); octx.lineTo(pointer.x + 0.5, pointer.y + 0.5); }
        else octx.arc(pointer.sx + 0.5, pointer.sy + 0.5, Math.hypot(pointer.x - pointer.sx, pointer.y - pointer.sy), 0, Math.PI * 2);
        octx.stroke(); octx.restore();
      } else if (showBrush) {
        const r = c.size - 1, el = E[ID[c.selected]], col = pointer.down && pointer.button === 2 ? [255, 90, 90] : el && c.selected !== 'ERAS' ? el.color : [255, 255, 255];
        const inside = (dx: number, dy: number) => dx * dx + dy * dy <= r * r + r * 0.6;
        octx.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},0.85)`;
        for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
          if (!inside(dx, dy)) continue;
          if (r > 0 && inside(dx + 1, dy) && inside(dx - 1, dy) && inside(dx, dy + 1) && inside(dx, dy - 1)) continue;
          octx.fillRect(pointer.x + dx, pointer.y + dy, 1, 1);
        }
      }
    };

    let lastTool = controls.current.tool;
    let appliedAir: AirMode = controls.current.airMode ?? 'auto';
    airCfg.off = appliedAir === 'off';
    const wantGpuAir = () => { const m = controls.current.airMode ?? 'auto'; return m === 'auto' || m === 'gpu'; };
    let lastGameTick = 0;
    let raf = 0, frames = 0, last = performance.now(), fps = 0;
    const emitStatus = () => onStatus({ air: airCfg.off ? 'off' : sim.gpuAir ? 'gpu' : 'cpu', fps, count: sim.count, probe: pointer.x >= 0 ? sim.probe(pointer.x, pointer.y) : null, undo: T.hist.undos, redo: T.hist.redos, sel: !!T.sel, clip: !!T.clip, pasting: !!T.paste, battle: battleStats(combatUnits.current) });
    // Zugriff der Oberfläche auf die laufende Welt
    controls.current.api = {
      startBattle: () => {
        startBattle(sim, combatUnits.current, combatShots.current);
        combatPlaced = true; onNotice('Battle started – you lead Team 1, Team 2 commands itself'); emitStatus();
      },
      mergeSelected: () => {
        const squad = listSquads(combatUnits.current).find((s) => s.id === selectedSquad(combatUnits.current));
        if (!squad) onNotice('Tap a squad banner first');
        else onNotice(mergeSquad(combatUnits.current, squad.id) ? `${squad.name} merged into other squads` : 'No other squad to merge with');
        combatPlaced = true;
      },
      commandSelected: (order) => {
        const squad = listSquads(combatUnits.current).find((s) => s.id === selectedSquad(combatUnits.current));
        if (!squad) return false;
        if (order !== 'move') { commandSquad(combatUnits.current, squad.id, order); onNotice(`${squad.name}: ${order}`); }
        else onNotice(`${squad.name}: tap the map to set the waypoint`);
        combatPlaced = true; return true;
      },
      saveAuto: async (key) => { const { data, gz } = await snapshotBytes(sim); await putKV(key, { data, gz, date: Date.now() }); },
      saveSlot: async (name, id) => {
        if (id === undefined && (await listSlots()).length >= MAX_SLOTS) throw new Error(`Maximum ${MAX_SLOTS} slots – delete one first`);
        const { data, gz } = await snapshotBytes(sim);
        const buf = new Uint8ClampedArray(sim.w * sim.h * 4); sim.render(buf, 'normal');
        await putSlot({ id, name: name.slice(0, 40) || 'World', date: Date.now(), w: sim.w, h: sim.h, thumb: thumbOf(buf, sim.w, sim.h), bytes: data.byteLength, data, gz });
        controls.current.gameEvent?.('saved');
      },
      saveTemplate: async (name) => {
        const clip = T.paste ?? T.clip ?? (T.sel ? copyRect(sim, T.sel.x0, T.sel.y0, T.sel.x1, T.sel.y1) : null);
        if (!clip) return false;
        const p = packClip(clip), { data, gz } = await gzipBuf(p.data);
        await putTemplate({ name: name.slice(0, 40) || 'Template', date: Date.now(), w: p.w, h: p.h, thumb: thumbOf(clipRgba(clip), clip.w, clip.h), keys: p.keys, data, gz });
        return true;
      },
    };
    // Feste Simulationsrate (60 Hz): auf 144-Hz-Monitoren läuft die Simulation nicht schneller, auf langsamen Rechnern holt sie bis zu 2 Schritte pro Bild nach
    const stepper = createStepper();
    let combatSteps = 0;
    const frame = () => {
      const c = controls.current;
      const nowT = performance.now();
      const dueSteps = stepper.advance(nowT, !c.paused);
      if (c.importSim) { adopt(c.importSim); c.importSim = null; }
      if (c.resize) { const r = c.resize; c.resize = null; adopt(new Sim(r.w, r.h)); }
      if ((c.airMode ?? 'auto') !== appliedAir) { // Luftart gewechselt (Einstellungen → Air)
        const m = c.airMode ?? 'auto'; appliedAir = m; airCfg.off = m === 'off'; airRetry.n = 0;
        try { airG?.destroy(); } catch { /* ignore */ } airG = null; sim.gpuAir = null;
        if (m === 'off') { sim.pres.fill(0); sim.vx.fill(0); sim.vy.fill(0); onNotice('Pressure and wind off'); }
        else if (m === 'cpu') onNotice('CPU air');
        else {
          attachAir(sim); // aus dem CPU-Spiegel starten
          onNotice(airG ? 'GPU air (Euler)' : m === 'gpu' ? 'GPU air is not available on this device – using CPU air' : 'CPU air (no WebGPU)');
        }
        emitStatus();
      }
      if (c.tool !== lastTool) { lastTool = c.tool; if (T.paste) { T.paste = null; cursorKey = ''; emitStatus(); } } // anderes Werkzeug gewählt: Einfügemodus beenden
      if (c.undoReq || c.redoReq) {
        const redo = !c.undoReq; c.undoReq = false; c.redoReq = false;
        try { onNotice((redo ? T.hist.redo(sim) : T.hist.undo(sim)) ? (redo ? 'Redo' : 'Undo') : (redo ? 'Nothing to redo' : 'Nothing to undo')); cursorKey = ''; if (!redo) c.gameEvent?.('undo'); }
        catch (err) { onNotice(`${redo ? 'Redo' : 'Undo'} failed: ${(err as Error)?.message ?? err}`); }
        emitStatus();
      }
      if (c.pasteClip) { T.clip = c.pasteClip; T.paste = c.pasteClip; c.pasteClip = null; cursorKey = ''; onNotice('Paste: click to place · R rotate · M mirror · Shift+M flip · Shift+click replaces · Esc/right click ends'); emitStatus(); }
      if (c.selAct) {
        const a = c.selAct; c.selAct = null; cursorKey = '';
        const S = T.sel;
        if (a === 'selectAll') { T.sel = { x0: 0, y0: 0, x1: sim.w - 1, y1: sim.h - 1 }; }
        else if (a === 'cancel') { if (T.paste) T.paste = null; else T.sel = null; }
        else if (a === 'copy' || a === 'cut') {
          if (!S) onNotice('Select an area first (S tool, drag a rectangle)');
          else {
            const cl = copyRect(sim, S.x0, S.y0, S.x1, S.y1);
            if (!cl) onNotice('Selection is empty or too large');
            else { T.clip = cl; if (a === 'cut') { T.hist.push(sim); eraseRect(sim, S.x0, S.y0, S.x1, S.y1); } onNotice(`${a === 'cut' ? 'Cut' : 'Copied'} ${cl.w}×${cl.h} · V pastes`); }
          }
        }
        else if (a === 'delete') { if (S) { T.hist.push(sim); eraseRect(sim, S.x0, S.y0, S.x1, S.y1); } }
        else if (a === 'paste') {
          if (T.paste) { T.paste = null; onNotice('Paste ended'); } // zweiter Klick auf Einfügen beendet den Modus
          else if (T.clip) { T.paste = T.clip; onNotice('Paste: click in the world to place'); } else onNotice('Nothing copied yet – select an area (S) and copy it (Ctrl+C)');
        }
        else if (a === 'rotate' || a === 'flipH' || a === 'flipV') {
          const tf = (cl: Clip) => (a === 'rotate' ? rotate(cl) : a === 'flipH' ? flipH(cl) : flipV(cl));
          const label = a === 'rotate' ? 'Rotated' : a === 'flipH' ? 'Mirrored' : 'Flipped';
          if (T.paste) { const n = tf(T.paste); T.clip = n; T.paste = n; onNotice(label); }
          else if (S) { // markierten Bereich direkt in der Welt drehen/spiegeln (um seine Mitte)
            const cl = copyRect(sim, S.x0, S.y0, S.x1, S.y1);
            if (!cl) onNotice('Selection is empty or too large');
            else {
              T.hist.push(sim);
              const bx = Math.min(S.x0, S.x1), by = Math.min(S.y0, S.y1);
              eraseRect(sim, S.x0, S.y0, S.x1, S.y1);
              const n = tf(cl);
              const nx = Math.max(0, Math.min(sim.w - n.w, bx + ((cl.w - n.w) >> 1))), ny = Math.max(0, Math.min(sim.h - n.h, by + ((cl.h - n.h) >> 1)));
              stamp(sim, n, nx, ny);
              T.sel = { x0: nx, y0: ny, x1: nx + n.w - 1, y1: ny + n.h - 1 };
              onNotice(`${label} selection`);
            }
          }
          else if (T.clip) { T.clip = tf(T.clip); onNotice(`${label} copied area`); }
          else onNotice('Select an area (S) first, then rotate or mirror it');
        }
        emitStatus();
      }
      if (c.clear) { T.hist.push(sim); sim.clearAll(); if (sim.sandboxCity) { sim.city = false; sim.sandboxCity = false; sim.pal = null; sim.backdrop = null; sim.interior = null; } clearCombat(combatUnits.current, combatShots.current); c.clear = false; emitStatus(); }
      if (c.generate !== null) {
        T.hist.push(sim); emitStatus();
        const seed = generateWorld(sim, c.generate > 0 ? c.generate : undefined);
        clearCombat(combatUnits.current, combatShots.current);
        c.generate = null;
        onNotice(`World generated · seed ${seed}`);
        c.gameEvent?.('generate');
      }
      if (c.generateDesert !== null && c.generateDesert !== undefined) {
        T.hist.push(sim); emitStatus();
        const seed = generateDesertWorld(sim, c.generateDesert > 0 ? c.generateDesert : undefined);
        clearCombat(combatUnits.current, combatShots.current);
        c.generateDesert = null;
        onNotice(`Desert generated · seed ${seed} · ${sim.w}×${sim.h}`);
        c.gameEvent?.('generate');
      }
      if (c.generateCity !== null && c.generateCity !== undefined) {
        T.hist.push(sim); emitStatus();
        const { seed } = generateCity(sim, c.generateCity > 0 ? c.generateCity : undefined);
        sim.sandboxCity = true;
        clearCombat(combatUnits.current, combatShots.current);
        c.generateCity = null;
        onNotice(`City generated · seed ${seed} · ${sim.w}×${sim.h}`);
        c.gameEvent?.('generate');
      }
      if (c.exportReq) {
        c.exportReq = false;
        downloadSnapshot(sim)
          .then((r) => {
            if (r.status === 'saved') { onNotice(`Saved ${r.filename} (${(r.bytes / 1024).toFixed(0)} KB)`); controls.current.gameEvent?.('saved'); }
            else if (r.status === 'unchanged') onNotice('Already exported – nothing changed since the last export');
            // 'busy': an export is already running, ignore the extra request silently
          })
          .catch(() => onNotice('Export failed'));
      }
      if (c.zoomReset) { resetZoom(); c.zoomReset = false; }
      if (c.zoomBy) { const r = canvas.getBoundingClientRect(); zoomAt(r.left + r.width / 2, r.top + r.height / 2, c.zoomBy, true); c.zoomBy = 0; }
      if (pointer.down && c.tool === 'brush') paintLine();
      const cur = T.paste ? 'copy' : c.tool === 'zoom' ? (zoom.z > 1 && pointer.down ? 'grabbing' : 'zoom-in') : 'crosshair';
      if (canvas.style.cursor !== cur) canvas.style.cursor = cur;
      if (gpu?.lost) recoverGpu();
      if (airG?.failed) {
        try { airG.destroy(); } catch { /* ignore */ } airG = null; sim.gpuAir = null;
        airRetry.n++; airRetry.at = performance.now() + 1500 * 3 ** (airRetry.n - 1);
        onNotice(airRetry.n <= 3 ? 'GPU air interrupted – retrying' : 'GPU air failed – using CPU air');
      } else if (!airG && !cpuAirForced && wantGpuAir() && gpu?.air && !gpu.lost && airRetry.n > 0 && airRetry.n <= 3 && performance.now() > airRetry.at) { attachAir(sim); airRetry.since = performance.now(); }
      else if (airG && airRetry.n && performance.now() - airRetry.since > 60000) airRetry.n = 0;
      const stepSimulation = () => {
        sim.step();
        if (++combatSteps % 3 === 0) { tickCombat(sim, combatUnits.current, combatShots.current, controls.current.orders); battleTick(combatUnits.current); }
      };
      if (c.stepOnce) { stepSimulation(); c.stepOnce = false; }
      else {
        // Zeitbudget statt blindem Nachholen: wird ein Schritt teuer, läuft die Simulation lieber etwas langsamer,
        // als dass das Bild einfriert (4 nachgeholte Schritte würden jedes Bild vervierfachen → Abwärtsspirale)
        const tS = performance.now();
        for (let s = 0; s < dueSteps; s++) {
          stepSimulation();
          if (performance.now() - tS > STEP_BUDGET_MS) break;
        }
      }
      const simView: View = c.view === 'flow' ? 'normal' : c.view;
      if (c.edges) sim.openEdges = c.edges;
      sim.hazeStride = c.gfx.smooth ? 2 : 1; // ohne Formglättung bleibt Rechenzeit übrig: Glühen/Schleier jedes Bild statt jedes zweite
      sim.gpuHaze = !!gfx; // Gasschwaden und Glühen mischt dann die Grafikkarte (spart das Abtasten je Pixel auf der CPU)
      sim.render(img.data, simView);
      if (gfx && gpu?.lost && gfx instanceof GpuGfx) { /* Gerät weg: Erholung läuft, Bild bleibt kurz stehen */ }
      else if (gfx) {
        try { gfx.render(sim, img.data, { ...c.gfx, fx: c.gfx.fx && !gfxFails && !guard.forceOff, view: c.view, zoom: zoom.z }); }
        catch (err) {
          // erster Fehler: Effekte aus, nur noch Skalierung; zweiter: Grafikkarten-Weg ganz aus (Neuladen nötig)
          console.error('Grafik-Fehler', err);
          if (++gfxFails === 1) onNotice('Graphics effects disabled (WebGL error)');
          else { gfx = null; onNotice('WebGL failed – please reload the page'); }
        }
      } else if (ctx2d) ctx2d.putImageData(img, 0, 0);
      drawOverlay();
      // Banner gibt es nur im Units-Reiter
      if (!!c.unitType !== bannersShown) { bannersShown = !!c.unitType; combatPlaced = true; if (!bannersShown) selectSquad(combatUnits.current, null); }
      if (combatUnits.current.length || combatShots.current.length || combatDrawn || combatPlaced) {
        combatCtx.setTransform(1, 0, 0, 1, 0, 0);
        combatCtx.clearRect(0, 0, combatCanvas.width, combatCanvas.height);
        combatCtx.setTransform(2, 0, 0, 2, 0, 0); combatCtx.imageSmoothingEnabled = false;
        combatDrawn = drawCombat(combatCtx, combatUnits.current, combatShots.current, bannersShown);
        combatPlaced = false;
      }
      frames++;
      { const tn = performance.now(); if (tn - lastGameTick > 500) { lastGameTick = tn; try { controls.current.gameTick?.(sim); } catch { /* Kampagne darf die Simulation nie stoppen */ } } } // zeitgesteuert: frames wird alle 400 ms auf 0 gesetzt
      if (frames % 4 === 0) soundSample(sim, pointer.down ? (pointer.button === 2 ? 'ERAS' : controls.current.selected) : null);
      const now = performance.now();
      if (now - last > 400) {
        fps = Math.round((frames * 1000) / (now - last)); guardTick(fps); frames = 0; last = now;
        emitStatus();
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
      layoutRef.current = null;
      airG?.destroy(); sim.gpuAir = null; controls.current.api = null;
      cancelAnimationFrame(raf);
      canvas.removeEventListener('webglcontextlost', onGlLost); canvas.removeEventListener('webglcontextrestored', onGlRestored); document.removeEventListener('visibilitychange', onVis);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onCancel);
      canvas.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('contextmenu', noMenu);
      window.removeEventListener('keydown', onArrow);
      bar?.removeEventListener('input', onBar);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boxReady, gpu, canvasKey]);

  useEffect(() => {
    layoutRef.current?.();
  }, [box]);

  return (
    <div ref={wrapRef} className="relative flex-1 min-h-0 min-w-0 flex items-center justify-center bg-black/40 overflow-hidden">
      <div ref={stageRef} className="relative shrink-0">
        <canvas
          key={canvasKey}
          ref={canvasRef}
          className="block cursor-crosshair touch-none"
          style={{ imageRendering: 'pixelated' }}
        />
        <canvas
          ref={overlayRef}
          className="pointer-events-none absolute left-0 top-0 block"
          style={{ imageRendering: 'pixelated' }}
        />
        <canvas
          ref={combatRef}
          className="pointer-events-none absolute left-0 top-0 block"
          style={{ imageRendering: 'pixelated' }}
        />
      </div>
      {/* Bildlaufleiste für lange Karten (auch Pfeiltasten, Shift+Mausrad, zwei Finger) */}
      <input ref={scrollRef} type="range" min={0} max={1000} defaultValue={0} aria-label="Scroll map" title="Scroll the map (arrow keys, Shift+wheel, two fingers)"
        className="absolute bottom-1 left-1/2 w-2/3 -translate-x-1/2 opacity-80" style={{ display: 'none' }} />
    </div>
  );
}
