import { useEffect, useMemo, useRef, useState } from 'react';
import { CATEGORIES, Category, ELEMENTS } from '../sim/elements';

const KEYS: { title: string; rows: [string, string][] }[] = [
  { title: 'Drawing', rows: [['B / L / O', 'Brush / line / circle (Shift = filled circle)'], ['S', 'Select a rectangle (expert mode)'], ['Z · 0', 'Magnifier · reset zoom'], ['[ ]  or wheel', 'Brush size'], ['Right button', 'Erase'], ['/', 'Search all materials'], ['1 2 3 4', 'Views: normal, heat, pressure, wind']] },
  { title: 'Edit', rows: [['Ctrl+Z', 'Undo'], ['Ctrl+Y · Ctrl+Shift+Z', 'Redo'], ['Ctrl+C / X / V', 'Copy / cut / paste the selection'], ['Del', 'Erase the selection'], ['R · M · Shift+M', 'Rotate · mirror · flip the copied area'], ['Esc', 'Cancel paste or selection']] },
  { title: 'World', rows: [['Space', 'Pause / resume'], ['F', 'Single step'], ['C', 'Clear the world'], ['G', 'Generate a world from the seed'], ['E · I', 'Export / import a file'], ['V · N', 'Graphics effects · night'], ['H or ?', 'This handbook']] },
];

/** Kapitel des Handbuchs: [id, Titel, Absätze]; Verweise im Text als {{id|Text}} springen zum Kapitel, {{el:KEY|Text}} wählt einen Stoff */
const CHAPTERS: { id: string; title: string; body: string[] }[] = [
  { id: 'start', title: 'Getting started', body: [
    'Cellsibar is a physics sandbox: every pixel is a tiny piece of matter with a temperature, a density and a state (powder, liquid, gas or solid). Pick a material in the bottom bar and draw in the world with the mouse or your finger – everything then moves, burns, melts, mixes and reacts on its own.',
    'You land directly in the sandbox. A short tutorial in the top left corner shows three reactions and the most important tools; you can skip it any time and restart it from the top of this handbook.',
    'Good first experiments: {{el:SAND|Sand}} falls into a pile · {{el:WATR|Water}} flows and fills hollows · {{el:LAVA|Lava}} meets water and turns to rock · {{el:OIL|Oil}} floats on water and burns · {{el:GUNP|Gunpowder}} explodes when lit by {{el:FIRE|Fire}}. More ideas are in {{recipes|Reactions to try}}.' ] },
  { id: 'draw', title: 'Drawing and tools', body: [
    'The right bar holds the tools. {{keys|Brush}} (B) draws freely. Line (L): drag from the start to the end. Circle (O): drag from the centre to the edge (Shift = filled). Hold the right mouse button with any tool to erase. The {{el:ERAS|Eraser}} material does the same without a right click – tap it again to return to the previous material.',
    'Brush size: wheel, the keys [ and ], or the buttons next to the number in the bottom bar. The button with the dot sets a one-pixel brush.',
    'Zoom works only while the magnifier is selected (Z or the magnifier button): click zooms in, right click zooms out, drag pans, the wheel zooms. Click the magnifier again or press 0 to reset. The + and − buttons next to it zoom without the magnifier. On touch screens two fingers zoom and pan while the magnifier is active.',
    'Undo (Ctrl+Z) and redo (Ctrl+Y) are in the right bar as well. Space pauses, F advances one frame – handy to watch a reaction in slow motion.' ] },
  { id: 'materials', title: 'Materials and modes', body: [
    'The bottom bar lists materials by category: powder, liquid, gas, solid, life and explosive – plus the tools (wind, heat, cold, eraser, walls). The simple mode shows the eight most popular materials per category.',
    'The pill button switches the expert mode on: every material, the periodic table (the atom button) and select / copy / paste. The search (key /) finds materials by name, symbol or description in the whole catalogue.',
    'The {{lexicon|Lexicon}} at the end of this handbook describes every material; its Use button picks the material for you.' ] },
  { id: 'physics', title: 'Heat, pressure and air', body: [
    'Heat flows between neighbouring pixels according to each material\'s conductivity. Materials melt, freeze, boil and ignite at their own temperatures (see the lexicon). Hot materials glow: orange once they are liquid. {{el:HEAT|Heat}} and {{el:COOL|Cold}} brushes warm or cool whatever you paint over.',
    'The views (keys 1–4 or the view buttons) show what is invisible: 1 normal, 2 temperature, 3 pressure, 4 wind. Fire and explosions create pressure, pressure pushes gas and liquid around, and strong pressure breaks solids. A {{el:WALL|Wall}} stops pressure waves; the {{el:WIND|Wind}} tool blows air.',
    'The gear → Air tab chooses the air engine (automatic, graphics card, processor or off) – switch it off if your device is slow.' ] },
  { id: 'select', title: 'Selection, copy and paste', body: [
    'Needs the expert mode. Select (S) lets you drag a rectangle. Ctrl+C copies, Ctrl+X cuts, Del erases, Ctrl+V pastes: the copy follows the mouse, a click places it, Esc or Done ends the paste mode. R rotates the copied area by 90°, M mirrors it left–right, Shift+M flips it top–bottom.' ] },
  { id: 'saving', title: 'Saving and sharing', body: [
    'Your world is saved automatically in this browser every 15 seconds and when you leave the page; the last materials and the settings are remembered too.',
    'The folder button (Library) holds named saves in this browser, templates, and file export / import. Export (E) pauses the simulation and downloads a file with exactly what is on screen; Import (I) loads such a file – the world format adapts automatically.' ] },
  { id: 'settings', title: 'Settings (gear)', body: [
    'Graphics: effects (V), night mode (N), screen shake, smooth shapes (rounds corners into curves – graphics card only, slower on big worlds; on by default for small worlds), sound and music. World: format and resolution (a new size starts an empty world). Air: air engine, pressure and wind. Physics: sliders to experiment with the constants of the simulation.' ] },
  { id: 'recipes', title: 'Reactions to try', body: [
    '{{el:OIL|Oil}} + {{el:FIRE|Fire}}: long-burning flames and black smoke. {{el:WATR|Water}} + {{el:FIRE|Fire}}: the flames go out. {{el:LAVA|Lava}} + {{el:WATR|Water}}: steam and rock. {{el:SAND|Sand}} + {{el:LAVA|Lava}}: the sand melts. {{el:GUNP|Gunpowder}} + {{el:FUSE|Fuse}} + {{el:FIRE|Fire}}: a controlled explosion. {{el:ACID|Acid}} eats through most solids. {{el:ICE|Ice}} melts when warmed, {{el:SNOW|Snow}} too. {{el:TREE|Tree seeds}} grow into trees on solid ground, bigger ones with water nearby.',
    'Build a pool of {{el:WATR|Water}} on a {{el:STNE|Stone}} floor, heat it with the {{el:HEAT|Heat}} tool and switch to the temperature view (2): you can watch the heat spread and the water boil.' ] },
];

type Part = string | { to: string; text: string } | { el: string; text: string };
function parts(text: string): Part[] {
  const out: Part[] = []; let last = 0;
  for (const m of text.matchAll(/\{\{([^|}]+)\|([^}]+)\}\}/g)) {
    if (m.index! > last) out.push(text.slice(last, m.index));
    out.push(m[1].startsWith('el:') ? { el: m[1].slice(3), text: m[2] } : { to: m[1], text: m[2] });
    last = m.index! + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
const rgb = (c: [number, number, number]) => `rgb(${c[0]},${c[1]},${c[2]})`;
const STATE: Record<string, string> = { powder: 'powder', liquid: 'liquid', gas: 'gas', solid: 'solid', energy: 'energy', none: '' };

/** Handbuch: Inhaltsverzeichnis mit Sprungmarken, Bedienung, Tastenkürzel und Stoff-Lexikon (Taste ? oder H, Esc schließt) */
export default function Help({ onClose, onTutorial, onUse }: { onClose: () => void; onTutorial: () => void; onUse: (key: string, cat: Category) => void }) {
  const scroller = useRef<HTMLDivElement>(null);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<Category | 'all'>('powder');
  const [more, setMore] = useState(1);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) { if (e.key === 'Escape') (e.target as HTMLInputElement).blur(); return; }
      if (e.key === 'Escape' || e.key === '?' || e.key.toLowerCase() === 'h') { e.preventDefault(); onClose(); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);
  const go = (id: string) => scroller.current?.querySelector(`[data-sec="${id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const find = (key: string) => ELEMENTS.find((e) => e.key === key);
  const text = (t: string) => parts(t).map((p, i) => typeof p === 'string' ? <span key={i}>{p}</span>
    : 'to' in p ? <button key={i} onClick={() => go(p.to)} className="text-primary underline">{p.text}</button>
    : <button key={i} onClick={() => { const e = find(p.el); if (e) { setQ(e.key); setCat('all'); setMore(1); setTimeout(() => go('lexicon'), 0); } }} className="text-primary underline">{p.text}</button>);
  const ql = q.trim().toLowerCase();
  const list = useMemo(() => ELEMENTS.filter((e) => (cat === 'all' || e.cat === cat) && (!ql || e.key.toLowerCase().includes(ql) || e.name.toLowerCase().includes(ql) || e.desc.toLowerCase().includes(ql))), [cat, ql]);
  const shown = list.slice(0, 120 * more);
  const TOC: [string, string][] = [...CHAPTERS.map((c) => [c.id, c.title] as [string, string]), ['keys', 'Keyboard shortcuts'], ['lexicon', 'Material lexicon']];
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2" onPointerDown={onClose}>
      <div onPointerDown={(e) => e.stopPropagation()} className="cs-pop flex h-full max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-border bg-popover text-xs text-popover-foreground shadow-xl">
        <div className="flex items-center gap-2 border-b border-border px-3 py-2">
          <div className="flex-1 text-sm font-semibold">Handbook</div>
          <button onClick={onTutorial} className="rounded bg-secondary px-2 py-0.5 hover:bg-accent">Restart tutorial</button>
          <button onClick={onClose} className="rounded px-2 py-0.5 text-muted-foreground hover:bg-accent hover:text-foreground">Close (Esc)</button>
        </div>
        <div className="flex min-h-0 flex-1">
          <nav className="hidden w-40 shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-border p-2 sm:flex">
            {TOC.map(([id, t]) => <button key={id} onClick={() => go(id)} className="rounded px-2 py-1 text-left hover:bg-accent">{t}</button>)}
          </nav>
          <div ref={scroller} className="min-w-0 flex-1 overflow-y-auto p-3 leading-relaxed">
            <div className="mb-3 flex flex-wrap gap-1 sm:hidden">{TOC.map(([id, t]) => <button key={id} onClick={() => go(id)} className="rounded bg-secondary px-1.5 py-0.5">{t}</button>)}</div>
            {CHAPTERS.map((c) => (
              <section key={c.id} data-sec={c.id} className="mb-5">
                <h2 className="mb-1 text-sm font-semibold">{c.title}</h2>
                {c.body.map((b, i) => <p key={i} className="mb-1.5">{text(b)}</p>)}
              </section>
            ))}
            <section data-sec="keys" className="mb-5">
              <h2 className="mb-1 text-sm font-semibold">Keyboard shortcuts</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                {KEYS.map((g) => (
                  <div key={g.title} className={g.title === 'World' ? 'sm:col-span-2' : ''}>
                    <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{g.title}</div>
                    <div className="flex flex-col gap-1">
                      {g.rows.map(([k, d]) => (
                        <div key={k} className="flex items-start gap-2"><kbd className="min-w-[5.5rem] shrink-0 rounded border border-border bg-secondary px-1.5 py-0.5 text-center font-mono text-[10px]">{k}</kbd><span className="pt-0.5">{d}</span></div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>
            <section data-sec="lexicon" className="mb-2">
              <h2 className="mb-1 text-sm font-semibold">Material lexicon</h2>
              <p className="mb-2 text-muted-foreground">All {ELEMENTS.filter((e) => !e.hidden).length} materials with their key, state and key temperatures (°C). Search or pick a category; “Use” selects the material in the bottom bar.</p>
              <input id="help-search" value={q} onChange={(e) => { setQ(e.target.value); setMore(1); }} placeholder="Search name, symbol or description…" className="mb-2 w-full rounded border border-border bg-background px-2 py-1" />
              <div className="mb-2 flex flex-wrap gap-1">
                {([{ id: 'all', label: 'All' }, ...CATEGORIES] as { id: Category | 'all'; label: string }[]).map((c) => (
                  <button key={c.id} onClick={() => { setCat(c.id); setMore(1); }} className={`rounded px-2 py-0.5 ${cat === c.id ? 'bg-primary text-primary-foreground' : 'bg-secondary hover:bg-accent'}`}>{c.label}</button>
                ))}
              </div>
              <div className="flex flex-col gap-1">
                {shown.map((e) => (
                  <div key={e.key} className="flex items-start gap-2 rounded border border-border px-2 py-1">
                    <span className="mt-0.5 inline-block h-3 w-3 shrink-0 rounded-sm" style={{ background: rgb(e.color) }} />
                    <div className="min-w-0 flex-1">
                      <div><b>{e.name}</b> <span className="font-mono text-[10px] text-muted-foreground">{e.key}{STATE[e.state] ? ` · ${STATE[e.state]}` : ''}{e.melt !== undefined ? ` · melts ${e.melt} °C` : ''}{e.boil !== undefined ? ` · boils ${e.boil} °C` : ''}{e.hidden ? ' · made by reactions' : ''}</span></div>
                      <div className="text-muted-foreground">{e.desc}</div>
                    </div>
                    {!e.hidden && <button onClick={() => onUse(e.key, e.cat)} className="shrink-0 rounded bg-secondary px-2 py-0.5 hover:bg-accent">Use</button>}
                  </div>
                ))}
                {!shown.length && <div className="text-muted-foreground">Nothing found.</div>}
              </div>
              {list.length > shown.length && <button onClick={() => setMore((m) => m + 1)} className="mt-2 rounded bg-secondary px-3 py-1 hover:bg-accent">Show more ({list.length - shown.length} left)</button>}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
