/** City Destroy – gepixeltes Cockpit: Instrumente, Hebel, Kippschalter; ersetzt beim Fliegen die Waffenleiste. */
import { useEffect, useRef, useState } from 'react';
import { cn } from '@project/components/lib/utils';
import type { Controls, Flight } from './flight';

const metal = 'border-2 border-t-[#8a93a3] border-l-[#8a93a3] border-b-[#161a21] border-r-[#161a21]';

/** Hebel: senkrecht ziehen (oder antippen) */
function Lever({ label, value, set, color }: { label: string; value: number; set: (v: number) => void; color: string }) {
  const drag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.type === 'pointermove' && !e.buttons) return;
    if (e.type === 'pointerdown') e.currentTarget.setPointerCapture(e.pointerId);
    const r = e.currentTarget.getBoundingClientRect();
    set(Math.round(Math.max(0, Math.min(1, 1 - (e.clientY - r.top - 7) / (r.height - 14))) * 10) / 10);
  };
  return (
    <div className="flex flex-col items-center gap-0.5">
      <div onPointerDown={drag} onPointerMove={drag} className="relative h-20 w-9 cursor-ns-resize touch-none border-2 border-[#161a21] bg-[#232833]">
        <div className="absolute bottom-1.5 left-1/2 top-1.5 w-1.5 -translate-x-1/2 bg-black" />
        <div className={cn('absolute left-0.5 right-0.5 h-3.5', metal)} style={{ background: color, bottom: `calc(${value} * (100% - 14px))` }} />
      </div>
      <span className="text-[9px] text-[#aab2c0]">{label} {Math.round(value * 100)}</span>
    </div>
  );
}

function Switch({ label, on, press, lamp = '#4dff6a' }: { label: string; on?: boolean; press: () => void; lamp?: string }) {
  return (
    <button onClick={press} className={cn('flex min-w-[74px] items-center gap-1.5 bg-[#3a414f] px-1.5 py-1 text-[10px] font-bold text-[#e8ecf4] active:translate-y-px', metal, on && 'bg-[#2a303b]')}>
      <span className="h-2 w-2 shrink-0 border border-black" style={{ background: on ? lamp : '#1a1e26' }} />{label}
    </button>
  );
}

/** Taste, die wie auf der Tastatur gehalten wird (auch für Touch) */
function Key({ k, label, c, className }: { k: string; label: string; c: Controls; className?: string }) {
  const off = () => { c.keys.delete(k); };
  return <button onPointerDown={() => { c.keys.add(k); }} onPointerUp={off} onPointerLeave={off} onPointerCancel={off} className={cn('h-7 min-w-7 touch-none bg-[#4a5262] px-1 text-[10px] font-bold text-white active:bg-[#2a303b]', metal, className)}>{label}</button>;
}

export default function Cockpit({ kind, flight, c, exit }: { kind: 'jet' | 'bomber'; flight: React.MutableRefObject<Flight | null>; c: Controls; exit: () => void }) {
  const gauges = useRef<HTMLCanvasElement>(null);
  const [, redraw] = useState(0);
  const update = (patch: Partial<Controls>) => { Object.assign(c, patch); redraw((n) => n + 1); };

  useEffect(() => {
    const ctx = gauges.current!.getContext('2d')!;
    const px = (x: number, y: number, w: number, h: number, col: string) => { ctx.fillStyle = col; ctx.fillRect(Math.round(x), Math.round(y), w, h); };
    const dial = (cx: number, value: number, label: string) => {
      for (let y = -15; y <= 15; y++) for (let x = -15; x <= 15; x++) { const d = Math.hypot(x, y); if (d < 15.5) px(cx + x, 17 + y, 1, 1, d > 13.5 ? '#8a93a3' : '#0b0e13'); }
      for (let n = 0; n <= 8; n++) { const a = Math.PI * (0.75 + (1.5 * n) / 8); px(cx + Math.cos(a) * 11.5, 17 + Math.sin(a) * 11.5, 1, 1, n > 6 ? '#ff3b30' : '#d9dee8'); }
      const a = Math.PI * (0.75 + 1.5 * Math.max(0, Math.min(1, value)));
      for (let r = 0; r < 11; r++) px(cx + Math.cos(a) * r, 17 + Math.sin(a) * r, 1, 1, '#ffd54a');
      ctx.fillStyle = '#aab2c0'; ctx.font = '7px monospace'; ctx.textAlign = 'center'; ctx.fillText(label, cx, 29);
    };
    const id = window.setInterval(() => {
      const f = flight.current; if (!f) return;
      ctx.clearRect(0, 0, 120, 58);
      dial(17, f.speed / 6, 'SPD'); dial(51, 1 - f.y / 320, 'ALT');
      // künstlicher Horizont
      const tilt = Math.max(-1, Math.min(1, f.vy / 2));
      px(70, 2, 48, 31, '#8a93a3');
      for (let x = 0; x < 44; x++) { const h = Math.round(14 - tilt * 8 + (x - 22) * tilt * 0.15); px(72 + x, 4, 1, h, '#4a90d9'); px(72 + x, 4 + h, 1, 27 - h, '#8a5a32'); }
      px(84, 17, 8, 1, '#fff08a'); px(96, 17, 8, 1, '#fff08a'); px(93, 16, 2, 3, '#fff08a');
      // Vorrat
      ctx.textAlign = 'left'; ctx.font = '8px monospace';
      ctx.fillStyle = '#4dff6a'; ctx.fillText(`${f.spec.primary} ${f.ammo[0]}`, 2, 42);
      ctx.fillStyle = '#ffd54a'; ctx.fillText(`${f.spec.secondary} ${f.ammo[1]}`, 2, 52);
      if (f.crashed) { ctx.fillStyle = '#ff3b30'; ctx.fillText('MAYDAY', 84, 47); }
    }, 80);
    return () => window.clearInterval(id);
  }, [flight]);

  const jet = kind === 'jet';
  return (
    <div className="shrink-0 select-none border-t-4 border-[#161a21] bg-[#2f3541] font-mono">
      <div className="flex flex-wrap items-center justify-center gap-3 px-2 py-1.5">
        <Lever label="THR" value={c.throttle} set={(v) => update({ throttle: v })} color="#d7322f" />
        <Lever label="FLAP" value={c.flaps} set={(v) => update({ flaps: v })} color="#f2c230" />
        <canvas ref={gauges} width={120} height={58} className="h-[116px] w-[240px] border-2 border-[#161a21] bg-[#12161d]" style={{ imageRendering: 'pixelated' }} />
        <div className="grid grid-cols-2 gap-1">
          {jet ? <Switch label="BURNER" on={c.burner} lamp="#ff8c1a" press={() => update({ burner: !c.burner })} />
            : <Switch label="BAY" on={c.bayOpen} press={() => update({ bayOpen: !c.bayOpen })} />}
          <Switch label="AUTOPILOT" on={c.autopilot} press={() => update({ autopilot: !c.autopilot })} />
          <Switch label="SMOKE" on={c.smokeTrail} press={() => update({ smokeTrail: !c.smokeTrail })} />
          <Switch label="FLARES (Q)" press={() => flight.current?.flare()} />
          <Key k=" " c={c} label={jet ? 'CANNON ␣' : 'BOMB ␣'} />
          <Key k="e" c={c} label={jet ? 'MISSILE E' : 'GIANT E'} />
          <Switch label="EJECT (Esc)" press={exit} />
        </div>
        <div className="grid grid-cols-3 gap-1">
          <span /><Key k="w" c={c} label="W" /><span />
          <Key k="a" c={c} label="A" /><Key k="s" c={c} label="S" /><Key k="d" c={c} label="D" />
        </div>
      </div>
    </div>
  );
}
