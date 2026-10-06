import { Pause, Play, SkipForward, Trash2, Dot } from 'lucide-react';
import { Slider } from '@project/components/ui/slider';
import { cn } from '@project/components/lib/utils';
import { CATEGORIES, Category, ELEMENTS } from '../sim/elements';
import { View } from '../sim/engine';

const VIEWS: { id: View; label: string }[] = [
  { id: 'normal', label: 'Normal' },
  { id: 'heat', label: 'Wärme' },
  { id: 'pressure', label: 'Druck' },
];

interface Props {
  tab: Category; setTab: (c: Category) => void;
  selected: string; setSelected: (k: string) => void;
  size: number; setSize: (n: number) => void;
  paused: boolean; togglePause: () => void;
  step: () => void; clear: () => void;
  view: View; setView: (v: View) => void;
}

export default function Toolbar(p: Props) {
  const items = ELEMENTS.filter((e) => e.cat === p.tab && !e.hidden);
  const sel = ELEMENTS.find((e) => e.key === p.selected);
  return (
    <div className="border-t border-border bg-card select-none">
      <div className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
        <IconBtn title="Pause (Leertaste)" onClick={p.togglePause} active={p.paused}>
          {p.paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
        </IconBtn>
        <IconBtn title="Ein Schritt (F)" onClick={p.step}><SkipForward className="h-4 w-4" /></IconBtn>
        <IconBtn title="Fläche leeren (C)" onClick={p.clear}><Trash2 className="h-4 w-4" /></IconBtn>
        <div className="mx-2 flex items-center gap-3">
          <span className="text-muted-foreground">Pinsel</span>
          <Slider className="w-28" min={1} max={30} step={1} value={[p.size]} onValueChange={(v) => p.setSize(v[0])} />
          <span className="w-12 font-mono text-xs">{p.size} px</span>
        </div>
        <span className="hidden md:block truncate text-xs text-muted-foreground">
          <span className="font-mono text-primary">{sel?.key}</span> · {sel?.desc}
        </span>
        <div className="ml-auto flex rounded-md border border-border p-0.5">
          {VIEWS.map((v, i) => (
            <button key={v.id} onClick={() => p.setView(v.id)} title={`Taste ${i + 1}`}
              className={cn('rounded px-3 py-1 text-xs transition-colors', p.view === v.id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')}>
              {v.label}
            </button>
          ))}
        </div>
      </div>
      <div className="flex min-h-[44px] flex-wrap gap-1.5 px-3 pb-2">
        {items.map((e) => (
          <button key={e.key} onClick={() => p.setSelected(e.key)} title={`${e.name} – ${e.desc}`}
            className={cn('group flex items-center gap-2 rounded border px-2.5 py-1.5 font-mono text-xs font-medium transition-all',
              p.selected === e.key ? 'border-primary bg-primary/15 text-foreground' : 'border-border bg-muted/50 text-muted-foreground hover:text-foreground hover:border-muted-foreground/40')}>
            <span className="h-3 w-3 rounded-sm" style={{ background: `rgb(${e.color.join(',')})` }} />
            {e.key}
          </button>
        ))}
        {p.tab === 'tools' && (
          <button onClick={() => p.setSize(1)} title="Pinselgröße auf 1 Pixel setzen"
            className={cn('flex items-center gap-1 rounded border px-2.5 py-1.5 font-mono text-xs font-medium',
              p.size === 1 ? 'border-primary bg-primary/15' : 'border-border bg-muted/50 text-muted-foreground hover:text-foreground')}>
            <Dot className="h-3 w-3" /> 1PX
          </button>
        )}
      </div>
      <div className="flex overflow-x-auto border-t border-border px-2">
        {CATEGORIES.map((c) => (
          <button key={c.id} onClick={() => p.setTab(c.id)}
            className={cn('whitespace-nowrap border-t-2 px-4 py-2 text-sm transition-colors',
              p.tab === c.id ? 'border-primary font-medium text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')}>
            {c.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function IconBtn({ children, onClick, title, active }: { children: React.ReactNode; onClick: () => void; title: string; active?: boolean }) {
  return (
    <button onClick={onClick} title={title}
      className={cn('flex h-8 w-8 items-center justify-center rounded-md border transition-colors',
        active ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-muted-foreground hover:text-foreground hover:bg-accent')}>
      {children}
    </button>
  );
}
