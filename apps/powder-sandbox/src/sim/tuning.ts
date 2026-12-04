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
  ['Fire', fireCfg, 'tpt', 'Powder Toy fire', 0, 1, 1, '0 = previous fire (default), 1 = flames move and spread like in The Powder Toy'],
  ['Fire', fireCfg, 'light', 'Flame glow', 0.1, 1.5, 0.05, 'Brightness of the soft flame light (TPT 1.0)'],
  ['Fire', fireCfg, 'grav', 'Flame gravity', -0.5, 0.2, 0.01, 'Added to the flame velocity each step (TPT -0.1 = slow rise)'],
  ['Fire', fireCfg, 'loss', 'Flame velocity kept', 0, 1, 0.01, 'Share of its velocity a flame keeps per step (TPT 0.2)'],
  ['Fire', fireCfg, 'adv', 'Flames follow wind', 0, 2, 0.05, 'How much of the wind speed a flame takes over (TPT 0.9)'],
  ['Fire', fireCfg, 'airDrag', 'Flames push air', 0, 0.05, 0.001, 'How strongly flames drag the air along (TPT 0.04 per 4 px cell)'],
  ['Fire', fireCfg, 'hotAir', 'Flame pressure', 0, 0.01, 0.0002, 'Pressure added per flame pixel and step (hot air expands)'],
  ['Fire', fireCfg, 'lifeMin', 'Flame life', 20, 300, 5, 'Minimum lifetime of a drawn flame in steps (TPT 120, +0..49)'],
  ['Gas', gasPixels, 'buoy', 'Gas buoyancy', 0, 2, 0.05, 'Rise speed of light gases in pixels per step'],
  ['Gas', gasBurn, 'p', 'Non-explosive gas pressure', 0, 0.5, 0.01, 'Pressure pulse for non-explosive burning gas'],
  ['Air', airCfg, 'convect', 'Hot air rises', 0, 1, 0.05, 'Buoyancy of heated air (1 = updraft above fires, default; 0 like The Powder Toy)'],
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
