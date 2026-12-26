/** City Destroy – vollständige Einstellungen (Zahnrad unten rechts): Grafik und Ton, Stadt, Luft, Physik-Regler. */
import { useState } from 'react';
import { cn } from '@project/components/lib/utils';
import { SoundSettings } from '../components/SideBar';
import TuningPanel from '../components/TuningPanel';

export interface CityOptions { glow: boolean; flash: boolean; shake: boolean; night: boolean; air: boolean; floor: boolean; walls: boolean; ceil: boolean }
export const OPTIONS: CityOptions = { glow: true, flash: true, shake: true, night: false, air: true, floor: false, walls: false, ceil: false };

interface Props { options: CityOptions; set: (o: Partial<CityOptions>) => void; newCity: () => void; reset: () => void }

export default function CitySettings({ options: o, set, newCity, reset }: Props) {
  const [tab, setTab] = useState<'graphics' | 'city' | 'air' | 'physics'>('graphics');
  const [confirm, setConfirm] = useState(false);
  const chip = (on: boolean) => cn('rounded px-1.5 py-0.5 text-[11px]', on ? 'bg-primary font-medium text-primary-foreground' : 'bg-secondary text-muted-foreground hover:text-foreground');
  const toggle = (k: keyof CityOptions, label: string, hint: string) => (
    <button key={k} onClick={() => set({ [k]: !o[k] })} className="flex items-center justify-between rounded px-1.5 py-1 text-left text-[11px] hover:bg-accent">
      <span>{label}<span className="ml-1 text-[10px] text-muted-foreground">{hint}</span></span>
      <span className={cn('ml-2 h-3.5 w-6 shrink-0 rounded-full p-0.5', o[k] ? 'bg-primary' : 'bg-secondary')}><span className={cn('block h-2.5 w-2.5 rounded-full bg-background transition-transform', o[k] && 'translate-x-2.5')} /></span>
    </button>
  );
  return (
    <div className="absolute bottom-10 right-1 z-30 max-h-[70%] w-72 overflow-y-auto rounded border border-border bg-popover p-2.5 text-xs text-popover-foreground shadow-lg">
      <div className="mb-2 flex gap-1">
        {([['graphics', 'Graphics'], ['city', 'City'], ['air', 'Air'], ['physics', 'Physics']] as const).map(([id, label]) => <button key={id} onClick={() => setTab(id)} className={cn(chip(tab === id), 'flex-1')}>{label}</button>)}
      </div>
      {tab === 'graphics' && <>
        <div className="mb-1 font-medium">Graphics</div>
        <div className="mb-3 flex flex-col gap-1">
          {toggle('glow', 'Bloom', 'Wide glow around fire')}
          {toggle('flash', 'Flash', 'White flash on big blasts')}
          {toggle('shake', 'Screen shake', 'Shake on explosions')}
          {toggle('night', 'Night', 'Only fire lights the city')}
        </div>
        <SoundSettings />
      </>}
      {tab === 'city' && <>
        <div className="mb-0.5 text-[10px] uppercase tracking-wide text-muted-foreground">Edges</div>
        <div className="mb-3 flex flex-col gap-1">
          {([['floor', 'Floor'], ['walls', 'Side walls'], ['ceil', 'Ceiling']] as const).map(([k, label]) => (
            <div key={k} className="flex items-center gap-1">
              <span className="w-16 text-[11px]">{label}</span>
              <button onClick={() => set({ [k]: false })} className={chip(!o[k])}>Closed</button>
              <button onClick={() => set({ [k]: true })} className={chip(o[k])}>Open</button>
            </div>
          ))}
        </div>
        <button onClick={newCity} className="mb-1 w-full rounded bg-primary px-2 py-1 text-[11px] font-medium text-primary-foreground">Build a new city</button>
        <button onClick={() => { if (confirm) reset(); setConfirm(!confirm); }} className="w-full rounded bg-destructive px-2 py-1 text-[11px] font-medium text-destructive-foreground">{confirm ? 'Really delete points and weapons?' : 'Reset progress'}</button>
      </>}
      {tab === 'air' && <>
        <div className="mb-1 font-medium">Air</div>
        <div className="flex flex-col gap-1">{toggle('air', 'Pressure and wind', 'Off = no shock waves')}</div>
      </>}
      {tab === 'physics' && <TuningPanel />}
    </div>
  );
}
