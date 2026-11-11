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
  const [notice, setNotice] = useState('');
  const noticeTimer = useRef(0);
  const controls = useRef<Controls>({ selected, size, paused, view, stepOnce: false, clear: false, exportReq: false });

  useEffect(() => { Object.assign(controls.current, { selected, size, paused, view }); }, [selected, size, paused, view]);

  const setSize = useCallback((n: number) => setSizeState(Math.max(1, Math.min(30, n))), []);
  const bumpSize = useCallback((d: number) => setSizeState((s) => Math.max(1, Math.min(30, s + d))), []);
  const step = () => { setPaused(true); controls.current.paused = true; controls.current.stepOnce = true; };
  const clear = () => { controls.current.clear = true; };
  const exportSave = () => { controls.current.exportReq = true; };
  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(''), 4000);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      const k = e.key.toLowerCase();
      if (k === ' ') { e.preventDefault(); setPaused((p) => !p); }
      else if (k === 'f') step();
      else if (k === 'c') clear();
      else if (k === 'e') exportSave();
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
      <div className="pointer-events-none fixed left-2 top-1.5 z-10 font-mono text-[10px] text-white/50">
        {status.fps} FPS · {status.count.toLocaleString('en-US')}
        {pr && ` · ${pr.key === 'NONE' ? 'Air' : pr.key} ${pr.temp.toFixed(0)} °C · ${pr.density < 10 ? pr.density.toFixed(2) : pr.density.toFixed(0)} kg/m³ · P ${pr.pressure.toFixed(1)}${pr.info ? ` · ${pr.info}` : ''}`}
        {paused && ' · PAUSE'}
        {notice && ` · ${notice}`}
      </div>
      <SimCanvas controls={controls} onStatus={setStatus} onSize={bumpSize} onNotice={showNotice} />
      <Toolbar tab={tab} setTab={setTab} selected={selected} setSelected={setSelected}
        size={size} setSize={setSize} paused={paused} togglePause={() => setPaused((p) => !p)}
        step={step} clear={clear} exportSave={exportSave} view={view} setView={setView} />
    </div>
  );
}
