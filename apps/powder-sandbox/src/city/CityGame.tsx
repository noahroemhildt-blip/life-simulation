/**
 * City Destroy: eigener Modus ohne Sandbox-Oberfläche und ohne Tastenkürzel.
 * Tippen/Klicken = Waffe einsetzen, Ziehen oder Mausrad = Stadt verschieben. Punkte je zerstörtem Gebäudepixel; davon kauft man stärkere Waffen.
 */
import { useEffect, useRef, useState } from 'react';
import { Menu } from 'lucide-react';
import { Sim, airCfg } from '../sim/engine';
import { soundSample, soundStart } from '../components/sound';
import { CITY_H, CITY_W, generateCity } from './worldgen';
import { collapseStep, initCity } from './collapse';
import { drawProps } from './overlay';
import { harvest, targets } from './score';
import { WEAPONS } from './weapons';
import { Cam, absorbEdges } from './matter';
import CityToolbar, { type CityView } from './CityToolbar';
import Cockpit from './Cockpit';
import { Flight, PLANES, newControls, type PlaneKind } from './flight';
import CitySettings, { OPTIONS, type CityOptions } from './CitySettings';
import { launch, type Actor, type World } from './arsenal';
import { ID } from '../sim/elements';

const KEY = 'cellsibar.city';
interface Save { points: number; owned: number[]; planes?: PlaneKind[] }
function load(): Save {
  try { const o = JSON.parse(localStorage.getItem(KEY) || 'null'); if (o && Number.isFinite(o.points) && Array.isArray(o.owned)) return o; } catch { /* ignore */ }
  return { points: 0, owned: [0] };
}
const OPT_KEY = 'cellsibar.city.options';
function loadOptions(): CityOptions { try { return { ...OPTIONS, ...JSON.parse(localStorage.getItem(OPT_KEY) || '{}') }; } catch { return OPTIONS; } }

export default function CityGame({ onMenu }: { onMenu: () => void }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLCanvasElement>(null);
  const topRef = useRef<HTMLCanvasElement>(null);
  const smokeRef = useRef<HTMLCanvasElement>(null);
  const actRef = useRef<HTMLCanvasElement>(null);
  const glowRef = useRef<HTMLCanvasElement>(null);
  const haloRef = useRef<HTMLCanvasElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const [options, setOptions] = useState<CityOptions>(loadOptions);
  const optRef = useRef(options); optRef.current = options;
  const [round, setRound] = useState(0);
  const [plane, setPlane] = useState<PlaneKind | null>(null);
  const controls = useRef(newControls());
  const flightRef = useRef<Flight | null>(null);
  const wantRef = useRef<PlaneKind | null>(null); wantRef.current = plane;
  useEffect(() => { try { localStorage.setItem(OPT_KEY, JSON.stringify(options)); } catch { /* ignore */ } }, [options]);
  const [view, setView] = useState<CityView>('normal');
  const viewRef = useRef(view); viewRef.current = view;
  const [save, setSave] = useState<Save>(load);
  const [weapon, setWeapon] = useState(0);
  const [settings, setSettings] = useState(false);
  const weaponRef = useRef(weapon); weaponRef.current = weapon;
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* ignore */ } }, [save]);

  useEffect(() => {
    const box = boxRef.current!, canvas = worldRef.current!, top = topRef.current!;
    airCfg.off = !optRef.current.air; // die Sandbox kann die Luft abgeschaltet haben
    const sim = new Sim(CITY_W, CITY_H), info = generateCity(sim, 1 + Math.floor(Math.random() * 999999));
    const st = initCity(sim, info.ground, info.blocks), goal = targets(sim, info.ground, info.blocks);
    canvas.width = sim.w; canvas.height = sim.h;
    const ctx = canvas.getContext('2d')!, img = ctx.createImageData(sim.w, sim.h), tctx = top.getContext('2d')!;
    const smokeC = smokeRef.current!, actC = actRef.current!, glowC = glowRef.current!, haloC = haloRef.current!, flash = flashRef.current!;
    const sctx = smokeC.getContext('2d')!, actx = actC.getContext('2d')!, gctx = glowC.getContext('2d')!, hctx = haloC.getContext('2d')!;
    const cam = new Cam();
    let actors: Actor[] = [], smokeImg: ImageData | null = null, glowImg: ImageData | null = null, heat = new Float32Array(0);
    const world: World = { sim, cam, add: (a) => { actors.push(a); }, view: () => ({ left: -tx / s, top: -ty / s, right: (box.clientWidth - tx) / s }) };
    let s = 1, tx = 0, ty = 0, started = false, ready = 0, frames = 0, raf = 0, last = performance.now(), acc = 0;

    const clampPan = () => {
      const dpr = window.devicePixelRatio || 1;
      tx = Math.round(Math.min(0, Math.max(box.clientWidth - sim.w * s, tx)) * dpr) / dpr;
      ty = Math.round(Math.min(0, Math.max(box.clientHeight - sim.h * s, ty)) * dpr) / dpr;
    };
    // ein Weltpixel = Vielfaches von 4 Bildschirmpixeln, damit die 4× feinen Möbel scharf bleiben
    const layout = () => {
      const dpr = window.devicePixelRatio || 1, old = s;
      s = (Math.max(1, Math.round((box.clientHeight * dpr) / sim.h / 4)) * 4) / dpr;
      if (!started) { started = true; ty = -1e9; } else { tx *= s / old; ty *= s / old; }
      canvas.style.width = `${sim.w * s}px`; canvas.style.height = `${sim.h * s}px`;
      clampPan();
    };
    const ro = new ResizeObserver(layout); ro.observe(box); layout();

    const use = (px: number, py: number) => {
      const wp = WEAPONS[weaponRef.current];
      if (frames < ready) return;
      ready = frames + wp.cooldown;
      const X = Math.floor((px - tx) / s), Y = Math.floor((py - ty) / s);
      launch(world, weaponRef.current, X, Y);
    };

    let drag: { x: number; y: number; moved: boolean } | null = null;
    const down = (e: PointerEvent) => { soundStart(); if (!e.isPrimary) return; canvas.setPointerCapture(e.pointerId); drag = { x: e.clientX, y: e.clientY, moved: false }; };
    const move = (e: PointerEvent) => {
      if (!drag || !e.isPrimary) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 8) return;
      drag = { x: e.clientX, y: e.clientY, moved: true }; tx += dx; ty += dy; clampPan();
    };
    const up = (e: PointerEvent) => {
      if (drag && !drag.moved && !flightRef.current && e.isPrimary && e.button === 0) { const r = box.getBoundingClientRect(); use(e.clientX - r.left, e.clientY - r.top); }
      drag = null;
    };
    const cancel = () => { drag = null; };
    const wheel = (e: WheelEvent) => { e.preventDefault(); if (e.shiftKey) ty -= e.deltaY || e.deltaX; else { tx -= e.deltaX || e.deltaY; } clampPan(); };
    const noMenu = (e: Event) => e.preventDefault();
    canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move); canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', cancel); box.addEventListener('wheel', wheel, { passive: false }); canvas.addEventListener('contextmenu', noMenu);

    // Tastatur nur im Flugmodus
    const map: Record<string, string> = { arrowup: 'w', arrowdown: 's', arrowleft: 'a', arrowright: 'd' };
    const keyDown = (e: KeyboardEvent) => {
      if (!flightRef.current) return;
      const k = map[e.key.toLowerCase()] ?? e.key.toLowerCase();
      if (k === 'escape') { setPlane(null); return; }
      if (k === 'q' && !e.repeat) flightRef.current.flare();
      if ('wasde '.includes(k) && k.length === 1) { controls.current.keys.add(k); e.preventDefault(); }
    };
    const keyUp = (e: KeyboardEvent) => { if (flightRef.current && e.key === ' ') e.preventDefault(); controls.current.keys.delete(map[e.key.toLowerCase()] ?? e.key.toLowerCase()); };
    const blur = () => controls.current.keys.clear();
    window.addEventListener('keydown', keyDown); window.addEventListener('keyup', keyUp); window.addEventListener('blur', blur);

    const tick = () => {
      frames++;
      // Flugmodus: Maschine starten/beenden, Kamera folgt
      const want = wantRef.current;
      if (want && flightRef.current?.spec.kind !== want) { flightRef.current = new Flight(world, want, controls.current); }
      if (!want) flightRef.current = null;
      const f = flightRef.current;
      if (f) {
        if (!f.step()) { flightRef.current = null; wantRef.current = null; setPlane(null); }
        tx += (box.clientWidth / 2 - (f.x + f.face * 40) * s - tx) * 0.12;
        ty += (box.clientHeight / 2 - f.y * s - ty) * 0.12;
        clampPan();
      }
      const x0 = -tx / s;
      sim.setWindow(x0, x0 + box.clientWidth / s);
      { const running = actors; actors = []; const keep = running.filter((a) => a.step()); actors = keep.concat(actors); } // Angriffe dürfen dabei neue anlegen
      cam.update();
      const o = optRef.current;
      airCfg.off = !o.air; sim.openEdges.floor = o.floor; sim.openEdges.walls = o.walls; sim.openEdges.ceil = o.ceil;
      sim.step();
      absorbEdges(sim);
      if (frames % 12 === 0) collapseStep(sim, st);
      if (frames % 15 === 0) { const got = harvest(sim, goal); if (got) setSave((v) => ({ ...v, points: v.points + got })); }
      if (frames % 4 === 0) soundSample(sim, null);
    };
    // Ebenen über der Welt: Canvas in Ausschnittgröße, `d` Bildpixel je Weltpixel
    const fit = (cv: HTMLCanvasElement, x0: number, ww: number, d: number, dx: number, dy: number) => {
      if (cv.width !== Math.ceil(ww * d) || cv.height !== Math.ceil(sim.h * d)) { cv.width = Math.ceil(ww * d); cv.height = Math.ceil(sim.h * d); }
      cv.style.width = `${ww * s}px`; cv.style.height = `${sim.h * s}px`;
      cv.style.transform = `translate(${tx + x0 * s + dx}px, ${ty + dy}px)`;
    };
    const draw = () => {
      const view = viewRef.current, o = optRef.current, scene = view === 'normal' || view === 'flow';
      sim.render(img.data, scene ? 'normal' : view);
      const win = sim.win!, ww = win.x1 - win.x0, d = Math.max(1, Math.round(s * (window.devicePixelRatio || 1)));
      ctx.putImageData(img, 0, 0, win.x0, 0, ww, sim.h);
      const jolt = o.shake ? cam.shake : 0, dx = (Math.random() - 0.5) * jolt, dy = (Math.random() - 0.5) * jolt;
      canvas.style.transform = `translate(${tx + dx}px, ${ty + dy}px)`;
      fit(top, win.x0, ww, d, dx, dy);
      if (scene) drawProps(tctx, sim, info.props, win.x0, win.x1, d); else tctx.clearRect(0, 0, top.width, top.height);
      canvas.style.filter = top.style.filter = o.night && scene ? 'brightness(0.32)' : '';
      // Ebenen: Rauch/Staub (fast weiß, weich), Angriffe (scharf gepixelt), Glühen (Viertelauflösung, sehr breit)
      const gw = Math.ceil(ww / 4), gh = Math.ceil(sim.h / 4);
      fit(smokeC, win.x0, ww, 1, dx, dy); fit(actC, win.x0, ww, Math.min(d, 4), dx, dy); fit(glowC, win.x0, ww, 0.25, dx, dy); fit(haloC, win.x0, ww, 0.25, dx, dy);
      smokeC.style.filter = `blur(${Math.max(1, s * 0.9)}px)${o.night ? ' brightness(0.6)' : ''}`;
      glowC.style.filter = `blur(${s * 7}px) saturate(1.5)`; haloC.style.filter = `blur(${s * 24}px) saturate(1.7)`;
      smokeC.style.display = scene ? 'block' : 'none';
      glowC.style.display = haloC.style.display = scene && o.glow ? 'block' : 'none';
      const sm = smokeImg?.width === ww ? smokeImg : sctx.createImageData(ww, sim.h);
      smokeImg = sm; sm.data.fill(0);
      if (heat.length !== gw * gh) heat = new Float32Array(gw * gh); else heat.fill(0);
      const sd = sm.data, { type, temp, burn, ctype } = sim;
      for (let y = 0; y < sim.h; y++) for (let x = 0; x < ww; x++) {
        const i = y * sim.w + win.x0 + x, t = type[i]; if (!t) continue;
        if (t === ID.SMKE || t === ID.DSTG) {
          const p = (y * ww + x) * 4, soil = t === ID.DSTG && ctype[i] !== ID.CNCR, shade = ((x * 7 + y * 13) % 3) * 4;
          sd[p] = 255 - shade; sd[p + 1] = (soil ? 246 : 255) - shade; sd[p + 2] = (soil ? 232 : 255) - shade; sd[p + 3] = 215;
        } else if (t === ID.FIRE || burn[i] || temp[i] > 650) heat[((y / 4) | 0) * gw + ((x / 4) | 0)] += t === ID.FIRE ? 1 : 0.6;
      }
      sctx.putImageData(sm, 0, 0);
      if (!heat.some((v) => v > 0)) glowC.style.display = haloC.style.display = 'none'; // ohne Feuer keine teure Unschärfe
      const g = glowImg?.width === gw ? glowImg : gctx.createImageData(gw, gh);
      glowImg = g;
      for (let k = 0; k < heat.length; k++) {
        const v = heat[k], p = k * 4;
        g.data[p] = 255; g.data[p + 1] = 110 + Math.min(120, v * 10); g.data[p + 2] = 30 + Math.min(100, v * 6); g.data[p + 3] = Math.min(255, v * 70);
      }
      gctx.putImageData(g, 0, 0);
      // Hof: mehrfach versetzt addiert, damit er trotz der sehr großen Unschärfe kräftig bleibt
      hctx.clearRect(0, 0, haloC.width, haloC.height); hctx.globalCompositeOperation = 'lighter';
      for (const [ox, oy] of [[0, 0], [-3, 0], [3, 0], [0, -3], [0, 3]]) hctx.drawImage(glowC, ox, oy);
      const k = actC.width / ww; actx.setTransform(1, 0, 0, 1, 0, 0); actx.clearRect(0, 0, actC.width, actC.height); actx.setTransform(k, 0, 0, k, 0, 0);
      if (view === 'flow') {
        for (let y = 4; y < sim.h; y += 8) for (let x = 4; x < ww; x += 8) {
          const c = sim.cell(win.x0 + x, y), vx = sim.vx[c], vy = sim.vy[c], v = Math.hypot(vx, vy);
          if (v < 0.05) continue;
          const len = Math.min(7, 1 + v * 3) / v;
          actx.strokeStyle = v > 1 ? '#ffe36b' : '#6fc3ff'; actx.lineWidth = 0.5; actx.beginPath(); actx.moveTo(x, y); actx.lineTo(x + vx * len, y + vy * len); actx.stroke();
        }
      }
      for (const a of actors) a.draw(actx, win.x0);
      flightRef.current?.draw(actx, win.x0);
      flash.style.opacity = String(o.flash ? Math.min(0.9, cam.flash) : 0);
    };
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      acc = Math.min(acc + now - last, 50); last = now;
      if (acc < 15) return;
      acc = Math.max(0, acc - 1000 / 60);
      try { tick(); draw(); } catch (err) { console.error(err); }
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); flightRef.current = null;
      window.removeEventListener('keydown', keyDown); window.removeEventListener('keyup', keyUp); window.removeEventListener('blur', blur);
      canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', move); canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', cancel); box.removeEventListener('wheel', wheel); canvas.removeEventListener('contextmenu', noMenu);
    };
  }, [round]);

  const fly = (k: PlaneKind) => {
    soundStart();
    const price = PLANES.find((a) => a.kind === k)!.price;
    if (!save.planes?.includes(k)) {
      if (save.points < price) return;
      setSave((v) => ({ ...v, points: v.points - price, planes: [...(v.planes ?? []), k] }));
      return;
    }
    controls.current = newControls(); setSettings(false); setPlane(k);
  };
  const press = (k: number) => {
    soundStart();
    if (save.owned.includes(k)) { setWeapon(k); return; }
    if (save.points < WEAPONS[k].price) return;
    setSave((v) => ({ ...v, points: v.points - WEAPONS[k].price, owned: [...v.owned, k] })); setWeapon(k);
  };
  return (
    <div className="relative flex h-full select-none flex-col bg-black">
      <div ref={boxRef} className="relative min-h-0 flex-1 overflow-hidden">
        <canvas ref={worldRef} className="absolute left-0 top-0 max-w-none cursor-crosshair touch-none" style={{ imageRendering: 'pixelated' }} />
        <canvas ref={topRef} className="pointer-events-none absolute left-0 top-0 max-w-none" style={{ imageRendering: 'pixelated' }} />
        <canvas ref={smokeRef} className="pointer-events-none absolute left-0 top-0 max-w-none" />
        <canvas ref={actRef} className="pointer-events-none absolute left-0 top-0 max-w-none" style={{ imageRendering: 'pixelated' }} />
        <canvas ref={haloRef} className="pointer-events-none absolute left-0 top-0 max-w-none" style={{ mixBlendMode: 'screen' }} />
        <canvas ref={glowRef} className="pointer-events-none absolute left-0 top-0 max-w-none" style={{ mixBlendMode: 'screen' }} />
        <div ref={flashRef} className="pointer-events-none absolute inset-0 bg-white" style={{ opacity: 0 }} />
        <button className="absolute left-2 top-2 flex items-center gap-1.5 rounded bg-black/70 px-3 py-1 text-sm text-white hover:bg-black" onClick={onMenu}><Menu className="h-4 w-4" />Main menu</button>
        <div className="pointer-events-none absolute left-1/2 top-2 -translate-x-1/2 rounded bg-black/70 px-3 py-1 font-mono text-sm font-bold text-yellow-300">{save.points.toLocaleString('en-US')} pts</div>
      </div>
      {settings && <CitySettings options={options} set={(o) => setOptions((v) => ({ ...v, ...o }))} newCity={() => { setPlane(null); setRound((n) => n + 1); setSettings(false); }} reset={() => { setSave({ points: 0, owned: [0] }); setWeapon(0); }} />}
      {plane ? <Cockpit key={plane} kind={plane} flight={flightRef} c={controls.current} exit={() => setPlane(null)} /> : <CityToolbar planes={save.planes ?? []} fly={fly} weapon={weapon} points={save.points} owned={save.owned} press={press} view={view} setView={setView} settingsOpen={settings} toggleSettings={() => setSettings((o) => !o)} />}
    </div>
  );
}
