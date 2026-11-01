import { Pause, Play, SkipForward, Trash2 } from 'lucide-react';
import { cn } from '@project/components/lib/utils';
import { CATEGORIES, Category, ELEMENTS, COMMONNESS } from '../sim/elements';
import { View } from '../sim/engine';

const VIEWS: { id: View; label: string }[] = [
  { id: 'normal', label: 'N' },
  { id: 'heat', label: 'W' },
  { id: 'pressure', label: 'D' },
];

interface Props {
  tab: Category; setTab: (c: Category) => void;
  selected: string; setSelected: (k: string) => void;
  size: number; setSize: (n: number) => void;
  paused: boolean; togglePause: () => void;
  step: () => void; clear: () => void;
  view: View; setView: (v: View) => void;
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
          <Mini title="Pause (Leertaste)" onClick={p.togglePause} active={p.paused}>
            {p.paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
          </Mini>
          <Mini title="Ein Schritt (F)" onClick={p.step}><SkipForward className="h-3.5 w-3.5" /></Mini>
          <Mini title="Leeren (C)" onClick={p.clear}><Trash2 className="h-3.5 w-3.5" /></Mini>
          <Mini title="Pinsel kleiner ([)" onClick={() => p.setSize(p.size - 1)}>−</Mini>
          <span className="w-6 text-center font-mono text-[10px] text-muted-foreground">{p.size}</span>
          <Mini title="Pinsel größer (])" onClick={() => p.setSize(p.size + 1)}>+</Mini>
          {VIEWS.map((v, i) => (
            <Mini key={v.id} title={['Normal', 'Wärme', 'Druck'][i] + ` (${i + 1})`} onClick={() => p.setView(v.id)} active={p.view === v.id}>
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
          <button onClick={() => p.setSize(1)} title="1-Pixel-Pinsel"
            className={cn('rounded bg-foreground px-2 py-1 font-mono text-[11px] font-bold text-background', p.size === 1 && 'ring-2 ring-primary')}>
            1PX
          </button>
        )}
      </div>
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
