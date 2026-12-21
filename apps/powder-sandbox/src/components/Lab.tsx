import { useState } from 'react';
import { ELEMENTS } from '../sim/elements';
import { LOGIC_KINDS, Rule } from '../sim/logic';
import LogicPanel from './LogicPanel';
import PeriodicTable from './PeriodicTable';
import TuningPanel from './TuningPanel';

type LabTab = 'periodic' | 'physics' | 'logic';

/** Expert Laboratory: Periodensystem, Physik-Regler und Logikgatter – aus der Standardleiste ausgelagert */
export default function Lab({ selected, setSelected, logicCfg, setLogicCfg, expert, setExpert, onClose }: {
  selected: string; setSelected: (k: string) => void;
  logicCfg: Record<string, Rule>; setLogicCfg: (kind: string, r: Rule) => void;
  expert: boolean; setExpert: (v: boolean) => void; onClose: () => void;
}) {
  const [tab, setTab] = useState<LabTab>('periodic');
  const [kind, setKind] = useState<string>(LOGIC_KINDS.includes(selected as never) ? selected : LOGIC_KINDS[0]);
  const tabs: [LabTab, string][] = [['periodic', 'Periodic Table'], ['physics', 'Physics Tuning'], ['logic', 'Logic Gates']];
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-3" onPointerDown={onClose}>
      <div onPointerDown={(e) => e.stopPropagation()} className="cs-pop flex max-h-[88vh] w-full max-w-3xl flex-col rounded-2xl border border-white/10 bg-card/95 shadow-2xl backdrop-blur-md">
        <div className="flex items-center gap-2 border-b border-border px-4 py-2">
          <div className="flex-1">
            <div className="text-sm font-semibold">Expert Laboratory</div>
            <div className="text-[11px] text-muted-foreground">Advanced tools for chemistry, physics and machines</div>
          </div>
          <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-muted-foreground" title="Show every material category and the full list in the material bar">
            <input type="checkbox" checked={expert} onChange={(e) => setExpert(e.target.checked)} className="accent-primary" /> Show all materials in the bar
          </label>
          <button onClick={onClose} className="cs-press cs-touch px-2 text-lg leading-none text-muted-foreground hover:text-foreground" title="Close (Esc)">×</button>
        </div>
        <div className="flex gap-1 px-3 pt-2 text-xs">
          {tabs.map(([id, label]) => (
            <button key={id} onClick={() => setTab(id)} className={`cs-press cs-tab rounded-lg px-3 py-1 ${tab === id ? 'bg-primary font-medium text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}>{label}</button>
          ))}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          {tab === 'periodic' && (<><p className="mb-2 text-[11px] text-muted-foreground">All 118 elements for advanced chemistry. Click one to paint with it.</p><PeriodicTable selected={selected} setSelected={(k) => { setSelected(k); onClose(); }} /></>)}
          {tab === 'physics' && <TuningPanel />}
          {tab === 'logic' && (
            <div>
              <p className="mb-2 text-[11px] text-muted-foreground">Logic parts work together with wires and batteries. Pick one, set its rule, then paint it.</p>
              <div className="mb-2 flex flex-wrap gap-1">
                {LOGIC_KINDS.map((k) => {
                  const e = ELEMENTS.find((x) => x.key === k);
                  return (
                    <button key={k} onClick={() => { setKind(k); setSelected(k); }} className={`cs-press cs-touch rounded-lg border px-2.5 py-1 text-xs ${selected === k ? 'border-primary bg-primary/15' : 'border-border'}`}>
                      <span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full align-middle" style={{ background: e ? `rgb(${e.color.join(',')})` : '#888' }} />{e?.name ?? k}
                    </button>
                  );
                })}
              </div>
              {logicCfg[kind] && <LogicPanel kind={kind} rule={logicCfg[kind]} onChange={(r) => setLogicCfg(kind, r)} />}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
