import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import SimCanvas, { AirMode, Controls, GfxSettings, Status, Tool, ViewMode, WORLD_H, WORLD_W } from './components/SimCanvas';
import SideBar from './components/SideBar';
import Toolbar from './components/Toolbar';
import Help from './components/Help';
import type { WorldsApi } from './components/Worlds';
import { Category } from './sim/elements';
import { LOGIC_KINDS, Rule, defaultRule } from './sim/logic';
import { parseSnapshotBytes, parseSnapshotFile, SaveError } from './sim/exportState';
import { deleteKVPrefix, getKV, getSlot, gunzip } from './sim/store';
import { loadTune } from './sim/tuning';
import { ELEMENTS } from './sim/elements';
import Tutorial, { loadTutorial, restartTutorial } from './components/Tutorial';
import { Ctx, GameEvent, worldCounts } from './game/tutorial';
import { DEFAULT_ORDERS, type CombatTeam, type DeployKind, type OrderMode, type Orders } from './sim/combat-types';
import { DEFAULT_SIZE, MAX_PIXELS, isScrolling } from './sim/worldformat';

// Physik-Regler (Zahnrad → Physics tuning): gespeicherte Werte vor dem ersten Schritt übernehmen
loadTune();

const uiKey = (slot: string) => `cellsibar.ui.${slot}`;
interface WorldList { list: { id: string; name: string }[]; cur: string }
const WORLDS_KEY = 'cellsibar.worlds.v1';
/** Welten-Liste; beim ersten Start wird der bisherige Speicherplatz (früheres Profil oder 'local') zu „World 1“ */
function loadWorlds(legacy: string): WorldList {
  try { const o = JSON.parse(localStorage.getItem(WORLDS_KEY) || 'null'); if (o && Array.isArray(o.list) && o.list.length && o.list.some((w: { id: string }) => w.id === o.cur)) return o; } catch { /* ignore */ }
  const id = legacy.replace(/\.sandbox$/, '');
  return { list: [{ id, name: 'World 1' }], cur: id };
}
const saveWorlds = (w: WorldList) => { try { localStorage.setItem(WORLDS_KEY, JSON.stringify(w)); } catch { /* ignore */ } };
function loadUi(slot: string): { selected?: string; tab?: string } {
  if (!slot) return {};
  try { const o = JSON.parse(localStorage.getItem(uiKey(slot)) || '{}'); return { selected: typeof o.selected === 'string' ? o.selected : undefined, tab: typeof o.tab === 'string' ? o.tab : undefined }; } catch { return {}; }
}
function saveUi(slot: string, v: { selected?: string; tab?: string }) {
  if (!slot) return;
  try { localStorage.setItem(uiKey(slot), JSON.stringify({ ...loadUi(slot), ...v })); } catch { /* ignore */ }
}

export default function Sandbox({ onMenu }: { onMenu: () => void }) {
  // Pro Spieler und Modus: zuletzt gewähltes Material und Kategorie, zuletzt benutzte Stoffe, Welt (Autosave)
  // (Frühere Spielerprofile gibt es nicht mehr; der zuletzt benutzte Platz bleibt erhalten, damit Welt und Stoffauswahl nicht verloren gehen)
  const SLOT = (() => { try { const id = localStorage.getItem('cellsibar.profile.current'); return id ? `${id}.sandbox` : 'local.sandbox'; } catch { return 'local.sandbox'; } })();
  const [wl, setWlState] = useState<WorldList>(() => loadWorlds(SLOT));
  const wlRef = useRef(wl); wlRef.current = wl;
  const initSlot = `${wl.cur}.sandbox`;
  const [tab, setTabRaw] = useState<Category>(() => (loadUi(initSlot).tab as Category) || 'powder');
  const [selected, setSelected] = useState(() => loadUi(initSlot).selected || 'SAND');
  const [unitType, setUnitType] = useState<DeployKind | null>(null);
  const [unitTeam, setUnitTeam] = useState<CombatTeam>(1);
  const [orders, setOrders] = useState<Orders>(DEFAULT_ORDERS);
  const setOrder = (team: CombatTeam, mode: OrderMode) => setOrders((o) => ({ ...o, [team]: mode }));
  const [logicCfg, setLogicCfg] = useState<Record<string, Rule>>(() => Object.fromEntries(LOGIC_KINDS.map((k) => [k, defaultRule(k)])));
  const [tool, setTool] = useState<Tool>('brush');
  const [size, setSizeState] = useState(4);
  const [paused, setPaused] = useState(false);
  const [view, setView] = useState<ViewMode>('normal');
  // Grafik-Einstellungen bleiben im Browser gespeichert
  const [gfx, setGfxState] = useState<GfxSettings>(() => {
    const d: GfxSettings = { fx: true, night: false, shake: true, smooth: undefined as unknown as number };
    try { return { ...d, ...JSON.parse(localStorage.getItem('cellsibar.gfx') || '{}') }; } catch { return d; }
  });
  const setGfx = useCallback((p: Partial<GfxSettings>) => setGfxState((g) => {
    const n = { ...g, ...p };
    try { localStorage.setItem('cellsibar.gfx', JSON.stringify(n)); } catch { /* ignore */ }
    return n;
  }), []);
  // Luftart bleibt im Browser gespeichert
  const [airMode, setAirModeState] = useState<AirMode>(() => { try { const m = localStorage.getItem('cellsibar.air'); return m === 'gpu' || m === 'cpu' || m === 'off' ? m : 'auto'; } catch { return 'auto'; } });
  const setAirMode = useCallback((m: AirMode) => { setAirModeState(m); try { localStorage.setItem('cellsibar.air', m); } catch { /* ignore */ } }, []);
  // Weltränder: standardmäßig undurchlässig; gespeichert im Browser
  const [edges, setEdgesState] = useState<{ floor: boolean; walls: boolean; ceil: boolean }>(() => { try { return { floor: false, walls: false, ceil: false, ...JSON.parse(localStorage.getItem('cellsibar.edges') || '{}') }; } catch { return { floor: false, walls: false, ceil: false }; } });
  const setEdges = useCallback((p: Partial<{ floor: boolean; walls: boolean; ceil: boolean }>) => setEdgesState((e) => { const n = { ...e, ...p }; try { localStorage.setItem('cellsibar.edges', JSON.stringify(n)); } catch { /* ignore */ } return n; }), []);
  const [seed, setSeed] = useState('');
  const [status, setStatus] = useState<Status>({ fps: 0, count: 0, probe: null, undo: 0, redo: 0, sel: false, clip: false, pasting: false });
  const [notice, setNotice] = useState('');
  const [helpOpen, setHelpOpen] = useState(false);
  /** Aktuelle Weltgröße; folgt auch einem Import (Format und Auflösung passen sich dann automatisch an) */
  const [world, setWorld] = useState({ w: WORLD_W, h: WORLD_H });
  // Formglättung: gespeicherte Wahl, sonst automatisch (Welt kleiner als 240 → leicht, größer → aus)
  const gfxRaw = gfx;
  const gfxEff = useMemo<GfxSettings>(() => ({ ...gfxRaw, smooth: gfxRaw.smooth === undefined || gfxRaw.smooth === null ? (Math.max(world.w, world.h) < 240 ? 1 : 0) : Math.min(1, gfxRaw.smooth) }), [gfxRaw, world]);
  const noticeTimer = useRef(0);
  // ── Tutorial (nur Hinweise, kein Zwang) ──
  const [tut, setTut] = useState<number | 'off'>(() => loadTutorial());
  const [hl, setHl] = useState<string[]>([]);
  // Hervorhebung: Knöpfe mit data-tid, das in hl steht, bekommen data-hl (Zustand liegt im DOM, daher regelmäßig nachziehen – Kategorien und Stoffe erscheinen erst beim Umschalten)
  useEffect(() => {
    const apply = () => document.querySelectorAll('[data-tid]').forEach((el) => el.toggleAttribute('data-hl', hl.includes((el as HTMLElement).dataset.tid || '')));
    apply();
    if (!hl.length) return;
    const t = window.setInterval(apply, 250);
    return () => window.clearInterval(t);
  }, [hl]);
  const tutRef = useRef(tut); tutRef.current = tut;
  const [counts, setCounts] = useState<Uint32Array>(() => new Uint32Array(ELEMENTS.length));
  const [events, setEvents] = useState<ReadonlySet<GameEvent>>(() => new Set());
  const [expert, setExpertRaw] = useState(() => { try { return localStorage.getItem('cellsibar.expert') === '1'; } catch { return false; } });
  const setExpert = (v: boolean) => { setExpertRaw(v); try { localStorage.setItem('cellsibar.expert', v ? '1' : '0'); } catch { /* ignore */ } if (!v && controls.current.tool === 'select') setTool('brush'); };
  const slot = `${wl.cur}.sandbox`;
  const slotRef = useRef(slot); slotRef.current = slot;
  const setTab = useCallback((c: Category) => { setTabRaw(c); saveUi(slotRef.current, { tab: c }); }, []);
  const controls = useRef<Controls>({ airMode, selected, tool, size, paused, view, gfx: gfxEff, stepOnce: false, clear: false, exportReq: false, importSim: null, generate: null, generateDesert: null, generateCity: null, unitType, unitTeam });
  const fileRef = useRef<HTMLInputElement>(null);
  const worldRef = useRef(world);
  worldRef.current = world;

  useEffect(() => { Object.assign(controls.current, { edges, airMode, selected, tool, size, paused, view, gfx: gfxEff, logicRule: logicCfg[selected], unitType, unitTeam, orders }); }, [orders, edges, airMode, selected, tool, size, paused, view, gfxEff, logicCfg, unitType, unitTeam]);

  const setSize = useCallback((n: number) => setSizeState(Math.max(1, Math.min(30, n))), []);
  const bumpSize = useCallback((d: number) => setSizeState((s) => Math.max(1, Math.min(30, s + d))), []);
  const setViewG = useCallback((v: ViewMode) => setView(v), []);
  const step = () => { setPaused(true); controls.current.paused = true; controls.current.stepOnce = true; };
  /** zurück auf das Standardformat (neue/gelöschte Welt); `onlyScrolling`: nur eine scrollbare Karte zurücksetzen */
  const resetFormat = (onlyScrolling = false) => {
    const c = worldRef.current;
    if ((onlyScrolling && !isScrolling(c.w, c.h)) || (c.w === DEFAULT_SIZE.w && c.h === DEFAULT_SIZE.h)) return;
    worldRef.current = { ...DEFAULT_SIZE };
    controls.current.resize = { ...DEFAULT_SIZE };
    setWorld({ ...DEFAULT_SIZE });
  };
  const clear = () => { resetFormat(true); controls.current.clear = true; };
  // Generate a world from the seed field (empty = random seed); the seed that was used is shown in the status line
  const generate = () => { const n = parseInt(seed, 10); resetFormat(true); controls.current.generate = Number.isFinite(n) && n > 0 ? n : 0; };
  const generateDesert = () => {
    const current = worldRef.current;
    const width = Math.max(current.w, Math.min(1200, Math.floor(MAX_PIXELS / current.h)));
    const n = parseInt(seed, 10);
    controls.current.resize = { w: width, h: current.h };
    controls.current.generateDesert = Number.isFinite(n) && n > 0 ? n : 0;
    setWorld({ w: width, h: current.h });
  };
  const generateCityMap = () => {
    const w = 1200, h = 320; // lang und scrollbar, innerhalb von MAX_PIXELS
    const n = parseInt(seed, 10);
    controls.current.resize = { w, h };
    controls.current.generateCity = Number.isFinite(n) && n > 0 ? n : 0;
    setWorld({ w, h });
  };
  // Export pauses the simulation first, so the saved state is exactly what is on screen
  const exportSave = () => { setPaused(true); controls.current.paused = true; controls.current.exportReq = true; };
  const importSave = () => { fileRef.current?.click(); };
  // Neue, leere Welt in anderem Format/anderer Auflösung (die Rückfrage "Spielstand wird gelöscht" stellt die Seitenleiste vorher)
  const applyWorld = (w: number, h: number) => { controls.current.resize = { w, h }; setWorld({ w, h }); showNotice(`New world ${w}×${h}`); };
  const applyLoaded = (sim: import('./sim/engine').Sim, skipped: number, label: string) => {
    setPaused(true); controls.current.paused = true; // loaded worlds start paused
    controls.current.importSim = sim;
    const resized = sim.w !== worldRef.current.w || sim.h !== worldRef.current.h;
    setWorld({ w: sim.w, h: sim.h });
    showNotice(`Loaded ${label} (${sim.w}×${sim.h}${resized ? ', format adjusted' : ''}) · paused${skipped ? ` · ${skipped} invalid pixels skipped` : ''}`);
  };
  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow picking the same file again
    if (!file) return;
    try {
      const { sim, skipped } = await parseSnapshotFile(file);
      applyLoaded(sim, skipped, file.name);
    } catch (err) {
      showNotice(`Import failed: ${err instanceof SaveError ? err.message : 'file could not be read'}`);
    }
  };
  /** Speicherplatz aus dem Browser laden */
  const loadSlot = async (id: number) => {
    const r = await getSlot(id);
    if (!r) throw new Error('Save not found');
    try {
      const { sim, skipped } = await parseSnapshotBytes(await gunzip(r.data, r.gz));
      applyLoaded(sim, skipped, r.name);
    } catch (err) { throw new Error(err instanceof SaveError ? err.message : 'Save could not be read'); }
  };
  const pick = useCallback((k: string) => { setSelected(k); saveUi(slotRef.current, { selected: k }); }, []);
  const showNoticeRef = useRef<(m: string) => void>(() => {});
  // Die Welt wird ca. zweimal pro Sekunde vermessen, solange das Tutorial läuft
  useEffect(() => {
    controls.current.gameEvent = (e: GameEvent) => { setEvents((o) => (o.has(e) ? o : new Set(o).add(e))); };
    controls.current.gameTick = (sim) => { if (tutRef.current !== 'off') setCounts(worldCounts(sim)); };
    return () => { controls.current.gameEvent = null; controls.current.gameTick = null; };
  }, []);
  /** Welt aus dem Browser holen (Autosave) */
  const loadWorld = async (sl: string, emptyIfNone: boolean) => {
    try {
      const r = await getKV(`world.${sl}`);
      if (!r) { if (emptyIfNone) { resetFormat(); controls.current.clear = true; } return; }
      const { sim } = await parseSnapshotBytes(await gunzip(r.data, r.gz));
      controls.current.importSim = sim;
      setWorld({ w: sim.w, h: sim.h });
    } catch { if (emptyIfNone) { resetFormat(); controls.current.clear = true; } }
  };
  const saveWorld = (force?: boolean) => { const sl = slotRef.current; if (sl) controls.current.api?.saveAuto(`world.${sl}`).catch(() => {}); };
  useEffect(() => {
    const t = window.setInterval(() => saveWorld(), 15000);
    const vis = () => { if (document.visibilityState === 'hidden') saveWorld(); };
    const onHide = () => saveWorld(); window.addEventListener('pagehide', onHide); document.addEventListener('visibilitychange', vis);
    const first = window.setTimeout(() => { if (slotRef.current) loadWorld(slotRef.current, false); }, 400);
    return () => { window.clearInterval(t); window.clearTimeout(first); window.removeEventListener('pagehide', onHide); document.removeEventListener('visibilitychange', vis); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const tutCtx = useMemo<Ctx>(() => ({ counts, tool, size, selected, paused, view, ev: events }), [counts, tool, size, selected, paused, view, events]);
  // ── Welten verwalten: mehrere Spielstände (je eine Autosave-Welt), neu anlegen, wechseln, umbenennen, löschen ──
  const commitWl = (n: WorldList) => { wlRef.current = n; setWlState(n); saveWorlds(n); };
  const enter = (id: string) => { const sl = `${id}.sandbox`; slotRef.current = sl; const u = loadUi(sl); setSelected(u.selected || 'SAND'); setTabRaw((u.tab as Category) || 'powder'); loadWorld(sl, true); };
  const dropData = (id: string) => { deleteKVPrefix(`world.${id}.sandbox`).catch(() => {}); try { localStorage.removeItem(uiKey(`${id}.sandbox`)); localStorage.removeItem(`cellsibar.recent.${id}.sandbox`); } catch { /* ignore */ } };
  const worldsApi: WorldsApi = {
    list: wl.list, cur: wl.cur,
    switchTo: (id) => { if (id === wlRef.current.cur) return; saveWorld(true); commitWl({ ...wlRef.current, cur: id }); enter(id); showNotice(`World: ${wlRef.current.list.find((w) => w.id === id)?.name ?? ''}`); },
    create: () => { saveWorld(true); const id = `w${Date.now().toString(36)}`; const name = `World ${wlRef.current.list.length + 1}`; commitWl({ list: [...wlRef.current.list, { id, name }], cur: id }); enter(id); showNotice(`New world: ${name}`); },
    rename: (id, name) => { const n = name.trim().slice(0, 30); if (n) commitWl({ ...wlRef.current, list: wlRef.current.list.map((w) => (w.id === id ? { ...w, name: n } : w)) }); },
    remove: (id) => {
      const l = wlRef.current;
      if (l.list.length <= 1) { worldsApi.wipe(); return; }
      const rest = l.list.filter((w) => w.id !== id); let cur = l.cur;
      if (id === cur) { cur = rest[0].id; enter(cur); }
      commitWl({ list: rest, cur }); dropData(id); showNotice('World deleted');
    },
    /** Aktuelle Welt leeren und ihren gespeicherten Stand löschen */
    wipe: () => { resetFormat(); controls.current.clear = true; deleteKVPrefix(`world.${slotRef.current}`).catch(() => {}); showNotice('Current world cleared and its save deleted'); },
  };
  const act = (a: NonNullable<Controls['selAct']>) => { controls.current.selAct = a; };
  const undo = () => { controls.current.undoReq = true; };
  const redo = () => { controls.current.redoReq = true; };
  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(''), 4000);
  }, []);

  showNoticeRef.current = showNotice;

  // Ein Klick außerhalb eines Textfelds gibt den Fokus frei, damit die Tastenkürzel (Suche, Seed) wieder gelten
  useEffect(() => {
    const onDown = (e: PointerEvent) => { if (!(e.target instanceof HTMLInputElement)) { const a = document.activeElement; if (a instanceof HTMLInputElement) a.blur(); } };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement && e.target.type !== 'range') return;
      const k = e.key.toLowerCase();
      if (e.ctrlKey || e.metaKey) { // Strg/Cmd-Kürzel: Rückgängig, Wiederholen, Kopieren, Ausschneiden, Einfügen, Alles auswählen
        const m: Record<string, () => void> = { z: () => (e.shiftKey ? redo() : undo()), y: redo, c: () => act('copy'), x: () => act('cut'), v: () => act('paste'), a: () => { setTool('select'); act('selectAll'); } };
        if (m[k]) { e.preventDefault(); if (!e.repeat || k === 'z' || k === 'y') m[k](); }
        return;
      }
      if (k === '?' || k === 'h') { setHelpOpen((o) => !o); return; }
      if (k === '/') { e.preventDefault(); document.getElementById('el-search')?.focus(); return; }
      if (k === 'escape') { act('cancel'); return; }
      if (k === 'delete' || k === 'backspace') { act('delete'); return; }
      if (k === 's') { setTool('select'); return; }
      if (k === 'r') { act('rotate'); return; }
      if (k === 'm') { act(e.shiftKey ? 'flipV' : 'flipH'); return; }
      if (k === ' ') { e.preventDefault(); setPaused((p) => !p); }
      else if (k === 'f') step();
      else if (k === 'c') clear();
      else if (k === 'e') { if (!e.repeat) exportSave(); } // ignore key auto-repeat
      else if (k === 'i') { if (!e.repeat) importSave(); }
      else if (k === '1') setView('normal');
      else if (k === '2') setViewG('heat');
      else if (k === '3') setViewG('pressure');
      else if (k === '4') setViewG('flow');
      else if (k === 'v') { const on = !controls.current.gfx.fx; setGfx({ fx: on }); showNotice(`Graphics effects ${on ? 'on' : 'off'}`); }
      else if (k === 'n') { const on = !controls.current.gfx.night; setGfx({ night: on }); showNotice(on ? 'Night' : 'Day'); }
      else if (k === 'g') generate();
      else if (k === 'b') setTool('brush');
      else if (k === 'l') setTool('line');
      else if (k === 'o') setTool('circle');
      else if (k === 'z') setTool('zoom');
      else if (k === '0') controls.current.zoomReset = true;
      else if (k === '[') bumpSize(-1);
      else if (k === ']') bumpSize(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bumpSize, seed]);

  const pr = status.probe;
  // zurück zum Hauptbildschirm: Welt vorher sichern
  const toMenu = async () => { try { await controls.current.api?.saveAuto(`world.${slotRef.current}`); } catch { /* ignore */ } onMenu(); };
  return (
    <div className="flex h-full flex-col bg-background">
      <button onClick={toMenu} className="fixed left-2 top-6 z-20 rounded bg-black/70 px-2 py-0.5 text-xs text-white hover:bg-black">☰ Main menu</button>
      <div className="pointer-events-none fixed left-2 top-1.5 z-10 font-mono text-[10px] text-white/50">
        {status.fps} FPS · {status.count.toLocaleString('en-US')}
        {pr && ` · ${pr.key === 'NONE' ? 'Air' : pr.key} ${pr.temp.toFixed(0)} °C · ${pr.density < 10 ? pr.density.toFixed(2) : pr.density.toFixed(0)} kg/m³ · P ${pr.pressure.toFixed(1)}${pr.info ? ` · ${pr.info}` : ''}`}
        {paused && ' · PAUSE'}
      </div>
      {notice && <div className="pointer-events-none fixed left-1/2 top-2 z-30 max-w-[90vw] -translate-x-1/2 rounded-full bg-black/80 px-3 py-1 text-center text-xs text-white shadow-lg">{notice}</div>}
      {status.battle && (
        <div className="pointer-events-none flex justify-center gap-4 border-b border-border px-2 py-0.5 font-mono text-[10px]">
          {([1, 2] as const).map((team) => { const t = status.battle!.teams[team]; return (
            <span key={team} style={{ color: team === 1 ? '#53cfff' : '#ff4a4a' }}>Team {team}: {t.fit} fit · {t.wounded} wounded · {t.lost} lost · {t.flags}/3 flags</span>
          ); })}
          {status.battle.winner !== undefined && <span className="font-bold text-foreground">{status.battle.winner ? `Team ${status.battle.winner} wins!` : 'Draw'}</span>}
        </div>
      )}
      {status.pasting && (
        <div className="fixed left-1/2 top-10 z-30 flex -translate-x-1/2 items-center gap-1.5 rounded-lg border border-border bg-popover px-2 py-1 text-xs text-popover-foreground shadow-lg">
          <span className="mr-1">Paste: click in the world to place</span>
          <button onClick={() => act('rotate')} title="Rotate (R)" className="rounded bg-secondary px-2 py-0.5 text-sm hover:bg-accent">↻</button>
          <button onClick={() => act('flipH')} title="Mirror left–right (M)" className="rounded bg-secondary px-2 py-0.5 text-sm hover:bg-accent">⇋</button>
          <button onClick={() => act('flipV')} title="Flip top–bottom (Shift+M)" className="rounded bg-secondary px-2 py-0.5 text-sm hover:bg-accent">⇅</button>
          <button onClick={() => act('cancel')} title="End paste mode (Esc)" className="rounded bg-primary px-2.5 py-0.5 font-medium text-primary-foreground">Done</button>
        </div>
      )}
      {tut !== 'off' && <Tutorial key={tut} setHl={setHl} step={tut} setStep={setTut} ctx={tutCtx} notice={showNotice} />}
      {helpOpen && <Help onClose={() => setHelpOpen(false)} onTutorial={() => { restartTutorial(); setEvents(new Set()); setTut(0); setHelpOpen(false); }} onUse={(k, c) => { setTab(c); pick(k); setHelpOpen(false); }} />}
      <input ref={fileRef} type="file" accept=".gz,.json,application/json,application/gzip" className="hidden" onChange={onFile} />
      <div className="flex min-h-0 flex-1">
        <SimCanvas controls={controls} onStatus={setStatus} onSize={bumpSize} onNotice={showNotice}
          onFxAutoOff={() => { setGfx({ fx: false }); showNotice('Graphics effects turned off to keep the frame rate (V turns them back on)'); }} />
        <SideBar expert={expert} status={status} act={act} undo={undo} redo={redo} airMode={airMode} setAirMode={setAirMode} controls={controls} loadSlot={loadSlot} exportSave={exportSave} importSave={importSave} notice={showNotice} worlds={worldsApi}
          tool={tool} setTool={setTool} clear={clear} seed={seed} setSeed={setSeed} generate={generate} generateDesert={generateDesert} generateCity={generateCityMap} world={world} applyWorld={applyWorld} gfx={gfxEff} setGfx={setGfx} edges={edges} setEdges={setEdges} />
      </div>
      <Toolbar expert={expert} setExpert={setExpert} key={slot} zoomBy={(f) => { controls.current.zoomBy = f; }} recentKey={`cellsibar.recent.${slot || 'x'}`} tool={tool} setTool={setTool} resetZoom={() => { controls.current.zoomReset = true; }} tab={tab} setTab={setTab} selected={selected} setSelected={pick}
        unitType={unitType} setUnitType={setUnitType} unitTeam={unitTeam} setUnitTeam={setUnitTeam} orders={orders} setOrder={setOrder} commandSelected={(mode) => controls.current.api?.commandSelected(mode) ?? false} mergeSelected={() => controls.current.api?.mergeSelected()} startBattle={() => controls.current.api?.startBattle()}
        logicCfg={logicCfg} setLogicCfg={(k, r) => setLogicCfg((c) => ({ ...c, [k]: r }))}
        size={size} setSize={setSize} paused={paused} togglePause={() => setPaused((p) => !p)}
        step={step} exportSave={exportSave} importSave={importSave} help={() => setHelpOpen(true)} view={view} setView={setViewG} />
    </div>
  );
}
