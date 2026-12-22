import { useState } from 'react';
import { cn } from '@project/components/lib/utils';

export interface WorldsApi {
  list: { id: string; name: string }[]; cur: string;
  switchTo: (id: string) => void; create: () => void; rename: (id: string, name: string) => void; remove: (id: string) => void;
  /** Aktuelle Welt leeren und ihren Autosave löschen */
  wipe: () => void;
}

/** Einstellungen → Worlds: mehrere Spielstände verwalten (jede Welt speichert sich selbst), aktuellen Stand löschen */
export default function Worlds({ api }: { api: WorldsApi }) {
  const [armed, setArmed] = useState('');
  const arm = (k: string, fn: () => void) => { if (armed === k) { setArmed(''); fn(); } else { setArmed(k); window.setTimeout(() => setArmed((a) => (a === k ? '' : a)), 3000); } };
  const btn = 'rounded bg-secondary px-1.5 py-0.5 text-[10px] hover:bg-accent';
  const warn = 'rounded bg-destructive px-1.5 py-0.5 text-[10px] text-destructive-foreground';
  return (
    <>
      <div className="mb-1 font-medium">Worlds</div>
      <p className="mb-2 text-[11px] text-muted-foreground">Every world saves itself automatically in this browser. Switch between worlds, rename or delete them. Named snapshots and files are in the folder button (Library).</p>
      <div className="mb-2 flex flex-col gap-1">
        {api.list.map((w) => (
          <div key={w.id} className={cn('flex items-center gap-1 rounded border px-1.5 py-1', w.id === api.cur ? 'border-primary' : 'border-border')}>
            <div className="min-w-0 flex-1 truncate text-[11px] font-medium" title={w.name}>{w.name}{w.id === api.cur ? ' · open' : ''}</div>
            {w.id !== api.cur && <button className={btn} onClick={() => api.switchTo(w.id)} title="Save this world and open the other one">Open</button>}
            <button className={btn} onClick={() => { const n = window.prompt('Name of the world', w.name); if (n) api.rename(w.id, n); }}>Rename</button>
            <button className={armed === `d:${w.id}` ? warn : btn} onClick={() => arm(`d:${w.id}`, () => api.remove(w.id))} title="Delete this world and its autosave">{armed === `d:${w.id}` ? 'Sure?' : 'Delete'}</button>
          </div>
        ))}
      </div>
      <div className="flex gap-1">
        <button className={cn(btn, 'flex-1 py-1')} onClick={api.create} title="Save this world and start a new empty one">New world</button>
        <button className={cn(armed === 'wipe' ? warn : btn, 'flex-1 py-1')} onClick={() => arm('wipe', api.wipe)} title="Empty the open world and delete its saved state">{armed === 'wipe' ? 'Sure? Clear it' : 'Delete current save'}</button>
      </div>
    </>
  );
}
