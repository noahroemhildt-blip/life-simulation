/**
 * Klang: vollständig im Browser erzeugt (Web Audio, Rauschen + Filter), keine Audiodateien, kein Netz – läuft also auch offline.
 * Ebenen: Feuerknistern (Anzahl Flammen), Zischen (Rauch/Dampf), Dumpfer Knall bei plötzlichem Druckanstieg,
 * Rieseln/Plätschern beim Malen. Das AudioContext startet erst nach der ersten Berührung/Taste (Browserregel).
 */
import type { Sim } from '../sim/engine';
import { STATE, S_LIQUID, S_POWDER } from '../sim/engine';
import { ID } from '../sim/elements';

const S_KEY = 'cellsibar.sound';
let ctx: AudioContext | null = null;
let master: GainNode, fireG: GainNode, hissG: GainNode, paintG: GainNode, paintF: BiquadFilterNode, noise: AudioBuffer;
let on = (() => { try { return localStorage.getItem(S_KEY) !== '0'; } catch { return true; } })();
let lastP = 0, boomAt = 0, popAt = 0;

const mkNoise = (c: AudioContext) => {
  const b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
};
const loop = (c: AudioContext, type: BiquadFilterType, freq: number, q = 0.7) => {
  const src = c.createBufferSource(); src.buffer = noise; src.loop = true;
  const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = c.createGain(); g.gain.value = 0;
  src.connect(f); f.connect(g); g.connect(master); src.start();
  return { g, f };
};

/** Muss aus einer Benutzeraktion aufgerufen werden (Zeigen/Taste); danach ist der Klang bereit */
export function soundStart() {
  if (ctx || typeof AudioContext === 'undefined') { ctx?.state === 'suspended' && ctx.resume(); return; }
  try {
    ctx = new AudioContext();
    noise = mkNoise(ctx);
    master = ctx.createGain(); master.gain.value = on ? 0.5 : 0; master.connect(ctx.destination);
    fireG = loop(ctx, 'bandpass', 900, 0.5).g;
    hissG = loop(ctx, 'highpass', 4500).g;
    const p = loop(ctx, 'bandpass', 2500, 0.8); paintG = p.g; paintF = p.f;
  } catch { ctx = null; }
}

export const soundOn = () => on;
export function setSound(v: boolean) {
  on = v;
  try { localStorage.setItem(S_KEY, v ? '1' : '0'); } catch { /* ignore */ }
  if (ctx) master.gain.setTargetAtTime(v ? 0.5 : 0, ctx.currentTime, 0.05);
}

/** Kurzer Impuls (Knistern, Knall) */
function burst(freq: number, dur: number, vol: number, type: BiquadFilterType = 'bandpass') {
  if (!ctx) return;
  const t = ctx.currentTime;
  const src = ctx.createBufferSource(); src.buffer = noise;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = 1.2;
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f); f.connect(g); g.connect(master);
  src.start(t, Math.random() * 1.5, dur + 0.05);
}

/**
 * Pro Aufruf (alle paar Bilder) den Zustand der Welt abtasten und die Klangebenen nachführen.
 * `paint`: Zustand des Stoffs, der gerade gemalt wird (null = nicht am Malen).
 */
export function soundSample(sim: Sim, paint: string | null) {
  if (!ctx || !on) return;
  const t = ctx.currentTime, type = sim.type;
  let fire = 0, smoke = 0;
  const fid = ID.FIRE, sid = ID.SMKE;
  for (let i = 0; i < type.length; i++) { const v = type[i]; if (v === fid) fire++; else if (v === sid) smoke++; }
  fireG.gain.setTargetAtTime(Math.min(0.35, Math.sqrt(fire) * 0.012), t, 0.1);
  hissG.gain.setTargetAtTime(Math.min(0.06, Math.sqrt(smoke) * 0.002), t, 0.15);
  // Knistern: Zufallsimpulse, häufiger bei mehr Flammen
  if (fire > 0 && t > popAt) { popAt = t + 0.04 + Math.random() * 0.25 / (1 + Math.sqrt(fire) / 4); burst(1500 + Math.random() * 3000, 0.03, Math.min(0.5, 0.1 + fire / 400)); }
  // Knall: stärkster Überdruck springt plötzlich an
  let mp = 0; const pr = sim.pres;
  for (let i = 0; i < pr.length; i++) { const a = Math.abs(pr[i]); if (a > mp) mp = a; }
  if (mp - lastP > 1.5 && t > boomAt) { boomAt = t + 0.25; burst(110, 0.7, Math.min(1, 0.3 + (mp - lastP) / 12), 'lowpass'); }
  lastP = lastP * 0.7 + mp * 0.3;
  // Malen: Pulver rieselt (hell), Flüssigkeit plätschert (tiefer), Gas haucht
  if (paint && paint !== 'ERAS' && ID[paint] !== undefined) {
    const st = STATE[ID[paint]];
    paintF.frequency.setTargetAtTime(st === S_LIQUID ? 700 : st === S_POWDER ? 1800 : 3500, t, 0.05);
    paintG.gain.setTargetAtTime(0.12, t, 0.03);
  } else paintG.gain.setTargetAtTime(0, t, 0.08);
}
