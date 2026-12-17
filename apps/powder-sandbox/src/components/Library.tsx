import { useCallback, useEffect, useRef, useState } from 'react';
import { cn } from '@project/components/lib/utils';
import { Controls } from './SimCanvas';
import { MAX_SLOTS, SlotMeta, TemplateMeta, deleteSlot, deleteTemplate, getSlot, getTemplate, gunzip, listSlots, listTemplates } from '../sim/store';
import { unpackClip } from '../sim/clipboard';

interface Props {
  controls: React.MutableRefObject<Controls>;
  onClose: () => void;
  loadSlot: (id: number) => Promise<void>;
  exportSave: () => void; importSave: () => void;
  notice: (msg: string) => void;
  hasSel: boolean; hasClip: boolean;
}

const kb = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const when = (t: number) => new Date(t).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' });
const stamp = () => { const d = new Date(), p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`; };

/** Fenster "Library": Speicherplätze im Browser (laden, überschreiben, löschen, als Datei laden), Datei-Export/Import und Vorlagen */
export default function Library(p: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<'slots' | 'templates'>('slots');
  const [slots, setSlots] = useState<SlotMeta[]>([]);
  const [tpls, setTpls] = useState<TemplateMeta[]>([]);
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  /** Zweiter Klick bestätigt: "<aktion>:<id>" */
  const [armed, setArmed] = useState('');

  const refresh = useCallback(async () => {
    try { setSlots(await listSlots()); setTpls(await listTemplates()); setErr(''); }
    catch { setErr('Browser storage is not available (private window?). Export/Import files still work.'); }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => {
    const onDown = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node) && !(e.target as Element).closest?.('[data-sidebar]')) p.onClose(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !(e.target instanceof HTMLInputElement)) p.onClose(); };
    window.addEventListener('pointerdown', onDown); window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('pointerdown', onDown); window.removeEventListener('keydown', onKey); };
  }, [p]);

  const run = async (fn: () => Promise<void>, ok?: string) => {
    if (busy) return; setBusy(true); setArmed('');
    try { await fn(); if (ok) p.notice(ok); await refresh(); } catch (e) { setErr(e instanceof Error ? e.message : 'Failed'); }
    setBusy(false);
  };
  const arm = (key: string, go: () => void) => { if (armed === key) { setArmed(''); go(); } else setArmed(key); };

  const saveSlot = (id?: number, nm?: string) => run(async () => {
    const api = p.controls.current.api; if (!api) throw new Error('World not ready');
    await api.saveSlot(nm ?? (name.trim() || `World ${when(Date.now())}`), id); setName('');
  }, 'Saved to browser');
  const downloadSlot = (id: number, nm: string) => run(async () => {
    const r = await getSlot(id); if (!r) return;
    const blob = new Blob([r.data as BlobPart], { type: r.gz ? 'application/gzip' : 'application/json' });
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = `powder-sandbox-${nm.replace(/[^\w-]+/g, '_') || 'world'}-${stamp()}${r.gz ? '.json.gz' : '.json'}`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
  });
  const saveTemplate = () => run(async () => {
    const api = p.controls.current.api; if (!api) throw new Error('World not ready');
    const ok = await api.saveTemplate(name.trim() || `Template ${stamp()}`);
    if (!ok) throw new Error('Select an area (S tool) and copy it first');
    setName('');
  }, 'Template saved');
  const useTemplate = (id: number) => run(async () => {
    const r = await getTemplate(id); if (!r) return;
    const clip = unpackClip({ w: r.w, h: r.h, keys: r.keys, data: (await gunzip(r.data, r.gz)).slice().buffer });
    if (!clip) throw new Error('Template is damaged');
    p.controls.current.pasteClip = clip; p.onClose();
  });

  const chip = (a: boolean) => cn('flex-1 rounded px-1.5 py-0.5 text-[11px] transition-colors', a ? 'bg-primary text-primary-foreground font-medium' : 'bg-secondary text-muted-foreground hover:text-foreground');
  const btn = 'rounded bg-secondary px-1.5 py-0.5 text-[10px] hover:bg-accent disabled:opacity-40';
  const warn = 'rounded bg-destructive px-1.5 py-0.5 text-[10px] font-medium text-destructive-foreground';

  return (
    <div ref={ref} className="absolute bottom-1 right-full z-20 mr-1 max-h-[calc(100%-0.5rem)] w-72 overflow-y-auto rounded border border-border bg-popover p-2.5 text-xs text-popover-foreground shadow-lg">
      <div className="mb-2 flex gap-1">
        <button onClick={() => setTab('slots')} className={chip(tab === 'slots')}>Saves</button>
        <button onClick={() => setTab('templates')} className={chip(tab === 'templates')}>Templates</button>
      </div>
      {err && <div className="mb-2 rounded border border-destructive/60 bg-destructive/10 p-1.5 text-[11px]">{err}</div>}
      <div className="mb-2 flex gap-1">
        <input value={name} onChange={(e) => setName(e.target.value.slice(0, 40))} placeholder={tab === 'slots' ? 'name (optional)' : 'template name'}
          className="h-6 min-w-0 flex-1 rounded border border-border bg-background px-1.5 text-[11px]" />
        {tab === 'slots'
          ? <button disabled={busy || slots.length >= MAX_SLOTS} onClick={() => saveSlot()} className="rounded bg-primary px-2 text-[11px] font-medium text-primary-foreground disabled:opacity-40" title="Save the current world in this browser">Save</button>
          : <button disabled={busy || !(p.hasSel || p.hasClip)} onClick={saveTemplate} className="rounded bg-primary px-2 text-[11px] font-medium text-primary-foreground disabled:opacity-40" title="Save the copied area (or the current selection) as a template">Save</button>}
      </div>
      {tab === 'slots' ? (
        <>
          <div className="mb-2 flex gap-1">
            <button className={cn(btn, 'flex-1')} onClick={p.exportSave} title="Download the world as a file (E)">Export file</button>
            <button className={cn(btn, 'flex-1')} onClick={p.importSave} title="Load a world from a file (I)">Import file</button>
          </div>
          {slots.length === 0 && <div className="text-[11px] text-muted-foreground">No saves yet. Saves stay in this browser ({MAX_SLOTS} slots max).</div>}
          <div className="flex flex-col gap-1.5">
            {slots.map((s) => (
              <div key={s.id} className="flex gap-1.5 rounded border border-border p-1">
                {s.thumb ? <img src={s.thumb} alt="" className="h-12 w-16 shrink-0 rounded bg-black object-contain" style={{ imageRendering: 'pixelated' }} /> : <div className="h-12 w-16 shrink-0 rounded bg-black" />}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[11px] font-medium" title={s.name}>{s.name}</div>
                  <div className="truncate text-[10px] text-muted-foreground">{when(s.date)} · {s.w}×{s.h} · {kb(s.bytes)}</div>
                  <div className="mt-0.5 flex flex-wrap gap-1">
                    <button className={armed === `load:${s.id}` ? warn : btn} disabled={busy} onClick={() => arm(`load:${s.id}`, () => run(() => p.loadSlot(s.id)))} title="Replaces the current world">{armed === `load:${s.id}` ? 'Replace?' : 'Load'}</button>
                    <button className={armed === `over:${s.id}` ? warn : btn} disabled={busy} onClick={() => arm(`over:${s.id}`, () => saveSlot(s.id, s.name))} title="Overwrite this save with the current world">{armed === `over:${s.id}` ? 'Sure?' : 'Overwrite'}</button>
                    <button className={btn} disabled={busy} onClick={() => downloadSlot(s.id, s.name)} title="Download this save as a file to share it">File</button>
                    <button className={armed === `del:${s.id}` ? warn : btn} disabled={busy} onClick={() => arm(`del:${s.id}`, () => run(() => deleteSlot(s.id)))}>{armed === `del:${s.id}` ? 'Sure?' : 'Delete'}</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      ) : (
        <>
          <div className="mb-2 text-[11px] text-muted-foreground">Select an area (S), copy it (Ctrl+C), then save it here. Insert later with “Paste”: R rotates, M mirrors.</div>
          {tpls.length === 0 && <div className="text-[11px] text-muted-foreground">No templates yet.</div>}
          <div className="flex flex-col gap-1.5">
            {tpls.map((t) => (
              <div key={t.id} className="flex gap-1.5 rounded border border-border p-1">
                {t.thumb ? <img src={t.thumb} alt="" className="h-12 w-16 shrink-0 rounded bg-black object-contain" style={{ imageRendering: 'pixelated' }} /> : <div className="h-12 w-16 shrink-0 rounded bg-black" />}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[11px] font-medium" title={t.name}>{t.name}</div>
                  <div className="truncate text-[10px] text-muted-foreground">{t.w}×{t.h} · {when(t.date)}</div>
                  <div className="mt-0.5 flex gap-1">
                    <button className={btn} disabled={busy} onClick={() => useTemplate(t.id)} title="Insert: click in the world to place">Paste</button>
                    <button className={armed === `dt:${t.id}` ? warn : btn} disabled={busy} onClick={() => arm(`dt:${t.id}`, () => run(() => deleteTemplate(t.id)))}>{armed === `dt:${t.id}` ? 'Sure?' : 'Delete'}</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
