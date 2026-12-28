import { useEffect, useRef, useState } from 'react';
import { BoxSelect, Brush, Building2, Circle, ClipboardPaste, Copy, FolderOpen, Minus, Mountain, Redo2, Scissors, Settings, Sun, Trash2, Undo2 } from 'lucide-react';
import { cn } from '@project/components/lib/utils';
import { AirMode, Controls, GfxSettings, Status, Tool } from './SimCanvas';
import Library from './Library';
import Mini from './Mini';
import Worlds, { WorldsApi } from './Worlds';
import TuningPanel from './TuningPanel';
import { musicOn, setMusic, setSound, soundOn, soundStart } from './sound';
import { CUSTOM, FORMATS, MAX_PIXELS, MAX_SIDE, MIN_SIDE, RESOLUTIONS, Size, clampSize, describeSize, sizeFor } from '../sim/worldformat';

type Edges = { floor: boolean; walls: boolean; ceil: boolean };
interface Props {
  /** Welten verwalten (Einstellungen → Worlds) */
  worlds: WorldsApi;
  /** Experten-Modus: Auswahl/Kopieren/Einfügen und alle Werkzeuge sichtbar (im normalen Modus ausgeblendet) */
  expert: boolean;
  tool: Tool; setTool: (t: Tool) => void;
  clear: () => void;
  seed: string; setSeed: (s: string) => void; generate: () => void; generateDesert: () => void; generateCity: () => void;
  /** Aktuelle Weltgröße (ändert sich auch durch Import) */
  world: Size;
  /** Neue Welt dieser Größe anlegen (der aktuelle Spielstand wird verworfen) */
  applyWorld: (w: number, h: number) => void;
  /** Grafik-Einstellungen (Effekte, Nacht, Bildwackeln) */
  gfx: GfxSettings; setGfx: (g: Partial<GfxSettings>) => void;
  /** Durchlässige Weltränder */
  edges: Edges; setEdges: (e: Partial<Edges>) => void;
  /** Bearbeitung: Rückgängig/Wiederholen, Auswahl, Zwischenablage, Bibliothek */
  status: Status;
  act: (a: NonNullable<Controls['selAct']>) => void;
  undo: () => void; redo: () => void;
  controls: React.MutableRefObject<Controls>;
  loadSlot: (id: number) => Promise<void>;
  exportSave: () => void; importSave: () => void;
  notice: (msg: string) => void;
  /** Luftart (Einstellungen → Air) */
  airMode: AirMode; setAirMode: (m: AirMode) => void;
}

/** Rechte Leiste im Stil der unteren: Zeichenwerkzeuge, Löschen, Seed, Welt-Einstellungen (Zahnrad) */
export default function SideBar(p: Props) {
  const [open, setOpen] = useState(false);
  const [lib, setLib] = useState(false);
  const st = p.status;
  return (
    <div data-sidebar className="relative flex w-16 shrink-0 select-none flex-col items-center gap-1 bg-card px-1 py-1.5">
      <Mini title="Normal (B): free brush" onClick={() => p.setTool('brush')} active={p.tool === 'brush'}><Brush className="h-3.5 w-3.5" /></Mini>
      <Mini tid="tool:line" title="Line (L): drag from start to end · right button erases" onClick={() => p.setTool('line')} active={p.tool === 'line'}><Minus className="h-3.5 w-3.5 -rotate-45" /></Mini>
      <Mini title="Circle (O): drag from centre to edge · Shift = filled · right button erases" onClick={() => p.setTool('circle')} active={p.tool === 'circle'}><Circle className="h-3.5 w-3.5" /></Mini>
      {p.expert && <Mini title="Select (S): drag a rectangle · Ctrl+C copy · Ctrl+X cut · Delete erases · Ctrl+V paste" onClick={() => p.setTool('select')} active={p.tool === 'select'}><BoxSelect className="h-3.5 w-3.5" /></Mini>}
      <div className="my-0.5 h-px w-6 bg-border" />
      <div className="flex flex-wrap justify-center gap-1">
        <Mini tid="undo" title={`Undo (Ctrl+Z) · ${st.undo ?? 0} step(s) left`} onClick={p.undo}><Undo2 className={cn('h-3.5 w-3.5', !st.undo && 'opacity-40')} /></Mini>
        <Mini title={`Redo (Ctrl+Y / Ctrl+Shift+Z) · ${st.redo ?? 0} step(s)`} onClick={p.redo}><Redo2 className={cn('h-3.5 w-3.5', !st.redo && 'opacity-40')} /></Mini>
        {p.expert && <Mini title="Copy selection (Ctrl+C)" onClick={() => p.act('copy')}><Copy className={cn('h-3.5 w-3.5', !st.sel && 'opacity-40')} /></Mini>}
        {p.expert && <Mini title="Cut selection (Ctrl+X)" onClick={() => p.act('cut')}><Scissors className={cn('h-3.5 w-3.5', !st.sel && 'opacity-40')} /></Mini>}
        {p.expert && <Mini title="Paste (Ctrl+V): click in the world to place · click this button again or press Esc to end" onClick={() => p.act('paste')} active={!!st.pasting}><ClipboardPaste className={cn('h-3.5 w-3.5', !st.clip && 'opacity-40')} /></Mini>}
        {p.expert && <Mini title="Rotate the selection (or the copied area while pasting) by 90° (R)" onClick={() => p.act('rotate')}><span className="text-base leading-none">↻</span></Mini>}
        {p.expert && <Mini title="Mirror the selection left–right (M)" onClick={() => p.act('flipH')}><span className="text-base leading-none">⇋</span></Mini>}
        {p.expert && <Mini title="Flip the selection top–bottom (Shift+M)" onClick={() => p.act('flipV')}><span className="text-base leading-none">⇅</span></Mini>}
      </div>
      <Mini title="Library: saves in this browser, file export/import, templates" onClick={() => setLib((o) => !o)} active={lib}><FolderOpen className="h-3.5 w-3.5" /></Mini>
      <div className="my-0.5 h-px w-6 bg-border" />
      <Mini title="Clear (C)" onClick={p.clear}><Trash2 className="h-3.5 w-3.5" /></Mini>
      <div className="my-0.5 h-px w-6 bg-border" />
      <input value={p.seed} onChange={(e) => p.setSeed(e.target.value.replace(/\D/g, '').slice(0, 9))} placeholder="seed" title="World seed (empty = random)"
        className="h-6 w-full rounded border border-border bg-background px-0.5 text-center font-mono text-[9px] text-foreground placeholder:text-muted-foreground/60" />
      <Mini title="Generate world from seed (G): caves, earth layers, surface, water – replaces everything" onClick={p.generate}><Mountain className="h-3.5 w-3.5" /></Mini>
      <Mini title="Generate a long, scrollable desert with rolling dunes, a crumbled desert village and palms using this seed" onClick={p.generateDesert}><Sun className="h-3.5 w-3.5" /></Mini>
      <Mini title="Generate a long, scrollable city with houses, towers and streets using this seed" onClick={p.generateCity}><Building2 className="h-3.5 w-3.5" /></Mini>
      <div className="mt-auto" />
      <Mini title="Settings: graphics, world format, resolution and physics tuning" onClick={() => setOpen((o) => !o)} active={open}><Settings className="h-3.5 w-3.5" /></Mini>
      {lib && <Library controls={p.controls} onClose={() => setLib(false)} loadSlot={p.loadSlot} exportSave={p.exportSave} importSave={p.importSave} notice={p.notice} hasSel={!!st.sel} hasClip={!!st.clip} />}
      {open && <WorldSettings worlds={p.worlds} edges={p.edges} setEdges={p.setEdges} air={p.airMode} setAir={p.setAirMode} airNow={st.air} world={p.world} gfx={p.gfx} setGfx={p.setGfx} onClose={() => setOpen(false)} onApply={(w, h) => { p.applyWorld(w, h); setOpen(false); }} />}
    </div>
  );
}

/** Ton und Musik (zusätzlich zu den Knöpfen in der unteren Leiste) */
export function SoundSettings() {
  const [snd, setSnd] = useState(soundOn());
  const [mus, setMus] = useState(musicOn());
  const rows: [string, string, boolean, () => void][] = [
    ['Sound effects', 'Fire, water, sand, explosions', snd, () => { soundStart(); setSound(!snd); setSnd(!snd); }],
    ['Music', 'Calm background music', mus, () => { soundStart(); setMusic(!mus); setMus(!mus); }],
  ];
  return (
    <>
      <div className="mb-1 font-medium">Sound</div>
      <div className="mb-3 flex flex-col gap-1">
        {rows.map(([label, hint, on, toggle]) => (
          <button key={label} onClick={toggle} title={hint} className="flex items-center justify-between rounded px-1.5 py-1 text-left text-[11px] hover:bg-accent">
            <span>{label}<span className="ml-1 text-[10px] text-muted-foreground">{hint}</span></span>
            <span className={cn('ml-2 h-3.5 w-6 shrink-0 rounded-full p-0.5 transition-colors', on ? 'bg-primary' : 'bg-secondary')}>
              <span className={cn('block h-2.5 w-2.5 rounded-full bg-background transition-transform', on && 'translate-x-2.5')} />
            </span>
          </button>
        ))}
      </div>
    </>
  );
}

function WorldSettings({ worlds, edges, setEdges, world, gfx, setGfx, onClose, onApply, air, setAir, airNow }: { worlds: WorldsApi; edges: Edges; setEdges: (e: Partial<Edges>) => void; air: AirMode; setAir: (m: AirMode) => void; airNow?: 'gpu' | 'cpu' | 'off'; world: Size; gfx: GfxSettings; setGfx: (g: Partial<GfxSettings>) => void; onClose: () => void; onApply: (w: number, h: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const start = describeSize(world.w, world.h);
  const [fmt, setFmt] = useState(start.fmt);
  const [rows, setRows] = useState(world.h);
  const [cw, setCw] = useState(String(world.w));
  const [ch, setCh] = useState(String(world.h));
  const [confirm, setConfirm] = useState(false);
  const [tab, setTab] = useState<'graphics' | 'worlds' | 'world' | 'air' | 'physics'>('graphics');

  // Nach einem Import (neue Weltgröße) zeigt das Fenster sofort das erkannte Format und die Auflösung
  useEffect(() => {
    const d = describeSize(world.w, world.h);
    setFmt(d.fmt); setRows(world.h); setCw(String(world.w)); setCh(String(world.h)); setConfirm(false);
  }, [world.w, world.h]);

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      // Klick auf das Zahnrad selbst schaltet es um; nur Klicks außerhalb von Fenster und Leiste schließen
      if (ref.current && !ref.current.contains(e.target as Node) && !(e.target as Element).closest?.('[data-sidebar]')) onClose();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('pointerdown', onDown); window.removeEventListener('keydown', onKey); };
  }, [onClose]);

  const ratio = FORMATS.find((f) => f.id === fmt)?.ratio ?? 1;
  const raw: Size = fmt === CUSTOM ? { w: parseInt(cw, 10) || world.w, h: parseInt(ch, 10) || world.h } : sizeFor(ratio, rows);
  const target = clampSize(raw.w, raw.h);
  const clamped = target.w !== raw.w || target.h !== raw.h;
  const changed = target.w !== world.w || target.h !== world.h;
  const pixels = target.w * target.h;

  const chip = (active: boolean) => cn('rounded px-1.5 py-0.5 text-[11px] transition-colors',
    active ? 'bg-primary text-primary-foreground font-medium' : 'bg-secondary text-muted-foreground hover:text-foreground');

  return (
    <div ref={ref} className={cn('absolute bottom-1 right-full z-20 mr-1 max-h-[calc(100%-0.5rem)] overflow-y-auto rounded border border-border bg-popover p-2.5 text-xs text-popover-foreground shadow-lg', tab === 'physics' || tab === 'air' ? 'w-72' : 'w-64')}>
      <div className="mb-2 flex gap-1">
        {([['graphics', 'Graphics', 'Effects, night, screen shake'], ['worlds', 'Worlds', 'Manage and delete saved worlds'], ['world', 'World', 'Format and resolution'], ['air', 'Air', 'Air engine, pressure and wind'], ['physics', 'Physics', 'Physics sliders for testing']] as const).map(([id, label, hint]) => (
          <button key={id} onClick={() => setTab(id)} title={hint} className={cn(chip(tab === id), 'flex-1')}>{label}</button>
        ))}
      </div>
      {tab === 'worlds' && <Worlds api={worlds} />}
      {tab === 'physics' && <TuningPanel />}
      {tab === 'air' && <AirSettings air={air} setAir={setAir} airNow={airNow} />}
      {tab === 'graphics' && <>
      <div className="mb-1 font-medium">Graphics</div>
      <div className="mb-3 flex flex-col gap-1">
        {([
          ['fx', 'Effects', 'Glow, light, water, textures (V)'],
          ['night', 'Night', 'Only fire, lava and lamps light the world (N)'],
          ['shake', 'Screen shake', 'Short shake on explosions'],
        ] as const).map(([k, label, hint]) => (
          <button key={k} onClick={() => setGfx({ [k]: !gfx[k] })} title={hint}
            disabled={k !== 'fx' && !gfx.fx}
            className="flex items-center justify-between rounded px-1.5 py-1 text-left text-[11px] hover:bg-accent disabled:opacity-40">
            <span>{label}<span className="ml-1 text-[10px] text-muted-foreground">{hint}</span></span>
            <span className={cn('ml-2 h-3.5 w-6 shrink-0 rounded-full p-0.5 transition-colors', gfx[k] ? 'bg-primary' : 'bg-secondary')}>
              <span className={cn('block h-2.5 w-2.5 rounded-full bg-background transition-transform', gfx[k] && 'translate-x-2.5')} />
            </span>
          </button>
        ))}
      </div>
      <div className="mb-0.5 text-[10px] uppercase tracking-wide text-muted-foreground">Smooth shapes</div>
      <div className="mb-1 flex gap-1" title="Rounds pixel corners into curves and staircases into straight lines (graphics card only; larger image, a bit slower)">
        {['Off', 'Light'].map((label, k) => <button key={label} onClick={() => setGfx({ smooth: k })} className={chip((gfx.smooth ?? 0) === k)}>{label}</button>)}
      </div>
      <div className="mb-3 text-[10px] text-muted-foreground">Rounds pixel corners and staircases. Works best zoomed in.</div>
      <SoundSettings />
      </>}
      {tab === 'world' && <>
      <div className="mb-1 font-medium">World settings</div>
      <div className="mb-0.5 text-[10px] uppercase tracking-wide text-muted-foreground">Edges (closed = nothing leaves the world)</div>
      <div className="mb-2 flex flex-col gap-1">
        {([['floor', 'Floor'], ['walls', 'Side walls'], ['ceil', 'Ceiling']] as const).map(([k, label]) => (
          <div key={k} className="flex items-center gap-1">
            <span className="w-16 text-[11px]">{label}</span>
            <button onClick={() => setEdges({ [k]: false })} className={chip(!edges[k])}>Closed</button>
            <button onClick={() => setEdges({ [k]: true })} className={chip(edges[k])} title="Whatever moves across this edge leaves the world">Open</button>
          </div>
        ))}
      </div>
      <div className="mb-0.5 text-[10px] uppercase tracking-wide text-muted-foreground">Format</div>
      <div className="mb-2 flex flex-wrap gap-1">
        {FORMATS.map((f) => <button key={f.id} onClick={() => { setFmt(f.id); setConfirm(false); }} className={chip(fmt === f.id)}>{f.label}</button>)}
        <button onClick={() => { setFmt(CUSTOM); setCw(String(target.w)); setCh(String(target.h)); setConfirm(false); }} className={chip(fmt === CUSTOM)}>Custom</button>
      </div>
      {fmt === CUSTOM ? (
        <>
          <div className="mb-0.5 text-[10px] uppercase tracking-wide text-muted-foreground">Width × height (pixels)</div>
          <div className="mb-2 flex items-center gap-1">
            <input value={cw} onChange={(e) => { setCw(e.target.value.replace(/\D/g, '').slice(0, 4)); setConfirm(false); }} inputMode="numeric"
              className="h-6 w-16 rounded border border-border bg-background px-1 text-center font-mono text-[11px]" />
            <span className="text-muted-foreground">×</span>
            <input value={ch} onChange={(e) => { setCh(e.target.value.replace(/\D/g, '').slice(0, 4)); setConfirm(false); }} inputMode="numeric"
              className="h-6 w-16 rounded border border-border bg-background px-1 text-center font-mono text-[11px]" />
          </div>
        </>
      ) : (
        <>
          <div className="mb-0.5 text-[10px] uppercase tracking-wide text-muted-foreground">Resolution (rows)</div>
          <div className="mb-2 flex flex-wrap gap-1">
            {RESOLUTIONS.map((r) => <button key={r} onClick={() => { setRows(r); setConfirm(false); }} className={chip(rows === r)}>{r}</button>)}
          </div>
        </>
      )}
      <div className="mb-2 font-mono text-[11px] text-muted-foreground">
        {target.w} × {target.h} · {pixels.toLocaleString('en-US')} px
        {changed ? ' (new)' : ' (current)'}
      </div>
      {clamped && <div className="mb-2 text-[11px] text-muted-foreground">Limited to {MIN_SIDE}–{MAX_SIDE} per side and {(MAX_PIXELS / 1000).toFixed(0)}k pixels in total.</div>}
      {pixels > 200_000 && <div className="mb-2 text-[11px] text-muted-foreground">Large worlds simulate more slowly.</div>}
      {confirm ? (
        <div className="rounded border border-destructive/60 bg-destructive/10 p-2">
          <div className="mb-2 text-[11px]">The current world will be deleted. Export it first (E) if you want to keep it.</div>
          <div className="flex gap-1">
            <button onClick={() => setConfirm(false)} className="flex-1 rounded bg-secondary px-2 py-1 text-[11px] hover:bg-accent">Cancel</button>
            <button onClick={() => onApply(target.w, target.h)} className="flex-1 rounded bg-destructive px-2 py-1 text-[11px] font-medium text-destructive-foreground hover:opacity-90">Delete &amp; apply</button>
          </div>
        </div>
      ) : (
        <button disabled={!changed} onClick={() => setConfirm(true)}
          className="w-full rounded bg-primary px-2 py-1 text-[11px] font-medium text-primary-foreground disabled:opacity-40">Apply</button>
      )}
      <div className="mt-2 text-[10px] text-muted-foreground">Importing a save adjusts format and resolution automatically.</div>
      </>}
    </div>
  );
}

const AIR_MODES: { id: AirMode; label: string; hint: string }[] = [
  { id: 'auto', label: 'Automatic', hint: 'GPU air (Euler) when WebGPU works, otherwise CPU air. Recommended.' },
  { id: 'gpu', label: 'GPU air (Euler)', hint: 'Compressible flow solved on the graphics card: sharp shock waves, jets and eddies. Needs WebGPU.' },
  { id: 'cpu', label: 'CPU air (classic)', hint: 'Original solver on the processor. Works everywhere, softer waves, uses more CPU.' },
  { id: 'off', label: 'Pressure & wind off', hint: 'No pressure, no wind, no shock waves, no pressure damage. Only the air temperature still evens out. Fastest.' },
];

/** Einstellungen → Air: Luftart wählen (bleibt im Browser gespeichert) */
function AirSettings({ air, setAir, airNow }: { air: AirMode; setAir: (m: AirMode) => void; airNow?: 'gpu' | 'cpu' | 'off' }) {
  const names = { gpu: 'GPU air (Euler)', cpu: 'CPU air', off: 'Pressure and wind off' } as const;
  return (
    <div>
      <div className="mb-1 font-medium">Air engine</div>
      <div className="mb-2 flex flex-col gap-1">
        {AIR_MODES.map((m) => (
          <button key={m.id} onClick={() => setAir(m.id)} className={cn('rounded border px-2 py-1 text-left transition-colors', air === m.id ? 'border-primary bg-primary/10' : 'border-border hover:bg-accent')}>
            <div className="flex items-center gap-1.5 text-[11px] font-medium">
              <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full border', air === m.id ? 'border-primary bg-primary' : 'border-muted-foreground')} />{m.label}
            </div>
            <div className="mt-0.5 pl-4 text-[10px] text-muted-foreground">{m.hint}</div>
          </button>
        ))}
      </div>
      {airNow && <div className="text-[11px] text-muted-foreground">Running now: <span className="font-medium text-foreground">{names[airNow]}</span>{air === 'gpu' && airNow === 'cpu' ? ' (GPU air is not available or was interrupted)' : ''}</div>}
      <div className="mt-2 text-[10px] text-muted-foreground">The sliders for heat expansion, vortices, wall bounce and more are under “Physics”. Switching keeps the world; the air starts from its current state.</div>
    </div>
  );
}
