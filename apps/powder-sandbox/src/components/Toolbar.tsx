import { useEffect, useRef, useState } from 'react';
import { Atom, Download, Eraser, FlaskConical, Minus, Music, Plus, Pause, Play, SkipForward, Upload, Volume2, VolumeX, ZoomIn } from 'lucide-react';
import { musicOn, setMusic, setSound, soundOn, soundStart } from './sound';
import { Tool, ViewMode } from './SimCanvas';
import { cn } from '@project/components/lib/utils';
import { CATEGORIES, Category, ELEMENTS, COMMONNESS } from '../sim/elements';
import { LOGIC_KINDS, Rule } from '../sim/logic';
import LogicPanel from './LogicPanel';
import Mini from './Mini';
import PeriodicTable from './PeriodicTable';
import { SQUADS, VEHICLE_NAMES, type CombatTeam, type DeployKind, type OrderMode, type Orders } from '../sim/warfare';

const VIEWS: { id: ViewMode; label: string; title: string }[] = [
  { id: 'normal', label: 'N', title: 'Normal' },
  { id: 'heat', label: 'H', title: 'Heat' },
  { id: 'pressure', label: 'P', title: 'Pressure' },
  { id: 'flow', label: 'W', title: 'Wind: shows how the air moves (lines follow the airflow, blue = slow, yellow = fast)' },
];

interface Props {
  tool: Tool; setTool: (t: Tool) => void; resetZoom: () => void;
  tab: Category; setTab: (c: Category) => void;
  selected: string; setSelected: (k: string) => void;
  logicCfg: Record<string, Rule>; setLogicCfg: (kind: string, r: Rule) => void;
  size: number; setSize: (n: number) => void;
  paused: boolean; togglePause: () => void;
  step: () => void; exportSave: () => void; importSave: () => void; help: () => void;
  view: ViewMode; setView: (v: ViewMode) => void;
  /** Kampagne: gesperrte Stoffe (grau mit Schloss) und Stoffe der aktuellen Aufgabe (hervorgehoben) */
  locked?: ReadonlySet<string> | null; hl?: readonly string[];
  /** Speicherschlüssel der zuletzt benutzten Stoffe (je Spieler und Modus) */
  recentKey: string;
  /** Experten-Modus: alle Kategorien und Stoffe, Periodensystem (Standard-Modus: stark gekürzt) */
  expert: boolean; setExpert: (v: boolean) => void;
  /** Zoom per Knopf (ohne Mausrad/Pinch) */
  zoomBy: (f: number) => void;
  unitType: DeployKind | null; setUnitType: (kind: DeployKind | null) => void;
  unitTeam: CombatTeam; setUnitTeam: (team: CombatTeam) => void;
  orders: Orders; setOrder: (team: CombatTeam, mode: OrderMode) => void;
  /** Befehl an den angetippten Trupp; false = keiner angetippt */
  commandSelected: (mode: OrderMode) => boolean;
  mergeSelected: () => void;
  startBattle: () => void;
}

const DEPLOY = [...Object.entries(SQUADS).map(([id, s]) => [id, s.name]), ...Object.entries(VEHICLE_NAMES).filter(([id]) => id !== 'bunker'), ['bunker-l', 'Bunker ◀'], ['bunker-r', 'Bunker ▶']] as [DeployKind, string][];
const ORDERS: [OrderMode, string][] = [['attack', 'Attack'], ['hold', 'Hold'], ['retreat', 'Retreat'], ['move', 'Waypoint'], ['bunker', 'Bunker']];

const textOn = ([r, g, b]: number[]) => (r * 0.299 + g * 0.587 + b * 0.114 > 140 ? '#111' : '#fff');

export default function Toolbar(p: Props) {
  const [tableOpen, setTableOpen] = useState(false);
  const [unitsOpen, setUnitsOpen] = useState(false);
  const { expert, setExpert } = p;
  const [snd, setSnd] = useState(soundOn());
  const [mus, setMus] = useState(musicOn());
  const root = useRef<HTMLDivElement>(null);
  const beforeErase = useRef('SAND');
  const [query, setQuery] = useState('');
  /** Zuletzt benutzte Stoffe (bleiben im Browser gespeichert) */
  const [recent, setRecent] = useState<string[]>(() => { try { const r = JSON.parse(localStorage.getItem(p.recentKey) || '[]'); return Array.isArray(r) ? r.filter((k) => typeof k === 'string').slice(0, 10) : []; } catch { return []; } });
  useEffect(() => {
    setRecent((r) => {
      if (!p.selected || p.selected === 'ERAS' || r[0] === p.selected) return r;
      const n = [p.selected, ...r.filter((k) => k !== p.selected)].slice(0, 10);
      try { localStorage.setItem(p.recentKey, JSON.stringify(n)); } catch { /* ignore */ }
      return n;
    });
  }, [p.selected]);
  // Periodensystem schließt mit Esc und beim Klick daneben
  useEffect(() => {
    if (!tableOpen) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setTableOpen(false); };
    const down = (e: MouseEvent) => { if (root.current && !root.current.contains(e.target as Node)) setTableOpen(false); };
    window.addEventListener('keydown', key); window.addEventListener('mousedown', down);
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('mousedown', down); };
  }, [tableOpen]);
  const q = query.trim().toLowerCase();
  const byCommon = (a: { key: string }, b: { key: string }) => (COMMONNESS[a.key] ?? 999) - (COMMONNESS[b.key] ?? 999);
  // Suche über alle Kategorien (Kürzel, Name, Beschreibung); sonst die Stoffe der gewählten Kategorie
  /** Kategorie im einfachen Modus sichtbar? Kampagne: auch Kategorien mit freigeschalteten Stoffen oder Aufgaben-Stoffen */
  const CORE = ['powder', 'liquid', 'gas', 'solid', 'life', 'explosive', 'tools'];
  const catShown = (c: { id: string }) => expert || CORE.includes(c.id) || c.id === p.tab || (!!p.locked && ELEMENTS.some((e) => e.cat === c.id && !e.hidden && (!p.locked!.has(e.key) || !!p.hl?.includes(e.key))));
  const items = q
    ? ELEMENTS.filter((e) => !e.hidden && (e.key.toLowerCase().includes(q) || e.name.toLowerCase().includes(q) || e.desc.toLowerCase().includes(q))).sort((a, b) => Number(b.key.toLowerCase().startsWith(q) || b.name.toLowerCase().startsWith(q)) - Number(a.key.toLowerCase().startsWith(q) || a.name.toLowerCase().startsWith(q)) || byCommon(a, b)).slice(0, 80)
    : ELEMENTS.filter((e) => e.cat === p.tab && !e.hidden).sort(byCommon);
  const LIMIT = 8; // Einfacher Modus: nur die beliebtesten Stoffe je Kategorie (Freigeschaltetes und Aufgaben-Stoffe zuerst), der Rest nur im Expert-Modus
  const ranked = p.locked ? [...items].sort((a, b) => Number(!!p.locked!.has(a.key)) - Number(!!p.locked!.has(b.key))) : items;
  const limited = !expert && !q && p.tab !== 'tools' && ranked.length > LIMIT;
  const shown = limited ? ranked.filter((e, i) => i < LIMIT || e.key === p.selected || p.hl?.includes(e.key)) : ranked;
  const cur = ELEMENTS.find((e) => e.key === p.selected);
  const recents = recent.map((k) => ELEMENTS.find((e) => e.key === k)).filter((e): e is (typeof ELEMENTS)[number] => !!e && !e.hidden);
  return (
    <div ref={root} className="relative bg-card select-none">
      {tableOpen && expert && (
        <div className="absolute bottom-full left-0 z-30 max-h-[70vh] w-screen max-w-[820px] overflow-y-auto border border-b-0 bg-card shadow-lg">
          <PeriodicTable selected={p.selected} setSelected={(k) => { p.setSelected(k); setTableOpen(false); }} />
        </div>
      )}
      <div className="flex items-center gap-1 overflow-x-auto px-1.5 pt-1">
        <button onClick={() => { setExpert(!expert); setTableOpen(false); }} aria-pressed={expert}
          title={expert ? 'Expert mode: every material, periodic table, select / copy / paste. Click to return to the simple mode.' : 'Simple mode: a short list of popular materials. Click for expert mode (all materials, periodic table, select / copy / paste).'}
          className={cn('cs-press flex h-6 shrink-0 items-center gap-1 rounded-full border px-2 text-[11px] font-medium', expert ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-muted-foreground hover:text-foreground')}>
          <FlaskConical className="h-3 w-3" />Expert
        </button>
        {expert && <Mini title="Periodic table – all 118 elements (Esc closes)" onClick={() => setTableOpen((o) => !o)} active={tableOpen}><Atom className="h-3.5 w-3.5" /></Mini>}
        {CATEGORIES.filter(catShown).map((c) => (
          <button key={c.id} data-tid={`cat:${c.id}`} onClick={() => { setQuery(''); setUnitsOpen(false); p.setUnitType(null); p.setTab(c.id); }}
            className={cn('cs-press whitespace-nowrap rounded px-2.5 py-0.5 text-xs',
              !q && !unitsOpen && p.tab === c.id ? 'bg-primary text-primary-foreground font-medium' : 'text-muted-foreground hover:text-foreground')}>
            {c.label}
          </button>
        ))}
        <button data-tid="cat:units" onClick={() => { setQuery(''); setUnitsOpen(true); p.setUnitType(p.unitType ?? 'sq-rifle'); setTableOpen(false); }} aria-pressed={unitsOpen} title="Deploy combat units (with the brush tool)"
          className={cn('cs-press whitespace-nowrap rounded px-2.5 py-0.5 text-xs', unitsOpen ? 'bg-primary text-primary-foreground font-medium' : 'text-muted-foreground hover:text-foreground')}>
          Units
        </button>
        <input id="el-search" value={query} onChange={(e) => setQuery(e.target.value.slice(0, 30))} placeholder="Search…  ( / )" title="Search all materials by name, symbol or description (/) · Esc clears"
          onKeyDown={(e) => { if (e.key === 'Escape') { setQuery(''); (e.target as HTMLInputElement).blur(); } else if (e.key === 'Enter' && items[0]) { p.setUnitType(null); setUnitsOpen(false); p.setSelected(items[0].key); setQuery(''); (e.target as HTMLInputElement).blur(); } }}
          className="h-6 w-28 shrink-0 rounded border border-border bg-background px-1.5 text-[11px] placeholder:text-muted-foreground/60" />
        <div className="ml-auto flex shrink-0 items-center gap-1">
          <Mini title="Magnifier (Z): click zooms in, right click zooms out, drag pans, wheel zooms · click this button again or press 0 = reset" onClick={() => (p.tool === 'zoom' ? p.resetZoom() : p.setTool('zoom'))} active={p.tool === 'zoom'}><ZoomIn className="h-3.5 w-3.5" /></Mini>
          <Mini title={snd ? 'Sound on (click to mute)' : 'Sound off (click to turn on)'} onClick={() => { soundStart(); setSound(!snd); setSnd(!snd); }} active={snd}>
            {snd ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
          </Mini>
          <Mini title="Eraser – tap again to go back to the previous material (no right click needed)" onClick={() => { p.setUnitType(null); setUnitsOpen(false); if (p.selected === 'ERAS') p.setSelected(beforeErase.current); else { beforeErase.current = p.selected; p.setSelected('ERAS'); } }} active={p.selected === 'ERAS'}><Eraser className="h-3.5 w-3.5" /></Mini>
          <Mini title="Zoom out" onClick={() => p.zoomBy(0.8)}><Minus className="h-3.5 w-3.5" /></Mini>
          <Mini title="Zoom in" onClick={() => p.zoomBy(1.25)}><Plus className="h-3.5 w-3.5" /></Mini>
          <Mini title={mus ? 'Music on (click to turn off)' : 'Music off (click to turn on)'} onClick={() => { soundStart(); setMusic(!mus); setMus(!mus); }} active={mus}>
            <Music className={mus ? 'h-3.5 w-3.5' : 'h-3.5 w-3.5 opacity-40'} />
          </Mini>
          <Mini tid="pause" title="Pause (Space)" onClick={p.togglePause} active={p.paused}>
            {p.paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
          </Mini>
          <Mini title="Single step (F)" onClick={p.step}><SkipForward className="h-3.5 w-3.5" /></Mini>
          <Mini title="Export save (E) – pauses the simulation" onClick={p.exportSave}><Download className="h-3.5 w-3.5" /></Mini>
          <Mini title="Import save (I)" onClick={p.importSave}><Upload className="h-3.5 w-3.5" /></Mini>
          <Mini title="Keyboard shortcuts and tips (? or H)" onClick={p.help}><span className="font-mono text-[11px] font-bold">?</span></Mini>
          <Mini tid="size" title="Smaller brush ([" onClick={() => p.setSize(p.size - 1)}>−</Mini>
          <input data-tid="size" type="range" min={1} max={30} value={p.size} onChange={(e) => p.setSize(parseInt(e.target.value, 10))} title={`Brush size ${p.size} (mouse wheel, [ and ])`} className="h-1 w-16 shrink-0 accent-primary" />
          <span className="w-5 text-center font-mono text-[10px] text-muted-foreground">{p.size}</span>
          <Mini tid="size" title="Larger brush (])" onClick={() => p.setSize(p.size + 1)}>+</Mini>
          {VIEWS.map((v, i) => (
            <Mini key={v.id} tid={`view:${v.id}`} title={`${v.title} (${i + 1})`} onClick={() => p.setView(v.id)} active={p.view === v.id}>
              <span className="font-mono text-[10px]">{v.label}</span>
            </Mini>
          ))}
        </div>
      </div>
      {unitsOpen && (
        <div className="border-t border-border px-1.5 py-1">
          {/* erste Spalte Team 1, zweite Spalte Team 2 */}
          <div className="grid grid-cols-2 gap-2">
            {([1, 2] as const).map((team) => (
              <div key={team} className="flex flex-wrap content-start gap-1">
                <span className="w-full font-mono text-[9px] uppercase tracking-wider text-muted-foreground">Team {team}</span>
                {DEPLOY.map(([kind, label]) => (
                  <button key={kind} onClick={() => { p.setUnitTeam(team); p.setUnitType(kind); }} aria-pressed={p.unitTeam === team && p.unitType === kind}
                    className={cn('rounded border px-2 py-1 text-[10px]', p.unitTeam === team && p.unitType === kind ? 'border-primary bg-primary/15 text-primary' : 'border-border text-muted-foreground hover:text-foreground')}>
                    {label}
                  </button>
                ))}
              </div>
            ))}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-1">
            {(['flag', 'supply', 'strike'] as const).map((kind) => (
              <button key={kind} onClick={() => p.setUnitType(kind)} aria-pressed={p.unitType === kind}
                className={cn('rounded border px-2 py-1 text-[10px]', p.unitType === kind ? 'border-primary bg-primary/15 text-primary' : 'border-border text-muted-foreground hover:text-foreground')}>
                {kind === 'flag' ? 'Capture flag' : kind === 'supply' ? 'Supply crate' : 'Artillery strike'}
              </button>
            ))}
            <button onClick={p.startBattle} title="Replace all units with two ready armies, bunkers and three flags; Team 2 is led by the computer"
              className="rounded border border-primary px-2 py-1 text-[10px] text-primary">Start battle</button>
            <span className="mx-1 h-4 w-px bg-border" />
            <span className="mr-1 font-mono text-[9px] uppercase tracking-wider text-muted-foreground">Orders</span>
            {ORDERS.map(([mode, label]) => (
              <button key={mode} onClick={() => { if (!p.commandSelected(mode)) p.setOrder(p.unitTeam, mode); if (mode === 'move') p.setUnitType('waypoint'); }}
                className="rounded border border-border px-2 py-1 text-[10px] text-muted-foreground hover:text-foreground">
                {label}
              </button>
            ))}
            <button onClick={p.mergeSelected} title="Tap a banner first: soldiers fill gaps in other squads, a vehicle joins the nearest squad"
              className="rounded border border-border px-2 py-1 text-[10px] text-muted-foreground hover:text-foreground">Merge</button>
            <span className="ml-auto text-[9px] text-muted-foreground">Brush tool (B): click to deploy · tap a banner, then the map to send that squad · tap the banner again to deselect</span>
          </div>
        </div>
      )}
      {recents.length > 1 && !q && !unitsOpen && (
        <div className="flex items-center gap-1 overflow-x-auto px-1.5 pt-0.5">
          <span className="shrink-0 text-[10px] uppercase tracking-wide text-muted-foreground">Recent</span>
          {recents.map((e) => (
            <button key={e.key} onClick={() => { p.setUnitType(null); setUnitsOpen(false); p.setSelected(e.key); }} title={`${e.name} – ${e.desc}`}
              style={{ background: `rgb(${e.color.join(',')})`, color: textOn(e.color) }}
              className={cn('shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold', p.selected === e.key ? 'ring-2 ring-foreground' : 'opacity-80 hover:opacity-100')}>{e.key}</button>
          ))}
        </div>
      )}
      {!unitsOpen && <div className="flex flex-wrap gap-1 px-1.5 py-1">
        {q && items.length === 0 && <div className="px-1 py-0.5 text-[11px] text-muted-foreground">No material matches “{query}”.</div>}
        {shown.map((e) => (
          <button key={e.key} data-tid={e.key} onClick={() => { p.setUnitType(null); setUnitsOpen(false); p.setSelected(e.key); }} title={p.locked?.has(e.key) ? `${e.name} – locked (finish missions to unlock)` : `${e.name} – ${e.desc}`}
            style={{ background: `rgb(${e.color.join(',')})`, color: textOn(e.color) }}
            className={cn('cs-press rounded px-2 py-1 font-mono text-[11px] font-bold hover:scale-105',
              p.locked?.has(e.key) ? 'opacity-25 grayscale' : p.selected === e.key ? 'cs-glow ring-2 ring-foreground scale-105' : 'opacity-85',
              p.hl?.includes(e.key) && !p.locked?.has(e.key) && 'ring-2 ring-yellow-400 animate-pulse')}>
            {p.locked?.has(e.key) ? '🔒' : e.key}
          </button>
        ))}
        {p.tab === 'tools' && (
          <button onClick={() => p.setSize(1)} title="1-pixel brush"
            className={cn('rounded bg-foreground px-2 py-1 font-mono text-[11px] font-bold text-background', p.size === 1 && 'ring-2 ring-primary')}>
            1PX
          </button>
        )}
      </div>}
      {cur && !unitsOpen && (
        <div className="flex items-center gap-2 border-t border-border px-2 py-1 text-[11px]">
          <span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: `rgb(${cur.color.join(',')})` }} />
          <span className="shrink-0 font-medium">{cur.name}</span>
          <span className="min-w-0 truncate text-muted-foreground" title={cur.desc}>{cur.desc}</span>
        </div>
      )}
      {(LOGIC_KINDS as string[]).includes(p.selected) && (
        <LogicPanel kind={p.selected} rule={p.logicCfg[p.selected]} onChange={(r) => p.setLogicCfg(p.selected, r)} />
      )}
    </div>
  );
}
