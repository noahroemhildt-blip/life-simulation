import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import SimCanvas, { AirMode, Controls, GfxSettings, Status, Tool, ViewMode, WORLD_H, WORLD_W } from './components/SimCanvas';
import SideBar from './components/SideBar';
import Toolbar from './components/Toolbar';
import Help from './components/Help';
import { Category } from './sim/elements';
import { LOGIC_KINDS, Rule, defaultRule } from './sim/logic';
import { parseSnapshotBytes, parseSnapshotFile, SaveError } from './sim/exportState';
import { deleteKVPrefix, getKV, getSlot, gunzip } from './sim/store';
import { loadTune } from './sim/tuning';
import { ELEMENTS } from './sim/elements';
import StartScreen from './components/StartScreen';
import GamePanel from './components/GamePanel';
import ObjectiveCard from './components/ObjectiveCard';
import { GameEvent, BUNDLES } from './game/missions';
import { Mode, Profile, currentMission, currentProfileId, loadProfiles, newProfile, saveProfiles, setCurrentProfileId, unlockedSet } from './game/progress';
import { CondInfo, complete, condParts, finishedMissions, recordEvent, worldStats } from './game/runner';

// Physik-Regler (Zahnrad → Physics tuning): gespeicherte Werte vor dem ersten Schritt übernehmen
loadTune();

const uiKey = (slot: string) => `cellsibar.ui.${slot}`;
function loadUi(slot: string): { selected?: string; tab?: string } {
  if (!slot) return {};
  try { const o = JSON.parse(localStorage.getItem(uiKey(slot)) || '{}'); return { selected: typeof o.selected === 'string' ? o.selected : undefined, tab: typeof o.tab === 'string' ? o.tab : undefined }; } catch { return {}; }
}
function saveUi(slot: string, v: { selected?: string; tab?: string }) {
  if (!slot) return;
  try { localStorage.setItem(uiKey(slot), JSON.stringify({ ...loadUi(slot), ...v })); } catch { /* ignore */ }
}

export default function App() {
  // Pro Spieler und Modus: zuletzt gewähltes Material und Kategorie, zuletzt benutzte Stoffe, Welt (Autosave)
  const initSlot = (() => { const l = loadProfiles(), id = currentProfileId(), p = l.find((x) => x.id === id); return p ? `${p.id}.${p.mode}` : ''; })();
  const [tab, setTabRaw] = useState<Category>(() => (loadUi(initSlot).tab as Category) || 'powder');
  const [selected, setSelected] = useState(() => loadUi(initSlot).selected || 'SAND');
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
  // ── Kampagne: Spielerprofile (lokal im Browser), Modus, Fortschritt ──
  const [profiles, setProfiles] = useState<Profile[]>(() => loadProfiles());
  const [curId, setCurId] = useState<string | null>(() => { const id = currentProfileId(); return id && loadProfiles().some((p) => p.id === id) ? id : null; });
  const [mode, setMode] = useState<Mode>(() => loadProfiles().find((p) => p.id === currentProfileId())?.mode ?? 'campaign');
  const [menuOpen, setMenuOpen] = useState(() => !currentProfileId() || !loadProfiles().some((p) => p.id === currentProfileId()));
  const [gameOpen, setGameOpen] = useState(false);
  const [expert, setExpertRaw] = useState(() => { try { return localStorage.getItem('cellsibar.expert') === '1'; } catch { return false; } });
  const setExpert = (v: boolean) => { setExpertRaw(v); try { localStorage.setItem('cellsibar.expert', v ? '1' : '0'); } catch { /* ignore */ } if (!v && controls.current.tool === 'select') setTool('brush'); };
  const [parts, setParts] = useState<CondInfo[]>([]);
  const profilesRef = useRef(profiles); profilesRef.current = profiles;
  const curRef = useRef(curId); curRef.current = curId;
  const modeRef = useRef(mode); modeRef.current = mode;
  const profile = profiles.find((p) => p.id === curId) ?? null;
  const campaign = mode === 'campaign' && !!profile;
  /** Spielstand ändern und speichern (nur Kampagne verändert den Fortschritt) */
  const commitProgress = useCallback((fn: (p: Profile) => void) => {
    const list = profilesRef.current.map((p) => (p.id === curRef.current ? { ...p, progress: { ...p.progress, done: [...p.progress.done], bought: [...p.progress.bought], ev: [...p.progress.ev] } } : p));
    const me = list.find((p) => p.id === curRef.current);
    if (!me) return;
    fn(me); profilesRef.current = list; setProfiles(list); saveProfiles(list);
  }, []);
  const slot = profile ? `${profile.id}.${mode}` : '';
  const slotRef = useRef(slot); slotRef.current = slot;
  const setTab = useCallback((c: Category) => { setTabRaw(c); saveUi(slotRef.current, { tab: c }); }, []);
  const unlocked = useMemo(() => (campaign && profile ? unlockedSet(profile.progress) : null), [campaign, profile]);
  const locked = useMemo<ReadonlySet<string> | null>(() => (unlocked ? new Set(ELEMENTS.filter((e) => !e.hidden && !unlocked.has(e.key)).map((e) => e.key)) : null), [unlocked]);
  const mission = campaign && profile ? currentMission(profile.progress) : null;
  const hl = mission?.need ?? [];
  const controls = useRef<Controls>({ airMode, selected, tool, size, paused, view, gfx: gfxEff, stepOnce: false, clear: false, exportReq: false, importSim: null, generate: null });
  const fileRef = useRef<HTMLInputElement>(null);
  const worldRef = useRef(world);
  worldRef.current = world;

  useEffect(() => { Object.assign(controls.current, { airMode, selected, tool, size, paused, view, gfx: gfxEff, logicRule: logicCfg[selected], locked }); }, [airMode, selected, tool, size, paused, view, gfxEff, logicCfg, locked]);

  const setSize = useCallback((n: number) => setSizeState(Math.max(1, Math.min(30, n))), []);
  const bumpSize = useCallback((d: number) => setSizeState((s) => Math.max(1, Math.min(30, s + d))), []);
  const setViewG = useCallback((v: ViewMode) => {
    setView(v);
    const ev = v === 'heat' ? 'view_heat' : v === 'pressure' ? 'view_pressure' : v === 'flow' ? 'view_wind' : null;
    if (ev) controls.current.gameEvent?.(ev);
  }, []);
  const step = () => { setPaused(true); controls.current.paused = true; controls.current.stepOnce = true; };
  const clear = () => { controls.current.clear = true; };
  // Generate a world from the seed field (empty = random seed); the seed that was used is shown in the status line
  const generate = () => { const n = parseInt(seed, 10); controls.current.generate = Number.isFinite(n) && n > 0 ? n : 0; };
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
  const pick = useCallback((k: string) => {
    if (locked?.has(k)) { showNoticeRef.current(`${ELEMENTS.find((e) => e.key === k)?.name ?? k} is locked – finish missions or buy research (🏆) to unlock it`); return; }
    setSelected(k); saveUi(slotRef.current, { selected: k });
  }, [locked]);
  const showNoticeRef = useRef<(m: string) => void>(() => {});
  // Die Welt wird ca. zweimal pro Sekunde vermessen: erledigte Aufgaben verbuchen, Anzeige der Teilziele aktualisieren
  useEffect(() => {
    controls.current.gameEvent = (e: GameEvent) => { if (modeRef.current === 'campaign' && curRef.current) { const me = profilesRef.current.find((p) => p.id === curRef.current); if (me && recordEvent({ ...me.progress, ev: [...me.progress.ev] }, e)) commitProgress((p) => { recordEvent(p.progress, e); }); } };
    controls.current.gameTick = (sim) => {
      if (modeRef.current !== 'campaign' || !curRef.current) return;
      const me = profilesRef.current.find((p) => p.id === curRef.current);
      if (!me) return;
      const st = worldStats(sim);
      const done = finishedMissions(me.progress, st);
      if (done.length) {
        const before = unlockedSet(me.progress);
        commitProgress((p) => { for (const m of done) complete(p.progress, m); });
        const after = unlockedSet(profilesRef.current.find((p) => p.id === curRef.current)!.progress);
        const fresh = [...after].filter((k) => !before.has(k)).map((k) => ELEMENTS.find((e) => e.key === k)?.name ?? k);
        showNoticeRef.current(`Mission done: ${done.map((m) => m.title).join(', ')} · +${done.reduce((a, m) => a + m.rp, 0)} RP${fresh.length ? ` · unlocked: ${fresh.slice(0, 6).join(', ')}${fresh.length > 6 ? ` +${fresh.length - 6}` : ''}` : ''}`);
      }
      const cur = currentMission(profilesRef.current.find((p) => p.id === curRef.current)!.progress);
      setParts(cur ? condParts(cur.cond, st, new Set(profilesRef.current.find((p) => p.id === curRef.current)!.progress.ev)) : []);
    };
    return () => { controls.current.gameEvent = null; controls.current.gameTick = null; };
  }, [commitProgress]);
  // Das gewählte Material muss freigeschaltet sein
  useEffect(() => { if (locked?.has(selected)) setSelected('SAND'); }, [locked, selected]);
  const buy = (id: string) => commitProgress((p) => { const b = BUNDLES.find((x) => x.id === id); if (b && !p.progress.bought.includes(id) && p.progress.rp - p.progress.spent >= b.cost) { p.progress.bought.push(id); p.progress.spent += b.cost; } });
  /** Welt dieses Spielers und Modus aus dem Browser holen; ohne Autosave beginnt (beim Wechsel) eine leere Welt */
  const loadWorld = async (sl: string, emptyIfNone: boolean) => {
    try {
      const r = await getKV(`world.${sl}`);
      if (!r) { if (emptyIfNone) controls.current.clear = true; return; }
      const { sim } = await parseSnapshotBytes(await gunzip(r.data, r.gz));
      controls.current.importSim = sim;
      setWorld({ w: sim.w, h: sim.h });
    } catch { if (emptyIfNone) controls.current.clear = true; }
  };
  const saveWorld = (force?: boolean) => { const sl = slotRef.current; if (sl && (force === true || !menuOpenRef.current)) controls.current.api?.saveAuto(`world.${sl}`).catch(() => {}); };
  const menuOpenRef = useRef(menuOpen); menuOpenRef.current = menuOpen;
  useEffect(() => {
    const t = window.setInterval(() => saveWorld(), 15000);
    const vis = () => { if (document.visibilityState === 'hidden') saveWorld(); };
    const onHide = () => saveWorld(); window.addEventListener('pagehide', onHide); document.addEventListener('visibilitychange', vis);
    const first = window.setTimeout(() => { if (slotRef.current && !menuOpenRef.current) loadWorld(slotRef.current, false); }, 400);
    return () => { window.clearInterval(t); window.clearTimeout(first); window.removeEventListener('pagehide', onHide); document.removeEventListener('visibilitychange', vis); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const play = (id: string, m: Mode) => {
    const next = `${id}.${m}`;
    if (slotRef.current && slotRef.current !== next) saveWorld(true); // Welt des bisherigen Spielers/Modus sichern (der Schnappschuss entsteht sofort)
    if (slotRef.current !== next || menuOpenRef.current) { const u = loadUi(next); setSelected(u.selected || 'SAND'); setTabRaw((u.tab as Category) || 'powder'); if (slotRef.current !== next) loadWorld(next, true); }
    setCurId(id); setCurrentProfileId(id); setMode(m); setMenuOpen(false); setGameOpen(false);
    commitProgressFor(id, (p) => { p.mode = m; });
  };
  const commitProgressFor = (id: string, fn: (p: Profile) => void) => { curRef.current = id; commitProgress(fn); };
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
      if (k === 't' && campaign) { setGameOpen((o) => !o); return; }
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
  }, [bumpSize, seed, campaign]);

  const pr = status.probe;
  return (
    <div className="flex h-full flex-col bg-background">
      <div className="pointer-events-none fixed left-2 top-1.5 z-10 font-mono text-[10px] text-white/50">
        {status.fps} FPS · {status.count.toLocaleString('en-US')}
        {pr && ` · ${pr.key === 'NONE' ? 'Air' : pr.key} ${pr.temp.toFixed(0)} °C · ${pr.density < 10 ? pr.density.toFixed(2) : pr.density.toFixed(0)} kg/m³ · P ${pr.pressure.toFixed(1)}${pr.info ? ` · ${pr.info}` : ''}`}
        {paused && ' · PAUSE'}
      </div>
      {notice && <div className="pointer-events-none fixed left-1/2 top-2 z-30 max-w-[90vw] -translate-x-1/2 rounded-full bg-black/80 px-3 py-1 text-center text-xs text-white shadow-lg">{notice}</div>}
      {status.pasting && (
        <div className="fixed left-1/2 top-10 z-30 flex -translate-x-1/2 items-center gap-1.5 rounded-lg border border-border bg-popover px-2 py-1 text-xs text-popover-foreground shadow-lg">
          <span className="mr-1">Paste: click in the world to place</span>
          <button onClick={() => act('rotate')} title="Rotate (R)" className="rounded bg-secondary px-2 py-0.5 text-sm hover:bg-accent">↻</button>
          <button onClick={() => act('flipH')} title="Mirror left–right (M)" className="rounded bg-secondary px-2 py-0.5 text-sm hover:bg-accent">⇋</button>
          <button onClick={() => act('flipV')} title="Flip top–bottom (Shift+M)" className="rounded bg-secondary px-2 py-0.5 text-sm hover:bg-accent">⇅</button>
          <button onClick={() => act('cancel')} title="End paste mode (Esc)" className="rounded bg-primary px-2.5 py-0.5 font-medium text-primary-foreground">Done</button>
        </div>
      )}
      {menuOpen && (
        <StartScreen profiles={profiles} onPlay={play}
          onCreate={(name) => { const np = newProfile(name); const l = [...profilesRef.current, np]; profilesRef.current = l; setProfiles(l); saveProfiles(l); return np.id; }}
          onDelete={(id) => { deleteKVPrefix(`world.${id}.`).catch(() => {}); for (const m of ['campaign', 'sandbox']) { try { localStorage.removeItem(uiKey(`${id}.${m}`)); localStorage.removeItem(`cellsibar.recent.${id}.${m}`); } catch { /* ignore */ } } const l = profilesRef.current.filter((p) => p.id !== id); profilesRef.current = l; setProfiles(l); saveProfiles(l); if (curRef.current === id) { setCurId(null); setCurrentProfileId(null); } }} />
      )}
      {campaign && !menuOpen && !gameOpen && <ObjectiveCard mission={mission} parts={parts} onOpen={() => setGameOpen(true)} />}
      {campaign && profile && gameOpen && <GamePanel progress={profile.progress} onBuy={buy} onClose={() => setGameOpen(false)} onMenu={() => { setGameOpen(false); setMenuOpen(true); }} />}
      {!campaign && profile && !menuOpen && <button onClick={() => setMenuOpen(true)} className="fixed right-20 top-1.5 z-10 rounded bg-black/60 px-2 py-0.5 text-[10px] text-white/70 hover:text-white">Sandbox · menu</button>}
      {helpOpen && <Help onClose={() => setHelpOpen(false)} />}
      <input ref={fileRef} type="file" accept=".gz,.json,application/json,application/gzip" className="hidden" onChange={onFile} />
      <div className="flex min-h-0 flex-1">
        <SimCanvas controls={controls} onStatus={setStatus} onSize={bumpSize} onNotice={showNotice}
          onFxAutoOff={() => { setGfx({ fx: false }); showNotice('Graphics effects turned off to keep the frame rate (V turns them back on)'); }} />
        <SideBar expert={expert} status={status} act={act} undo={undo} redo={redo} airMode={airMode} setAirMode={setAirMode} controls={controls} loadSlot={loadSlot} exportSave={exportSave} importSave={importSave} notice={showNotice} openGame={campaign ? () => setGameOpen(true) : undefined}
          tool={tool} setTool={setTool} clear={clear} seed={seed} setSeed={setSeed} generate={generate} world={world} applyWorld={applyWorld} gfx={gfxEff} setGfx={setGfx} />
      </div>
      <Toolbar expert={expert} setExpert={setExpert} key={slot} zoomBy={(f) => { controls.current.zoomBy = f; }} recentKey={`cellsibar.recent.${slot || 'x'}`} tool={tool} setTool={setTool} resetZoom={() => { controls.current.zoomReset = true; }} tab={tab} setTab={setTab} selected={selected} setSelected={pick} locked={locked} hl={hl}
        logicCfg={logicCfg} setLogicCfg={(k, r) => setLogicCfg((c) => ({ ...c, [k]: r }))}
        size={size} setSize={setSize} paused={paused} togglePause={() => setPaused((p) => !p)}
        step={step} exportSave={exportSave} importSave={importSave} help={() => setHelpOpen(true)} view={view} setView={setViewG} />
    </div>
  );
}
