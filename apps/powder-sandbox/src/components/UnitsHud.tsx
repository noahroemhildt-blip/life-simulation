/** Einheiten-Menüs an den Bildschirmrändern: rechts Blau, links Rot, oben die Trupp-Banner, unten Befehle. */
import { useEffect, useState, type MutableRefObject } from 'react';
import { cn } from '@project/components/lib/utils';
import type { Controls } from './SimCanvas';
import { SQUADS, VEHICLE_NAMES, type CombatTeam, type DeployKind, type OrderMode, type Orders, type SquadInfo } from '../sim/warfare';

interface Props {
  controls: MutableRefObject<Controls>;
  unitType: DeployKind; setUnitType: (kind: DeployKind) => void;
  unitTeam: CombatTeam; setUnitTeam: (team: CombatTeam) => void;
  orders: Orders; setOrder: (team: CombatTeam, mode: OrderMode) => void;
}

const DEPLOY: [DeployKind, string, string][] = [
  ...Object.entries(SQUADS).map(([id, s]) => [id as DeployKind, s.name, `${s.members.length} soldiers`] as [DeployKind, string, string]),
  ...Object.entries(VEHICLE_NAMES).map(([id, name]) => [id as DeployKind, name, 'single'] as [DeployKind, string, string]),
];
const ORDERS: [OrderMode, string][] = [['attack', 'Attack'], ['hold', 'Hold'], ['retreat', 'Retreat'], ['move', 'Move'], ['bunker', 'Bunker']];
const TEAM = {
  1: { name: 'BLUE', box: 'border-sky-400/70 text-sky-100', on: 'bg-sky-500/60', off: 'bg-sky-950/70' },
  2: { name: 'RED', box: 'border-red-400/70 text-red-100', on: 'bg-red-500/60', off: 'bg-red-950/70' },
} as const;

export default function UnitsHud(p: Props) {
  const [squads, setSquads] = useState<SquadInfo[]>([]);
  const [selected, setSelected] = useState<number | null>(null);

  useEffect(() => {
    const read = () => setSquads(p.controls.current.api?.squads() ?? []);
    read();
    const t = window.setInterval(read, 300);
    return () => { window.clearInterval(t); p.controls.current.api?.selectSquad(null); };
  }, [p.controls]);

  const current = squads.find((s) => s.id === selected);
  const pick = (id: number | null) => { setSelected(id); p.controls.current.api?.selectSquad(id); if (id === null && p.unitType === 'waypoint') p.setUnitType('sq-rifle'); };
  const command = (mode: OrderMode) => {
    if (!current) return;
    if (mode === 'move') { p.setUnitTeam(current.team); p.setUnitType('waypoint'); return; }
    p.controls.current.api?.commandSquad(current.id, mode);
  };

  const palette = (team: CombatTeam) => (
    <div className={cn('pointer-events-auto absolute bottom-12 top-24 flex w-24 flex-col gap-0.5 overflow-y-auto', team === 1 ? 'right-1' : 'left-1')}>
      <div className={cn('rounded border px-1 py-0.5 text-center text-[10px] font-bold', TEAM[team].box, TEAM[team].on)}>{TEAM[team].name}</div>
      {DEPLOY.map(([kind, name, info]) => (
        <button key={kind} onClick={() => { p.setUnitTeam(team); p.setUnitType(kind); }} aria-pressed={p.unitTeam === team && p.unitType === kind}
          className={cn('shrink-0 rounded border px-1 py-0.5 text-left text-[10px] leading-tight', TEAM[team].box, p.unitTeam === team && p.unitType === kind ? `${TEAM[team].on} ring-1 ring-white` : TEAM[team].off)}>
          {name}<span className="block text-[8px] opacity-70">{info}</span>
        </button>
      ))}
    </div>
  );

  return (
    <div className="pointer-events-none absolute inset-0 z-10 select-none">
      {/* oben: alle Trupps als Banner */}
      <div className="absolute inset-x-1 top-1 flex flex-col gap-1">
        {([1, 2] as const).map((team) => (
          <div key={team} className="pointer-events-auto flex gap-1 overflow-x-auto">
            {squads.filter((s) => s.team === team).map((s) => (
              <button key={s.id} onClick={() => pick(s.id === selected ? null : s.id)} aria-pressed={s.id === selected}
                className={cn('w-24 shrink-0 rounded-b border border-t-4 px-1 py-0.5 text-left text-[10px] leading-tight', TEAM[team].box, s.id === selected ? `${TEAM[team].on} ring-2 ring-yellow-300` : TEAM[team].off)}>
                <span className="block truncate font-bold">{s.name}</span>
                <span className="block text-[8px] opacity-80">{s.count}× · {s.order}</span>
                <span className="block h-0.5 rounded bg-white/20"><span className="block h-full rounded bg-emerald-400" style={{ width: `${Math.round((s.hp / s.max) * 100)}%` }} /></span>
              </button>
            ))}
          </div>
        ))}
      </div>
      {palette(1)}
      {palette(2)}
      {/* unten: Befehle an den angetippten Trupp, sonst Gelände-Werkzeuge und Befehle an alle */}
      <div className="pointer-events-auto absolute bottom-3 left-1/2 flex max-w-[95%] -translate-x-1/2 flex-wrap items-center justify-center gap-1 rounded-lg border border-border bg-popover/90 px-2 py-1 text-[10px] text-popover-foreground">
        {current ? (
          <>
            <span className="font-bold">{current.name}:</span>
            {ORDERS.map(([mode, label]) => (
              <button key={mode} onClick={() => command(mode)} className={cn('rounded border px-2 py-1', current.order === mode ? 'border-primary bg-primary/20' : 'border-border')}>{label}</button>
            ))}
            {p.unitType === 'waypoint' && <span className="text-yellow-300">tap the map to set the target</span>}
            <button onClick={() => pick(null)} className="rounded border border-border px-2 py-1">✕</button>
          </>
        ) : (
          <>
            {(['flag', 'supply'] as const).map((kind) => (
              <button key={kind} onClick={() => p.setUnitType(kind)} className={cn('rounded border px-2 py-1', p.unitType === kind ? 'border-primary bg-primary/20' : 'border-border')}>{kind === 'flag' ? 'Flag' : 'Supply'}</button>
            ))}
            {([1, 2] as const).map((team) => (
              <label key={team} className="flex items-center gap-1">All {TEAM[team].name.toLowerCase()}
                <select value={p.orders[team]} onChange={(e) => { const mode = e.target.value as OrderMode; p.setOrder(team, mode); if (mode === 'move') { p.setUnitTeam(team); p.setUnitType('waypoint'); } }} className="rounded border border-border bg-popover py-0.5">
                  {ORDERS.map(([mode, label]) => <option key={mode} value={mode}>{label}</option>)}
                </select>
              </label>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
