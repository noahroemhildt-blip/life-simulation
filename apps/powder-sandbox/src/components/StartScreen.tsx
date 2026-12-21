import { useState } from 'react';
import { Mode, Profile, rankName } from '../game/progress';
import { MISSIONS } from '../game/missions';

/** Startbildschirm: Profil wählen oder anlegen, dann Kampagne oder Sandbox */
export default function StartScreen({ profiles, onPlay, onCreate, onDelete }: {
  profiles: Profile[];
  onPlay: (id: string, mode: Mode) => void;
  onCreate: (name: string) => string;
  onDelete: (id: string) => void;
}) {
  const [sel, setSel] = useState<string>(profiles[0]?.id ?? '');
  const [name, setName] = useState('');
  const cur = profiles.find((p) => p.id === sel) ?? null;
  const create = () => { if (!name.trim()) return; const id = onCreate(name); setSel(id); setName(''); };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-background/95 p-4">
      <div className="cs-pop w-full max-w-md rounded-xl border border-border bg-card p-5 shadow-2xl">
        <h1 className="text-2xl font-bold tracking-tight">Cellsibar</h1>
        <p className="mb-4 text-xs text-muted-foreground">A physics sandbox. Learn it in the campaign, or just play.</p>

        <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Player</div>
        <div className="mb-2 flex max-h-32 flex-col gap-1 overflow-y-auto">
          {profiles.length === 0 && <div className="text-xs text-muted-foreground">No player yet – create one below.</div>}
          {profiles.map((p) => (
            <div key={p.id} className={`flex items-center gap-2 rounded border px-2 py-1 text-sm ${sel === p.id ? 'border-primary bg-primary/10' : 'border-border'}`}>
              <button onClick={() => setSel(p.id)} className="flex-1 text-left">
                <span className="font-medium">{p.name}</span>
                <span className="ml-2 text-[11px] text-muted-foreground">{rankName(p.progress)} · {p.progress.done.length}/{MISSIONS.length} missions</span>
              </button>
              <button title="Delete player" onClick={() => { if (confirm(`Delete player "${p.name}" and all progress?`)) { onDelete(p.id); if (sel === p.id) setSel(''); } }} className="px-1 text-muted-foreground hover:text-destructive">✕</button>
            </div>
          ))}
        </div>
        <div className="mb-4 flex gap-1">
          <input value={name} onChange={(e) => setName(e.target.value.slice(0, 24))} onKeyDown={(e) => { if (e.key === 'Enter') create(); }} placeholder="New player name" className="h-8 flex-1 rounded border border-border bg-background px-2 text-sm" />
          <button onClick={create} disabled={!name.trim()} className="rounded bg-secondary px-3 text-sm hover:bg-accent disabled:opacity-40">Create</button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button disabled={!cur} onClick={() => cur && onPlay(cur.id, 'campaign')} className="rounded-lg bg-primary px-3 py-3 text-left text-primary-foreground disabled:opacity-40">
            <div className="font-semibold">Campaign</div>
            <div className="text-[11px] opacity-90">Tutorial, missions, unlock materials</div>
          </button>
          <button disabled={!cur} onClick={() => cur && onPlay(cur.id, 'sandbox')} className="rounded-lg border border-border bg-secondary px-3 py-3 text-left disabled:opacity-40">
            <div className="font-semibold">Sandbox</div>
            <div className="text-[11px] text-muted-foreground">Everything unlocked</div>
          </button>
        </div>
        <p className="mt-3 text-[10px] leading-snug text-muted-foreground">Players and progress are saved in this browser only (no account, no cloud). Sandbox never changes your campaign progress.</p>
      </div>
    </div>
  );
}
