import { airCfg, fireCfg, gasBurn } from './engine';
import { gasPixels } from './gasfield';

/**
 * Stellschrauben zum Ausprobieren im laufenden Spiel (Zahnrad → Physics tuning). Jeder Regler schreibt direkt in ein
 * Konfigurationsobjekt der Simulation, das in jedem Schritt neu gelesen wird – die Änderung wirkt also sofort und kostet
 * keine Rechenzeit. Die Standardwerte werden beim Laden aus den Objekten übernommen, gespeichert wird nur, was abweicht.
 */
export interface TuneParam {
  id: string; group: string; label: string; hint: string;
  min: number; max: number; step: number;
  obj: Record<string, unknown>; key: string;
  def: number;
}

type Spec = [group: string, obj: Record<string, unknown>, key: string, label: string, min: number, max: number, step: number, hint: string];
const SPECS: Spec[] = [
  ['Fire', fireCfg, 'spread', 'Ignite chance', 0, 2, 0.01, 'Multiplier on the chance that a hot flame ignites fuel next to it (flammability · heat) per step'],
  ['Fire', fireCfg, 'radiate', 'Heat radiation', 0, 0.05, 0.001, 'Heat a flame radiates onto fuel within 2 pixels per step (∝ 1/d²); long-range rays use the same factor'],
  ['Fire', fireCfg, 'cool', 'Flame cooling', 0, 30, 0.5, 'Radiative cooling of free flames at 1000 °C per step (∝ T⁴); flames go out below 380 °C'],
  ['Fire', fireCfg, 'starve', 'Soot / smothering', 0, 2, 0.05, 'Air starvation: flames without free air next to them burn out faster and make much more soot (0 = off)'],
  ['Fire', airCfg, 'fireWalk', 'Flame jitter', 0, 1, 0.01, 'Share of steps in which a flame moves randomly (turbulence)'],
  ['Fire', airCfg, 'fireBuoy', 'Flame rise', 0, 1, 0.01, 'Upward bias of the random flame movement (1 = hot gas rises like other gases)'],
  ['Fire', airCfg, 'fireLift', 'Flame lift force', 0, 1, 0.01, 'Share of the buoyancy force acting on flames'],
  ['Fire', airCfg, 'fireCouple', 'Flames follow wind', 0, 0.6, 0.005, 'How strongly the wind carries flames (other gases 0.6)'],
  ['Fire', airCfg, 'fireDrag', 'Flames push air', 0, 0.03, 0.0005, 'How strongly flames drag the air along'],
  ['Gas', gasPixels, 'buoy', 'Gas buoyancy', 0, 2, 0.05, 'Rise speed of light gases in pixels per step'],
  ['Gas', gasBurn, 'p', 'Gas explosion force', 0, 0.5, 0.01, 'Pressure pulse per burnt gas pixel'],
  ['Air', airCfg, 'thermal', 'Heat expansion', 0, 2, 0.05, 'Pressure from heated air in closed rooms (1 = ideal gas)'],
  ['Air', airCfg, 'substeps', 'Air substeps', 1, 3, 1, 'Air steps per simulation step (speed of pressure waves, costs time)'],
  ['Air', airCfg, 'gain', 'Particle drag on air', 0, 3, 0.05, 'How strongly powder and liquid push the air'],
  ['Air', airCfg, 'gasGain', 'Gas drag on air', 0, 3, 0.05, 'How strongly gas pixels push the air'],
  ['Air', airCfg, 'swirl', 'Vortices', 0, 5, 0.1, 'Vorticity confinement: shear layers roll up into eddies'],
  ['Air', airCfg, 'jet', 'Jet focus', 0, 1, 0.01, 'Fast flows keep their direction instead of spreading out'],
  ['Air', airCfg, 'wallRest', 'Wall bounce', 0, 1, 0.01, 'Air rebounding from walls (0 = no bounce)'],
  ['Air', airCfg, 'wallSlip', 'Wall slip', 0, 1, 0.01, 'Flow kept along a wall after hitting it'],
  ['Powder', airCfg, 'entrainThr', 'Wind threshold', 0, 1, 0.01, 'Wind speed needed to lift grains off a pile'],
  ['Powder', airCfg, 'lift', 'Grain lift', 0, 0.5, 0.01, 'Upward kick for grains blown off a pile'],
  ['Powder', airCfg, 'stick', 'Grain stickiness', 0, 1, 0.01, 'Wind coupling of resting grains below the threshold'],
];

export const TUNE: TuneParam[] = SPECS.map(([group, obj, key, label, min, max, step, hint]) => ({ id: `${group}.${key}`, group, label, hint, min, max, step, obj, key, def: Number(obj[key]) }));

const STORE = 'powder-tuning-v1';
export const getTune = (p: TuneParam) => Number(p.obj[p.key]);
export function setTune(p: TuneParam, v: number) {
  p.obj[p.key] = p.step >= 1 ? Math.round(v) : v;
  save();
}
export function resetTune(p?: TuneParam) {
  for (const q of p ? [p] : TUNE) q.obj[q.key] = q.def;
  save();
}
export const isChanged = (p: TuneParam) => Math.abs(getTune(p) - p.def) > p.step / 2;

function save() {
  try {
    const d: Record<string, number> = {};
    for (const p of TUNE) if (isChanged(p)) d[p.id] = getTune(p);
    if (Object.keys(d).length) localStorage.setItem(STORE, JSON.stringify(d)); else localStorage.removeItem(STORE);
  } catch { /* kein Speicher (privater Modus, Node-Tests) */ }
}

/** Gespeicherte Werte beim Start übernehmen (ungültige oder außerhalb der Grenzen liegende werden ignoriert) */
export function loadTune() {
  try {
    const d = JSON.parse(localStorage.getItem(STORE) || '{}') as Record<string, number>;
    for (const p of TUNE) { const v = d[p.id]; if (typeof v === 'number' && v >= p.min && v <= p.max) p.obj[p.key] = v; }
  } catch { /* nichts gespeichert */ }
}
