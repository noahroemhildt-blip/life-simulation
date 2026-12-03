import { useEffect, useRef, useState } from 'react';
import { Atom, Download, Moon, Pause, Play, SkipForward, Sparkles, Sun, Upload, Vibrate, ZoomIn } from 'lucide-react';
import { GfxSettings, Tool, ViewMode } from './SimCanvas';
import { cn } from '@project/components/lib/utils';
import { CATEGORIES, Category, ELEMENTS, COMMONNESS } from '../sim/elements';
import { LOGIC_KINDS, Rule } from '../sim/logic';
import LogicPanel from './LogicPanel';
import Mini from './Mini';
import PeriodicTable from './PeriodicTable';

const VIEWS: { id: ViewMode; label: string; title: string }[] = [
  { id: 'normal', label: 'N', title: 'Normal' },
  { id: 'heat', label: 'H', title: 'Heat' },
  { id: 'pressure', label: 'P', title: 'Pressure' },
  { id: 'flow', label: 'W', title: 'Wind / air flow' },
];

interface Props {
  tool: Tool; setTool: (t: Tool) => void; resetZoom: () => void;
  tab: Category; setTab: (c: Category) => void;
  selected: string; setSelected: (k: string) => void;
  logicCfg: Record<string, Rule>; setLogicCfg: (kind: string, r: Rule) => void;
  size: number; setSize: (n: number) => void;
  paused: boolean; togglePause: () => void;
  step: () => void; exportSave: () => void; importSave: () => void;
  view: ViewMode; setView: (v: ViewMode) => void;
  gfx: GfxSettings; setGfx: (g: Partial<GfxSettings>) => void;
}

const textOn = ([r, g, b]: number[]) => (r * 0.299 + g * 0.587 + b * 0.114 > 140 ? '#111' : '#fff');

export default function Toolbar(p: Props) {
  const [tableOpen, setTableOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  // Periodensystem schließt mit Esc und beim Klick daneben
  useEffect(() => {
    if (!tableOpen) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setTableOpen(false); };
    const down = (e: MouseEvent) => { if (root.current && !root.current.contains(e.target as Node)) setTableOpen(false); };
    window.addEventListener('keydown', key); window.addEventListener('mousedown', down);
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('mousedown', down); };
  }, [tableOpen]);
  const items = ELEMENTS.filter((e) => e.cat === p.tab && !e.hidden).sort((a, b) => (COMMONNESS[a.key] ?? 999) - (COMMONNESS[b.key] ?? 999));
  return (
    <div ref={root} className="relative bg-card select-none">
      {tableOpen && (
        <div className="absolute bottom-full left-0 z-30 max-h-[70vh] w-screen max-w-[820px] overflow-y-auto border border-b-0 bg-card shadow-lg">
          <PeriodicTable selected={p.selected} setSelected={(k) => { p.setSelected(k); setTableOpen(false); }} />
        </div>
      )}
      <div className="flex items-center gap-1 overflow-x-auto px-1.5 pt-1">
        <Mini title="Periodic table – all 118 elements (Esc closes)" onClick={() => setTableOpen((o) => !o)} active={tableOpen}><Atom className="h-3.5 w-3.5" /></Mini>
        {CATEGORIES.map((c) => (
          <button key={c.id} onClick={() => p.setTab(c.id)}
            className={cn('whitespace-nowrap rounded px-2.5 py-0.5 text-xs transition-colors',
              p.tab === c.id ? 'bg-primary text-primary-foreground font-medium' : 'text-muted-foreground hover:text-foreground')}>
            {c.label}
          </button>
        ))}
        <div className="ml-auto flex shrink-0 items-center gap-1">
          <Mini title="Magnifier (Z): click zooms in, right click zooms out, drag pans, wheel zooms · click this button again or press 0 = reset" onClick={() => (p.tool === 'zoom' ? p.resetZoom() : p.setTool('zoom'))} active={p.tool === 'zoom'}><ZoomIn className="h-3.5 w-3.5" /></Mini>
          <Mini title="Pause (Space)" onClick={p.togglePause} active={p.paused}>
            {p.paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
          </Mini>
          <Mini title="Single step (F)" onClick={p.step}><SkipForward className="h-3.5 w-3.5" /></Mini>
          <Mini title="Export save (E) – pauses the simulation" onClick={p.exportSave}><Download className="h-3.5 w-3.5" /></Mini>
          <Mini title="Import save (I)" onClick={p.importSave}><Upload className="h-3.5 w-3.5" /></Mini>
          <Mini title="Smaller brush ([)" onClick={() => p.setSize(p.size - 1)}>−</Mini>
          <span className="w-6 text-center font-mono text-[10px] text-muted-foreground">{p.size}</span>
          <Mini title="Larger brush (])" onClick={() => p.setSize(p.size + 1)}>+</Mini>
          {VIEWS.map((v, i) => (
            <Mini key={v.id} title={`${v.title} (${i + 1})`} onClick={() => p.setView(v.id)} active={p.view === v.id}>
              <span className="font-mono text-[10px]">{v.label}</span>
            </Mini>
          ))}
          <Mini title="Graphics effects: bloom, light, water, heat haze (V)" onClick={() => p.setGfx({ fx: !p.gfx.fx })} active={p.gfx.fx}><Sparkles className="h-3.5 w-3.5" /></Mini>
          <Mini title={`${p.gfx.night ? 'Night' : 'Day'} – toggle (N): at night only fire, lava and lamps light the world`} onClick={() => p.setGfx({ night: !p.gfx.night })} active={p.gfx.night}>
            {p.gfx.night ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
          </Mini>
          <Mini title="Screen shake on explosions" onClick={() => p.setGfx({ shake: !p.gfx.shake })} active={p.gfx.shake}><Vibrate className="h-3.5 w-3.5" /></Mini>
        </div>
      </div>
      <div className="flex flex-wrap gap-1 px-1.5 py-1">
        {items.map((e) => (
          <button key={e.key} onClick={() => p.setSelected(e.key)} title={`${e.name} – ${e.desc}`}
            style={{ background: `rgb(${e.color.join(',')})`, color: textOn(e.color) }}
            className={cn('rounded px-2 py-1 font-mono text-[11px] font-bold transition-transform hover:scale-105',
              p.selected === e.key ? 'ring-2 ring-foreground scale-105' : 'opacity-85')}>
            {e.key}
          </button>
        ))}
        {p.tab === 'tools' && (
          <button onClick={() => p.setSize(1)} title="1-pixel brush"
            className={cn('rounded bg-foreground px-2 py-1 font-mono text-[11px] font-bold text-background', p.size === 1 && 'ring-2 ring-primary')}>
            1PX
          </button>
        )}
      </div>
      {(LOGIC_KINDS as string[]).includes(p.selected) && (
        <LogicPanel kind={p.selected} rule={p.logicCfg[p.selected]} onChange={(r) => p.setLogicCfg(p.selected, r)} />
      )}
    </div>
  );
}
