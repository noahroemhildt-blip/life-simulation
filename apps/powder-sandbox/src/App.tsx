import { useCallback, useEffect, useRef, useState } from 'react';
import SimCanvas, { Controls, Status } from './components/SimCanvas';
import Toolbar from './components/Toolbar';
import { Category } from './sim/elements';
import { View } from './sim/engine';

export default function App() {
  const [tab, setTab] = useState<Category>('powder');
  const [selected, setSelected] = useState('SAND');
  const [size, setSizeState] = useState(4);
  const [paused, setPaused] = useState(false);
  const [view, setView] = useState<View>('normal');
  const [status, setStatus] = useState<Status>({ fps: 0, count: 0, probe: null });
  const controls = useRef<Controls>({ selected, size, paused, view, stepOnce: false, clear: false });

  useEffect(() => { Object.assign(controls.current, { selected, size, paused, view }); }, [selected, size, paused, view]);

  const setSize = useCallback((n: number) => setSizeState(Math.max(1, Math.min(30, n))), []);
  const bumpSize = useCallback((d: number) => setSizeState((s) => Math.max(1, Math.min(30, s + d))), []);
  const step = () => { setPaused(true); controls.current.paused = true; controls.current.stepOnce = true; };
  const clear = () => { controls.current.clear = true; };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      const k = e.key.toLowerCase();
      if (k === ' ') { e.preventDefault(); setPaused((p) => !p); }
      else if (k === 'f') step();
      else if (k === 'c') clear();
      else if (k === '1') setView('normal');
      else if (k === '2') setView('heat');
      else if (k === '3') setView('pressure');
      else if (k === '[') bumpSize(-1);
      else if (k === ']') bumpSize(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [bumpSize]);

  const pr = status.probe;
  return (
    <div className="flex h-full flex-col bg-background">
      <div className="flex items-center justify-between border-b border-border px-3 py-1.5 font-mono text-xs text-muted-foreground">
        <span>
          <span className="font-bold text-primary">POWDER</span> SANDBOX · {status.fps} FPS · {status.count.toLocaleString('de-DE')} Partikel
          {paused && <span className="ml-2 text-primary">[PAUSIERT]</span>}
        </span>
        <span>
          {pr ? `${pr.key === 'NONE' ? 'Luft' : pr.key} · ${pr.temp !== null ? `${pr.temp.toFixed(0)} °C` : '—'} · Druck ${pr.pressure.toFixed(1)}` : 'Linksklick malt · Rechtsklick löscht · Mausrad = Pinsel'}
        </span>
      </div>
      <SimCanvas controls={controls} onStatus={setStatus} onSize={bumpSize} />
      <Toolbar tab={tab} setTab={setTab} selected={selected} setSelected={setSelected}
        size={size} setSize={setSize} paused={paused} togglePause={() => setPaused((p) => !p)}
        step={step} clear={clear} view={view} setView={setView} />
    </div>
  );
}
