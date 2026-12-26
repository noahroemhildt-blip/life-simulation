/**
 * City Destroy: eigener Modus ohne Sandbox-Oberfläche und ohne Tastenkürzel.
 * Tippen/Klicken = Waffe einsetzen, Ziehen oder Mausrad = Stadt verschieben. Punkte je zerstörtem Gebäudepixel; davon kauft man stärkere Waffen.
 */
import { useEffect, useRef, useState } from 'react';
import { Sim, airCfg } from '../sim/engine';
import { SoundSettings } from '../components/SideBar';
import { soundSample, soundStart } from '../components/sound';
import { CITY_H, CITY_W, generateCity } from './worldgen';
import { collapseStep, initCity } from './collapse';
import { drawProps } from './overlay';
import { harvest, targets } from './score';
import { WEAPONS } from './weapons';
import { Fx } from './fx';
import { launch, type Actor, type World } from './arsenal';
import { ID } from '../sim/elements';

const KEY = 'cellsibar.city';
interface Save { points: number; owned: number[] }
function load(): Save {
  try { const o = JSON.parse(localStorage.getItem(KEY) || 'null'); if (o && Number.isFinite(o.points) && Array.isArray(o.owned)) return o; } catch { /* ignore */ }
  return { points: 0, owned: [0] };
}
type CityView = 'normal' | 'pressure' | 'heat';

export default function CityGame({ onMenu }: { onMenu: () => void }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLCanvasElement>(null);
  const topRef = useRef<HTMLCanvasElement>(null);
  const smokeRef = useRef<HTMLCanvasElement>(null);
  const actRef = useRef<HTMLCanvasElement>(null);
  const glowRef = useRef<HTMLCanvasElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<CityView>('normal');
  const viewRef = useRef(view); viewRef.current = view;
  const [save, setSave] = useState<Save>(load);
  const [weapon, setWeapon] = useState(0);
  const [settings, setSettings] = useState(false);
  const weaponRef = useRef(weapon); weaponRef.current = weapon;
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* ignore */ } }, [save]);

  useEffect(() => {
    const box = boxRef.current!, canvas = worldRef.current!, top = topRef.current!;
    airCfg.off = false; // die Sandbox kann die Luft abgeschaltet haben
    const sim = new Sim(CITY_W, CITY_H), info = generateCity(sim, 1 + Math.floor(Math.random() * 999999));
    const st = initCity(sim, info.ground, info.blocks), goal = targets(sim, info.ground, info.blocks);
    canvas.width = sim.w; canvas.height = sim.h;
    const ctx = canvas.getContext('2d')!, img = ctx.createImageData(sim.w, sim.h), tctx = top.getContext('2d')!;
    const smokeC = smokeRef.current!, actC = actRef.current!, glowC = glowRef.current!, flash = flashRef.current!;
    const sctx = smokeC.getContext('2d')!, actx = actC.getContext('2d')!, gctx = glowC.getContext('2d')!;
    const fx = new Fx();
    let actors: Actor[] = [], smokeImg: ImageData | null = null;
    const world: World = { sim, fx, add: (a) => { actors.push(a); }, view: () => ({ left: -tx / s, top: -ty / s, right: (box.clientWidth - tx) / s }) };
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
      launch(world, weaponRef.current, Math.floor((px - tx) / s), Math.floor((py - ty) / s));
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
      if (drag && !drag.moved && e.isPrimary && e.button === 0) { const r = box.getBoundingClientRect(); use(e.clientX - r.left, e.clientY - r.top); }
      drag = null;
    };
    const cancel = () => { drag = null; };
    const wheel = (e: WheelEvent) => { e.preventDefault(); if (e.shiftKey) ty -= e.deltaY || e.deltaX; else { tx -= e.deltaX || e.deltaY; } clampPan(); };
    const noMenu = (e: Event) => e.preventDefault();
    canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move); canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', cancel); box.addEventListener('wheel', wheel, { passive: false }); canvas.addEventListener('contextmenu', noMenu);

    const tick = () => {
      frames++;
      const x0 = -tx / s;
      sim.setWindow(x0, x0 + box.clientWidth / s);
      { const running = actors; actors = []; const keep = running.filter((a) => a.step()); actors = keep.concat(actors); } // Angriffe dürfen dabei neue anlegen
      fx.update();
      sim.step();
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
      const view = viewRef.current, plain = view === 'normal';
      sim.render(img.data, view);
      const win = sim.win!, ww = win.x1 - win.x0, d = Math.max(1, Math.round(s * (window.devicePixelRatio || 1)));
      ctx.putImageData(img, 0, 0, win.x0, 0, ww, sim.h);
      const dx = (Math.random() - 0.5) * fx.shake, dy = (Math.random() - 0.5) * fx.shake;
      canvas.style.transform = `translate(${tx + dx}px, ${ty + dy}px)`;
      fit(top, win.x0, ww, d, dx, dy);
      if (plain) drawProps(tctx, sim, info.props, win.x0, win.x1, d); else tctx.clearRect(0, 0, top.width, top.height);
      // Rauch und Staub: hell, über den Möbeln, weichgezeichnet; Glühen: halbe Auflösung, stark weichgezeichnet, addiert
      fit(smokeC, win.x0, ww, 1, dx, dy); fit(actC, win.x0, ww, Math.min(d, 4), dx, dy); fit(glowC, win.x0, ww, 0.5, dx, dy);
      smokeC.style.filter = `blur(${Math.max(1, s * 0.9)}px)`; glowC.style.filter = `blur(${s * 5}px) saturate(1.6)`;
      smokeC.style.display = glowC.style.display = plain ? 'block' : 'none';
      const sm = smokeImg?.width === ww ? smokeImg : sctx.createImageData(ww, sim.h);
      smokeImg = sm; sm.data.fill(0);
      gctx.setTransform(1, 0, 0, 1, 0, 0); gctx.clearRect(0, 0, glowC.width, glowC.height); gctx.setTransform(0.5, 0, 0, 0.5, 0, 0);
      const sd = sm.data, { type, temp, burn, ctype } = sim;
      for (let y = 0; y < sim.h; y++) for (let x = 0; x < ww; x++) {
        const i = y * sim.w + win.x0 + x, t = type[i]; if (!t) continue;
        if (t === ID.SMKE || t === ID.DSTG) {
          const o = (y * ww + x) * 4, brown = t === ID.DSTG && ctype[i] !== ID.CNCR;
          sd[o] = brown ? 208 : 200; sd[o + 1] = brown ? 184 : 200; sd[o + 2] = brown ? 146 : 206; sd[o + 3] = 175;
        } else if (t === ID.FIRE) { gctx.fillStyle = 'rgba(255,140,40,0.55)'; gctx.fillRect(x - 2, y - 2, 5, 5); }
        else if (burn[i] || temp[i] > 650) {
          gctx.fillStyle = 'rgba(255,110,25,0.4)'; gctx.fillRect(x - 1, y - 1, 3, 3);
          if (burn[i] && Math.random() < 0.0015) fx.smoke(win.x0 + x, y - 2, 1.5, 0, -0.2, 200, 210); // heller Brandrauch
        }
      }
      sctx.putImageData(sm, 0, 0);
      const k = actC.width / ww; actx.setTransform(1, 0, 0, 1, 0, 0); actx.clearRect(0, 0, actC.width, actC.height); actx.setTransform(k, 0, 0, k, 0, 0);
      sctx.save();
      fx.draw({ smoke: sctx, sharp: actx, glow: gctx }, win.x0);
      sctx.restore();
      for (const a of actors) a.draw(actx, win.x0);
      flash.style.opacity = String(Math.min(1, fx.flash));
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
      cancelAnimationFrame(raf); ro.disconnect();
      canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', move); canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', cancel); box.removeEventListener('wheel', wheel); canvas.removeEventListener('contextmenu', noMenu);
    };
  }, []);

  const press = (k: number) => {
    soundStart();
    if (save.owned.includes(k)) { setWeapon(k); return; }
    if (save.points < WEAPONS[k].price) return;
    setSave((v) => ({ points: v.points - WEAPONS[k].price, owned: [...v.owned, k] })); setWeapon(k);
  };
  const btn = 'rounded bg-black/70 px-3 py-1 text-sm text-white hover:bg-black';
  return (
    <div className="flex h-full select-none flex-col bg-black">
      <div ref={boxRef} className="relative min-h-0 flex-1 overflow-hidden">
        <canvas ref={worldRef} className="absolute left-0 top-0 max-w-none cursor-crosshair touch-none" style={{ imageRendering: 'pixelated' }} />
        <canvas ref={topRef} className="pointer-events-none absolute left-0 top-0 max-w-none" style={{ imageRendering: 'pixelated' }} />
        <canvas ref={smokeRef} className="pointer-events-none absolute left-0 top-0 max-w-none" />
        <canvas ref={actRef} className="pointer-events-none absolute left-0 top-0 max-w-none" />
        <canvas ref={glowRef} className="pointer-events-none absolute left-0 top-0 max-w-none" style={{ mixBlendMode: 'screen' }} />
        <div ref={flashRef} className="pointer-events-none absolute inset-0 bg-white" style={{ opacity: 0 }} />
        <div className="absolute left-2 top-12 flex gap-1">
          {(['normal', 'pressure', 'heat'] as const).map((v) => (
            <button key={v} className={`${btn} ${view === v ? 'ring-2 ring-yellow-300' : ''}`} onClick={() => setView(v)}>{v === 'normal' ? 'Normal' : v === 'pressure' ? 'Pressure' : 'Heat'}</button>
          ))}
        </div>
        <button className={`${btn} absolute left-2 top-2`} onClick={onMenu}>☰ Main menu</button>
        <div className="pointer-events-none absolute left-1/2 top-2 -translate-x-1/2 rounded bg-black/70 px-3 py-1 font-mono text-sm font-bold text-yellow-300">{save.points.toLocaleString('en-US')} pts</div>
        <button className={`${btn} absolute right-2 top-2`} onClick={() => setSettings((o) => !o)}>⚙ Settings</button>
        {settings && <div className="absolute right-2 top-12 w-64 rounded-lg border border-border bg-popover p-2 text-xs text-popover-foreground shadow-lg"><SoundSettings /></div>}
      </div>
      <div className="flex shrink-0 gap-1 overflow-x-auto bg-background p-1">
        {WEAPONS.map((w, k) => {
          const own = save.owned.includes(k), can = save.points >= w.price;
          return (
            <button key={w.name} onClick={() => press(k)} className={`flex min-w-24 flex-1 flex-col items-center rounded border px-2 py-1 text-xs text-white ${weapon === k ? 'border-yellow-300 bg-white/15' : 'border-border'} ${own ? '' : can ? 'bg-green-900/60' : 'opacity-50'}`}>
              <span className="text-lg leading-none">{w.icon}</span>
              <span>{w.name}</span>
              <span className="font-mono text-[10px] text-yellow-300">{own ? 'owned' : `🔒 ${w.price.toLocaleString('en-US')}`}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
