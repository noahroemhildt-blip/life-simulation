/** City Destroy – Leiste unten im Stil der Sandbox: nur Waffen, Sichtfilter und (rechts unten) das Zahnrad. */
import { useState } from 'react';
import { Lock, Settings } from 'lucide-react';
import { cn } from '@project/components/lib/utils';
import Mini from '../components/Mini';
import { CATEGORIES, WEAPONS } from './weapons';
import { PLANES, type PlaneKind } from './flight';

export type CityView = 'normal' | 'heat' | 'pressure' | 'flow';
const VIEWS: { id: CityView; label: string; title: string }[] = [
  { id: 'normal', label: 'N', title: 'Normal' },
  { id: 'heat', label: 'H', title: 'Heat' },
  { id: 'pressure', label: 'P', title: 'Pressure' },
  { id: 'flow', label: 'W', title: 'Wind: lines follow the airflow' },
];

interface Props {
  weapon: number; points: number; owned: number[]; press: (k: number) => void;
  view: CityView; setView: (v: CityView) => void;
  settingsOpen: boolean; toggleSettings: () => void;
  planes: PlaneKind[]; fly: (k: PlaneKind) => void;
}

export default function CityToolbar(p: Props) {
  const [tab, setTab] = useState(WEAPONS[p.weapon].cat);
  const cur = WEAPONS[p.weapon];
  return (
    <div className="shrink-0 select-none bg-card text-foreground">
      <div className="flex items-center gap-1 overflow-x-auto px-1.5 pt-1">
        {CATEGORIES.map((c, k) => (
          <button key={c} onClick={() => setTab(k)} className={cn('cs-press whitespace-nowrap rounded px-2.5 py-0.5 text-xs', tab === k ? 'bg-primary font-medium text-primary-foreground' : 'text-muted-foreground hover:text-foreground')}>{c}</button>
        ))}
        <button onClick={() => setTab(CATEGORIES.length)} className={cn('cs-press whitespace-nowrap rounded px-2.5 py-0.5 text-xs', tab === CATEGORIES.length ? 'bg-primary font-medium text-primary-foreground' : 'text-muted-foreground hover:text-foreground')}>Aircraft</button>
        <div className="ml-auto flex shrink-0 items-center gap-1">
          <span className="mr-1 text-[10px] uppercase tracking-wide text-muted-foreground">View</span>
          {VIEWS.map((v) => <Mini key={v.id} title={v.title} active={p.view === v.id} onClick={() => p.setView(v.id)}><span className="font-mono text-[10px]">{v.label}</span></Mini>)}
        </div>
      </div>
      <div className="flex gap-1 overflow-x-auto px-1.5 py-1">
        {tab === CATEGORIES.length && PLANES.map((a) => {
          const own = p.planes.includes(a.kind), can = p.points >= a.price;
          return (
            <button key={a.kind} onClick={() => p.fly(a.kind)} title={a.desc} style={{ background: a.color }}
              className={cn('cs-press flex shrink-0 items-center gap-1.5 rounded px-2.5 py-1 font-mono text-[11px] font-bold text-black hover:scale-105', !own && !can && 'opacity-35 grayscale')}>
              {!own && <Lock className="h-3 w-3" />}
              {own ? `Fly ${a.name}` : <>{a.name} <span className="font-normal">{a.price.toLocaleString('en-US')}</span></>}
            </button>
          );
        })}
        {WEAPONS.map((w, k) => {
          if (w.cat !== tab) return null;
          const own = p.owned.includes(k), can = p.points >= w.price;
          return (
            <button key={w.name} onClick={() => p.press(k)} title={w.desc} style={{ background: w.color }}
              className={cn('cs-press flex shrink-0 items-center gap-1.5 rounded px-2.5 py-1 font-mono text-[11px] font-bold text-black hover:scale-105',
                p.weapon === k ? 'scale-105 ring-2 ring-foreground' : 'opacity-85', !own && !can && 'opacity-35 grayscale')}>
              {!own && <Lock className="h-3 w-3" />}
              {w.name}
              {!own && <span className="font-normal">{w.price.toLocaleString('en-US')}</span>}
            </button>
          );
        })}
      </div>
      <div className="flex items-center gap-2 border-t border-border px-2 py-1 text-[11px]">
        <span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: cur.color }} />
        <span className="shrink-0 font-medium">{cur.name}</span>
        <span className="min-w-0 truncate text-muted-foreground">{cur.desc}</span>
        <span className="hidden shrink-0 font-mono text-[10px] text-muted-foreground sm:inline">radius {cur.r} m · pressure {cur.p}</span>
        <div className="ml-auto shrink-0" data-gear>
          <Mini title="Settings" active={p.settingsOpen} onClick={p.toggleSettings}><Settings className="h-3.5 w-3.5" /></Mini>
        </div>
      </div>
    </div>
  );
}
