import { useReducer } from 'react';
import { RotateCcw } from 'lucide-react';
import { cn } from '@project/components/lib/utils';
import { TUNE, TuneParam, getTune, isChanged, resetTune, setTune } from '../sim/tuning';

const GROUPS = [...new Set(TUNE.map((p) => p.group))];
const fmt = (p: TuneParam, v: number) => (p.step >= 1 ? String(v) : v.toFixed(p.step < 0.001 ? 4 : p.step < 0.01 ? 3 : 2));

/** Physik-Regler im Zahnrad-Menü: wirken sofort auf die laufende Simulation, werden im Browser gespeichert */
export default function TuningPanel() {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const changed = TUNE.filter(isChanged).length;
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[10px] text-muted-foreground">Changes apply instantly and are saved in this browser.</span>
        <button onClick={() => { resetTune(); redraw(); }} disabled={!changed} title="Reset all sliders to their defaults"
          className="ml-2 shrink-0 rounded bg-secondary px-1.5 py-0.5 text-[10px] hover:bg-accent disabled:opacity-40">Reset all{changed ? ` (${changed})` : ''}</button>
      </div>
      {GROUPS.map((g) => (
        <div key={g} className="mb-2">
          <div className="mb-0.5 text-[10px] uppercase tracking-wide text-muted-foreground">{g}</div>
          {TUNE.filter((p) => p.group === g).map((p) => {
            const v = getTune(p), ch = isChanged(p);
            return (
              <div key={p.id} title={p.hint} className="mb-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className={cn(ch && 'font-medium text-primary')}>{p.label}</span>
                  <span className="flex items-center gap-1 font-mono text-[10px] text-muted-foreground">
                    {fmt(p, v)}
                    <button onClick={() => { resetTune(p); redraw(); }} disabled={!ch} title={`Reset to ${fmt(p, p.def)}`}
                      className="rounded p-0.5 hover:bg-accent hover:text-foreground disabled:opacity-0"><RotateCcw className="h-2.5 w-2.5" /></button>
                  </span>
                </div>
                <input type="range" min={p.min} max={p.max} step={p.step} value={v} aria-label={p.label}
                  onChange={(e) => { setTune(p, Number(e.target.value)); redraw(); }}
                  className="h-3 w-full cursor-pointer accent-primary" />
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
