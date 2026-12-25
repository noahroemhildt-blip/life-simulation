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
import { WEAPONS, strike, type Weapon } from './weapons';

const KEY = 'cellsibar.city';
interface Save { points: number; owned: number[] }
function load(): Save {
  try { const o = JSON.parse(localStorage.getItem(KEY) || 'null'); if (o && Number.isFinite(o.points) && Array.isArray(o.owned)) return o; } catch { /* ignore */ }
  return { points: 0, owned: [0] };
}
interface Shot { x: number; y: number; ty: number; wp: Weapon }

export default function CityGame({ onMenu }: { onMenu: () => void }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLCanvasElement>(null);
  const topRef = useRef<HTMLCanvasElement>(null);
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
    const shots: Shot[] = [];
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
      const x = Math.floor((px - tx) / s), y = Math.floor((py - ty) / s);
      if (!wp.drop) { strike(sim, x, y, wp); return; }
      for (let k = 0; k < (wp.count ?? 1); k++) {
        const off = wp.count ? (k - (wp.count - 1) / 2) * wp.r * 1.4 : 0;
        shots.push({ x: Math.max(0, Math.min(sim.w - 1, Math.round(x + off))), y: Math.floor(-ty / s) - (wp.count ? k * 7 : 0), ty: y, wp });
      }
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
      for (let k = shots.length - 1; k >= 0; k--) {
        const q = shots[k];
        for (let n = 0; n < 5; n++) {
          if (q.y >= q.ty || (q.y >= 0 && sim.type[q.y * sim.w + q.x])) { strike(sim, q.x, Math.max(0, q.y), q.wp); shots.splice(k, 1); break; }
          q.y++;
        }
      }
      sim.step();
      if (frames % 12 === 0) collapseStep(sim, st);
      if (frames % 15 === 0) { const got = harvest(sim, goal); if (got) setSave((v) => ({ ...v, points: v.points + got })); }
      if (frames % 4 === 0) soundSample(sim, null);
    };
    const draw = () => {
      sim.render(img.data, 'normal');
      ctx.putImageData(img, 0, 0);
      canvas.style.transform = `translate(${tx}px, ${ty}px)`;
      const win = sim.win!, d = Math.max(1, Math.round(s * (window.devicePixelRatio || 1)));
      const pw = (win.x1 - win.x0) * d, ph = sim.h * d;
      if (top.width !== pw || top.height !== ph) { top.width = pw; top.height = ph; }
      top.style.width = `${(win.x1 - win.x0) * s}px`; top.style.height = `${sim.h * s}px`;
      top.style.transform = `translate(${tx + win.x0 * s}px, ${ty}px)`;
      drawProps(tctx, sim, info.props, win.x0, win.x1, d);
      for (const q of shots) { // fallende Geschosse
        const size = Math.max(2, Math.round(q.wp.r / 6));
        tctx.fillStyle = q.wp.fire ? '#ff8c28' : '#111';
        tctx.fillRect((q.x - win.x0 - size / 2) * d, (q.y - size) * d, size * d, size * 1.5 * d);
      }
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
