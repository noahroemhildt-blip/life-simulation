import { useEffect } from 'react';

const GROUPS: { title: string; rows: [string, string][] }[] = [
  { title: 'Drawing', rows: [['B / L / O', 'Brush / line / circle (Shift = filled circle)'], ['S', 'Select a rectangle'], ['Z · 0', 'Magnifier · reset zoom'], ['[ ]  or wheel', 'Brush size'], ['Right button', 'Erase'], ['/', 'Search all materials'], ['1 2 3 4', 'Views: normal, heat, pressure, wind']] },
  { title: 'Edit', rows: [['Ctrl+Z', 'Undo'], ['Ctrl+Y · Ctrl+Shift+Z', 'Redo'], ['Ctrl+C / X / V', 'Copy / cut / paste the selection'], ['Del', 'Erase the selection'], ['R · M · Shift+M', 'Rotate · mirror · flip the copied area'], ['Esc', 'Cancel paste or selection']] },
  { title: 'World', rows: [['Space', 'Pause / resume'], ['F', 'Single step'], ['C', 'Clear the world'], ['G', 'Generate a world from the seed'], ['E · I', 'Export / import a file'], ['V · N', 'Graphics effects · night']] },
];

/** Hilfe-Fenster mit allen Tastenkürzeln (Taste ? oder H, Esc schließt) */
export default function Help({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' || e.key === '?' || e.key.toLowerCase() === 'h') { e.preventDefault(); onClose(); } };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3" onPointerDown={onClose}>
      <div onPointerDown={(e) => e.stopPropagation()} className="cs-pop max-h-full w-full max-w-lg overflow-y-auto rounded-lg border border-border bg-popover p-4 text-xs text-popover-foreground shadow-xl">
        <div className="mb-3 flex items-center justify-between">
          <div className="text-sm font-semibold">Keyboard shortcuts &amp; tips</div>
          <button onClick={onClose} className="rounded px-2 py-0.5 text-muted-foreground hover:bg-accent hover:text-foreground">Close (Esc)</button>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {GROUPS.map((g) => (
            <div key={g.title} className={g.title === 'World' ? 'sm:col-span-2' : ''}>
              <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{g.title}</div>
              <div className="flex flex-col gap-1">
                {g.rows.map(([k, d]) => (
                  <div key={k} className="flex items-start gap-2">
                    <kbd className="min-w-[5.5rem] shrink-0 rounded border border-border bg-secondary px-1.5 py-0.5 text-center font-mono text-[10px]">{k}</kbd>
                    <span className="pt-0.5">{d}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-3 text-[11px] text-muted-foreground">
          Tips: the bottom bar holds the materials (the Atom button opens the periodic table) · the right bar holds tools, undo, selection and the library (saves and templates) · the gear opens settings · on touch screens two fingers zoom and pan.
        </div>
      </div>
    </div>
  );
}
