import { useState } from 'react';
import { Mission } from '../game/missions';
import { CondInfo } from '../game/runner';

/** Kleine Karte mit der aktuellen Aufgabe (Tutorial-Begleiter); Fortschrittsbalken kommen aus der Weltmessung */
export default function ObjectiveCard({ mission, parts, onOpen }: { mission: Mission | null; parts: CondInfo[]; onOpen: () => void }) {
  const [hint, setHint] = useState(true);
  if (!mission) return (
    <div className="pointer-events-auto fixed left-2 top-8 z-20 w-60 rounded-lg border border-border bg-card/95 p-2 text-xs shadow-lg">
      <div className="font-semibold">All missions done 🎉</div>
      <button onClick={onOpen} className="mt-1 text-primary underline">Open mission book</button>
    </div>
  );
  return (
    <div className="pointer-events-auto fixed left-2 top-8 z-20 w-64 rounded-lg border border-border bg-card/95 p-2 text-xs shadow-lg">
      <div className="flex items-center gap-1">
        <span className="flex-1 font-semibold">{mission.title}</span>
        <button onClick={() => setHint((h) => !h)} title="Show / hide hint" className="rounded bg-secondary px-1.5 text-[11px] hover:bg-accent">{hint ? '–' : '?'}</button>
        <button onClick={onOpen} title="Mission book and research" className="rounded bg-secondary px-1.5 text-[11px] hover:bg-accent">☰</button>
      </div>
      <div className="mb-1">{mission.goal}</div>
      {hint && <div className="mb-1 text-[11px] text-muted-foreground">{mission.hint}</div>}
      {parts.map((p, i) => (
        <div key={i} className="mb-0.5">
          <div className="flex justify-between text-[10px] text-muted-foreground"><span>{p.label}</span><span>{p.goal > 1 ? `${p.cur}/${p.goal}` : p.done ? '✓' : '–'}</span></div>
          <div className="h-1 overflow-hidden rounded bg-secondary"><div className={`h-full ${p.done ? 'bg-green-500' : 'bg-primary'}`} style={{ width: `${Math.round((p.cur / p.goal) * 100)}%` }} /></div>
        </div>
      ))}
      <div className="mt-1 text-[10px] text-muted-foreground">Reward: +{mission.rp} RP{mission.unlock.length ? ` · new materials: ${mission.unlock.join(', ')}` : ''}</div>
    </div>
  );
}
