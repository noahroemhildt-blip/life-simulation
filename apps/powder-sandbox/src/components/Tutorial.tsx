import { useEffect, useRef, useState } from 'react';
import { Ctx, STEPS } from '../game/tutorial';

const KEY = 'cellsibar.tutorial';
/** Gespeicherter Stand: Schritt-Nummer, 'done' (fertig) oder 'skip' (übersprungen) */
export const loadTutorial = (): number | 'off' => {
  try { const v = localStorage.getItem(KEY); if (v === 'done' || v === 'skip') return 'off'; const n = parseInt(v || '0', 10); return Number.isFinite(n) && n >= 0 && n < STEPS.length ? n : 0; } catch { return 0; }
};
const save = (v: number | 'done' | 'skip') => { try { localStorage.setItem(KEY, String(v)); } catch { /* ignore */ } };

/** Kurze Karte oben links: ein Schritt nach dem anderen, der Fortschritt kommt aus der Weltmessung (Teile gelten der Reihe nach und bleiben erledigt) */
export default function Tutorial({ step, setStep, ctx, notice, setHl }: { step: number; setStep: (s: number | 'off') => void; ctx: Ctx; notice: (m: string) => void; setHl: (h: string[]) => void }) {
  const [latched, setLatched] = useState(0); // so viele Teile des aktuellen Schritts sind schon erledigt
  const stepRef = useRef(step);
  const s = STEPS[step];
  useEffect(() => { if (stepRef.current !== step) { stepRef.current = step; setLatched(0); } }, [step]);
  // Der nächste Teil zählt, sobald sein Messwert erreicht ist
  useEffect(() => {
    if (!s) return;
    const part = s.parts[latched];
    if (part && part.cur(ctx) >= part.goal) setLatched(latched + 1);
  }, [ctx, latched, s]);
  const done = !!s && latched >= s.parts.length;
  // Knöpfe des aktuellen Teils hervorheben
  useEffect(() => { setHl(s && !done ? s.parts[latched].hl : []); return () => setHl([]); }, [s, latched, done, setHl]);
  useEffect(() => {
    if (!done) return;
    const t = window.setTimeout(() => {
      if (step + 1 >= STEPS.length) { save('done'); setStep('off'); notice('Tutorial finished · press H for the handbook'); }
      else { save(step + 1); setStep(step + 1); }
    }, 1200);
    return () => window.clearTimeout(t);
  }, [done, step, setStep, notice]);
  if (!s) return null;
  const cur = s.parts[Math.min(latched, s.parts.length - 1)];
  const val = Math.min(cur.cur(ctx), cur.goal);
  return (
    <div className="pointer-events-auto fixed left-2 top-8 z-20 w-64 rounded-lg border border-border bg-card/95 p-2 text-xs shadow-lg">
      <div className="flex items-center gap-1">
        <span className="flex-1 font-semibold">{done ? '✓ ' : ''}{s.title}</span>
        <span className="text-[10px] text-muted-foreground">{step + 1}/{STEPS.length}</span>
        <button onClick={() => { save('skip'); setStep('off'); }} title="Skip the tutorial (you can restart it in the handbook)" className="rounded bg-secondary px-1.5 text-[11px] hover:bg-accent">Skip</button>
      </div>
      <div className="mb-1 mt-1">{s.text}</div>
      {s.parts.map((p, i) => (
        <div key={i} className="mb-0.5">
          <div className="flex justify-between text-[10px] text-muted-foreground"><span>{p.label}</span><span>{i < latched ? '✓' : p.goal > 1 && i === latched ? `${val}/${p.goal}` : '–'}</span></div>
          <div className="h-1 overflow-hidden rounded bg-secondary"><div className={`h-full ${i < latched ? 'bg-green-500' : 'bg-primary'}`} style={{ width: `${i < latched ? 100 : i === latched ? Math.round((val / p.goal) * 100) : 0}%` }} /></div>
        </div>
      ))}
    </div>
  );
}
export const restartTutorial = () => save(0);
