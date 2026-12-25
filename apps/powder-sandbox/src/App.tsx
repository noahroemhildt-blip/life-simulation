/** Hauptbildschirm mit zwei Modi: Sandbox und City Destroy. Nur der gewählte Modus ist geladen (kein Kürzel oder Rechnen im Hintergrund). */
import { useState } from 'react';
import Sandbox from './Sandbox';
import CityGame from './city/CityGame';
import { soundHush } from './components/sound';

export default function App() {
  const [mode, setMode] = useState<'menu' | 'sandbox' | 'city'>('menu');
  const menu = () => { soundHush(); setMode('menu'); };
  if (mode === 'sandbox') return <Sandbox onMenu={menu} />;
  if (mode === 'city') return <CityGame onMenu={menu} />;
  const card = 'w-64 rounded-xl border border-border bg-popover p-5 text-left text-popover-foreground shadow-lg hover:bg-accent';
  return (
    <div className="flex h-full flex-col items-center justify-center gap-6 bg-background p-4">
      <h1 className="text-3xl font-bold text-white">Cellsibar</h1>
      <div className="flex flex-wrap justify-center gap-4">
        <button className={card} onClick={() => setMode('sandbox')}>
          <div className="text-lg font-bold">Sandbox</div>
          <div className="text-sm opacity-70">Experiment freely with all materials and tools</div>
        </button>
        <button className={card} onClick={() => setMode('city')}>
          <div className="text-lg font-bold">City Destroy</div>
          <div className="text-sm opacity-70">Wreck the city, earn points, buy stronger weapons</div>
        </button>
      </div>
    </div>
  );
}
