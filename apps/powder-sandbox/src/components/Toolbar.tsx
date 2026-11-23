import { Brush, Circle, Download, Minus, Mountain, Pause, Play, SkipForward, Trash2, Upload, ZoomIn } from 'lucide-react';
import { Tool } from './SimCanvas';
import { cn } from '@project/components/lib/utils';
import { CATEGORIES, Category, ELEMENTS, COMMONNESS } from '../sim/elements';
import { View } from '../sim/engine';
import { LOGIC_KINDS, Rule } from '../sim/logic';
import LogicPanel from './LogicPanel';

const VIEWS: { id: View; label: string }[] = [
  { id: 'normal', label: 'N' },
  { id: 'heat', label: 'H' },
  { id: 'pressure', label: 'P' },
];

interface Props {
  tool: Tool; setTool: (t: Tool) => void; resetZoom: () => void;
  tab: Category; setTab: (c: Category) => void;
  selected: string; setSelected: (k: string) => void;
  logicCfg: Record<string, Rule>; setLogicCfg: (kind: string, r: Rule) => void;
  size: number; setSize: (n: number) => void;
  paused: boolean; togglePause: () => void;
  step: () => void; clear: () => void; exportSave: () => void; importSave: () => void;
  view: View; setView: (v: View) => void;
  seed: string; setSeed: (s: string) => void; generate: () => void;
}

const textOn = ([r, g, b]: number[]) => (r * 0.299 + g * 0.587 + b * 0.114 > 140 ? '#111' : '#fff');

export default function Toolbar(p: Props) {
  const items = ELEMENTS.filter((e) => e.cat === p.tab && !e.hidden).sort((a, b) => (COMMONNESS[a.key] ?? 999) - (COMMONNESS[b.key] ?? 999));
  return (
    <div className="bg-card select-none">
      <div className="flex items-center gap-1 overflow-x-auto px-1.5 pt-1">
        {CATEGORIES.map((c) => (
          <button key={c.id} onClick={() => p.setTab(c.id)}
            className={cn('whitespace-nowrap rounded px-2.5 py-0.5 text-xs transition-colors',
              p.tab === c.id ? 'bg-primary text-primary-foreground font-medium' : 'text-muted-foreground hover:text-foreground')}>
            {c.label}
          </button>
        ))}
        <div className="ml-auto flex shrink-0 items-center gap-1">
          <Mini title="Brush (B)" onClick={() => p.setTool('brush')} active={p.tool === 'brush'}><Brush className="h-3.5 w-3.5" /></Mini>
          <Mini title="Line (L): drag from start to end · right button erases" onClick={() => p.setTool('line')} active={p.tool === 'line'}><Minus className="h-3.5 w-3.5 -rotate-45" /></Mini>
          <Mini title="Circle (O): drag from centre to edge · Shift = filled · right button erases" onClick={() => p.setTool('circle')} active={p.tool === 'circle'}><Circle className="h-3.5 w-3.5" /></Mini>
          <Mini title="Magnifier (Z): click zooms in, right click zooms out, drag pans, wheel zooms · click this button again or press 0 = reset" onClick={() => (p.tool === 'zoom' ? p.resetZoom() : p.setTool('zoom'))} active={p.tool === 'zoom'}><ZoomIn className="h-3.5 w-3.5" /></Mini>
          <Mini title="Pause (Space)" onClick={p.togglePause} active={p.paused}>
            {p.paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
          </Mini>
          <Mini title="Single step (F)" onClick={p.step}><SkipForward className="h-3.5 w-3.5" /></Mini>
          <Mini title="Clear (C)" onClick={p.clear}><Trash2 className="h-3.5 w-3.5" /></Mini>
          <Mini title="Export save (E) – pauses the simulation" onClick={p.exportSave}><Download className="h-3.5 w-3.5" /></Mini>
          <Mini title="Import save (I)" onClick={p.importSave}><Upload className="h-3.5 w-3.5" /></Mini>
          <input value={p.seed} onChange={(e) => p.setSeed(e.target.value.replace(/\D/g, '').slice(0, 9))} placeholder="seed" title="World seed (empty = random)"
            className="h-6 w-16 rounded border border-border bg-background px-1 font-mono text-[10px] text-foreground placeholder:text-muted-foreground/60" />
          <Mini title="Generate world from seed (G): caves, earth layers, surface, water – replaces everything" onClick={p.generate}><Mountain className="h-3.5 w-3.5" /></Mini>
          <Mini title="Smaller brush ([)" onClick={() => p.setSize(p.size - 1)}>−</Mini>
          <span className="w-6 text-center font-mono text-[10px] text-muted-foreground">{p.size}</span>
          <Mini title="Larger brush (])" onClick={() => p.setSize(p.size + 1)}>+</Mini>
          {VIEWS.map((v, i) => (
            <Mini key={v.id} title={['Normal', 'Heat', 'Pressure'][i] + ` (${i + 1})`} onClick={() => p.setView(v.id)} active={p.view === v.id}>
              <span className="font-mono text-[10px]">{v.label}</span>
            </Mini>
          ))}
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

function Mini({ children, onClick, title, active }: { children: React.ReactNode; onClick: () => void; title: string; active?: boolean }) {
  return (
    <button onClick={onClick} title={title}
      className={cn('flex h-6 w-6 items-center justify-center rounded text-xs transition-colors',
        active ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground hover:bg-accent')}>
      {children}
    </button>
  );
}
