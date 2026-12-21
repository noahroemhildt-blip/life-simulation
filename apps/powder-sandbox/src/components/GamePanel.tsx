import { useState } from 'react';
import { BUNDLES, CHAPTERS, MISSIONS, nextRank } from '../game/missions';
import { Progress, bundleOpen, canBuy, chapterOpen, doneInChapter, chapterTotal, rankName, rpAvailable } from '../game/progress';
import { ELEMENTS } from '../sim/elements';

const nameOf = (k: string) => ELEMENTS.find((e) => e.key === k)?.name ?? k;

/** Kampagnen-Fenster: Aufgaben nach Kapitel, Forschung (Bündel kaufen), Rang */
export default function GamePanel({ progress, onBuy, onClose, onMenu }: { progress: Progress; onBuy: (id: string) => void; onClose: () => void; onMenu: () => void }) {
  const [tab, setTab] = useState<'missions' | 'research'>('missions');
  const nr = nextRank(progress.rp);
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-3" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="cs-pop flex max-h-[85vh] w-full max-w-lg flex-col rounded-xl border border-border bg-card shadow-2xl">
        <div className="flex items-center gap-2 border-b border-border px-4 py-2">
          <div className="flex-1">
            <div className="text-sm font-semibold">{rankName(progress)} · {progress.rp} XP</div>
            <div className="text-[11px] text-muted-foreground">{nr ? `Next rank "${nr[1]}" at ${nr[0]} XP` : 'Highest rank reached'} · {progress.done.length}/{MISSIONS.length} missions</div>
          </div>
          <button onClick={onMenu} className="rounded bg-secondary px-2 py-1 text-xs hover:bg-accent">Player / mode</button>
          <button onClick={onClose} className="px-1 text-lg leading-none text-muted-foreground hover:text-foreground" title="Close (Esc)">×</button>
        </div>
        <div className="flex gap-1 px-3 pt-2 text-xs">
          {(['missions', 'research'] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={`rounded px-3 py-1 ${tab === t ? 'bg-primary font-medium text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}>
              {t === 'missions' ? 'Missions' : `Research (${rpAvailable(progress)} RP)`}
            </button>
          ))}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2 text-xs">
          {tab === 'missions' && CHAPTERS.map((c) => {
            const open = chapterOpen(progress, c.id);
            return (
              <div key={c.id} className="mb-3">
                <div className="flex items-baseline gap-2">
                  <span className="font-semibold">{c.id}. {c.title}</span>
                  <span className="text-[10px] text-muted-foreground">{open ? `${doneInChapter(progress, c.id)}/${chapterTotal(c.id)}` : `🔒 finish ${CHAPTERS[c.id - 2]?.requires ?? 0} missions of chapter ${c.id - 1}`}</span>
                </div>
                {open && <div className="mb-1 text-[11px] text-muted-foreground">{c.intro}</div>}
                {open && MISSIONS.filter((m) => m.chapter === c.id).map((m) => {
                  const d = progress.done.includes(m.id);
                  return (
                    <div key={m.id} className={`flex gap-2 py-0.5 ${d ? 'opacity-60' : ''}`}>
                      <span className="w-4 shrink-0 text-center">{d ? '✓' : '○'}</span>
                      <span className="min-w-0 flex-1"><b>{m.title}</b> – {m.goal}{m.unlock.length > 0 && <span className="text-muted-foreground"> · unlocks {m.unlock.map(nameOf).join(', ')}</span>}</span>
                      <span className="shrink-0 text-muted-foreground">+{m.rp}</span>
                    </div>
                  );
                })}
              </div>
            );
          })}
          {tab === 'research' && (
            <div>
              <p className="mb-2 text-[11px] text-muted-foreground">Missions give Research Points (RP). Spend them here on whole groups of materials.</p>
              {BUNDLES.map((b) => {
                const bought = progress.bought.includes(b.id);
                return (
                  <div key={b.id} className="mb-2 flex items-center gap-2 rounded border border-border p-2">
                    <div className="min-w-0 flex-1">
                      <div className="font-medium">{b.name}</div>
                      <div className="text-[11px] text-muted-foreground">{b.desc}</div>
                      {!bundleOpen(progress, b) && <div className="text-[10px] text-muted-foreground">🔒 reach chapter {b.requires}</div>}
                    </div>
                    {bought ? <span className="text-[11px] text-muted-foreground">owned ✓</span>
                      : <button disabled={!canBuy(progress, b)} onClick={() => onBuy(b.id)} className="rounded bg-primary px-2 py-1 text-primary-foreground disabled:opacity-40">{b.cost} RP</button>}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
