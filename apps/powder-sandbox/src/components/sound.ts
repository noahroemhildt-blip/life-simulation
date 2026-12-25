/**
 * Klang: vollständig im Browser erzeugt (Web Audio, Rauschen + Filter + Sinus), keine Audiodateien, kein Netz – läuft also auch offline.
 * Dauerebenen (folgen dem Zustand der Welt): Feuer (tiefes Rauschen + Knistern), Rauch/Dampf (Zischen), Wasser (Plätschern, folgt der Bewegung),
 * Lava (Blubbern), Wind (folgt der Luftströmung), rieselnder Sand (Pulver in Bewegung).
 * Einzelereignisse: Explosion (Schlag + abfallender Tiefton + Grollen, Stärke und Richtung nach dem Druckstoß), Zischen von Feuer auf Wasser, Malen (Körner).
 * Räumlich: Stereo-Position nach dem Ort der Quelle, ein kurzer Hall gibt Raum, ein Kompressor verhindert Übersteuern.
 * Das AudioContext startet erst nach der ersten Berührung/Taste (Browserregel).
 */
import type { Sim } from '../sim/engine';
import { STATE, S_LIQUID, S_POWDER } from '../sim/engine';
import { ID } from '../sim/elements';

const S_KEY = 'cellsibar.sound';
let ctx: AudioContext | null = null;
let master: GainNode, bus: GainNode, revSend: GainNode, white: AudioBuffer, brown: AudioBuffer;
type Layer = { g: GainNode; f: BiquadFilterNode; p: StereoPannerNode };
let musicGain: GainNode | null = null;
let L: { fire: Layer; hiss: Layer; water: Layer; lava: Layer; wind: Layer; sand: Layer; paint: Layer } | null = null;
let on = (() => { try { return localStorage.getItem(S_KEY) !== '0'; } catch { return true; } })();
let musicOnFlag = (() => { try { return localStorage.getItem('cellsibar.music') !== '0'; } catch { return true; } })();
let lastP = 0, boomAt = 0, popAt = 0, dripAt = 0, bubAt = 0, sizzAt = 0, tickAt = 0, lastWater = 0;

const mkBuffer = (c: AudioContext, brownian: boolean) => {
  const b = c.createBuffer(1, c.sampleRate * 3, c.sampleRate), d = b.getChannelData(0);
  let last = 0;
  for (let i = 0; i < d.length; i++) {
    const w = Math.random() * 2 - 1;
    if (brownian) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
  }
  return b;
};
/** Kurzer Hall: abklingendes Rauschen (stereo) als Impulsantwort */
const mkReverb = (c: AudioContext) => {
  const n = Math.floor(c.sampleRate * 1.6), b = c.createBuffer(2, n, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.6); }
  const cv = c.createConvolver(); cv.buffer = b; return cv;
};
const loop = (c: AudioContext, buf: AudioBuffer, type: BiquadFilterType, freq: number, q = 0.7): Layer => {
  const src = c.createBufferSource(); src.buffer = buf; src.loop = true; src.loopStart = 0; src.loopEnd = buf.duration;
  const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = c.createGain(); g.gain.value = 0;
  const p = c.createStereoPanner();
  src.connect(f); f.connect(g); g.connect(p); p.connect(bus); src.start(0, Math.random() * 2);
  return { g, f, p };
};

/** Muss aus einer Benutzeraktion aufgerufen werden (Zeigen/Taste); danach ist der Klang bereit */
export function soundStart() {
  if (ctx || typeof AudioContext === 'undefined') { ctx?.state === 'suspended' && ctx.resume(); return; }
  try {
    ctx = new AudioContext();
    white = mkBuffer(ctx, false); brown = mkBuffer(ctx, true);
    master = ctx.createGain(); master.gain.value = on ? 0.6 : 0;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.25;
    bus = ctx.createGain(); bus.connect(master);
    const rev = mkReverb(ctx); revSend = ctx.createGain(); revSend.gain.value = 0.22; bus.connect(revSend); revSend.connect(rev); rev.connect(master);
    master.connect(comp); comp.connect(ctx.destination);
    musicGain = ctx.createGain(); musicGain.gain.value = musicOnFlag ? 0.5 : 0; musicGain.connect(master); musicGain.connect(revSend);
    startMusic();
    L = {
      fire: loop(ctx, brown, 'lowpass', 520, 0.6), hiss: loop(ctx, white, 'highpass', 4200), water: loop(ctx, white, 'bandpass', 1300, 1.1),
      lava: loop(ctx, brown, 'lowpass', 170, 0.8), wind: loop(ctx, white, 'bandpass', 500, 0.5), sand: loop(ctx, white, 'bandpass', 3200, 0.9), paint: loop(ctx, white, 'bandpass', 2500, 0.8),
    };
  } catch { ctx = null; L = null; }
}

export const soundOn = () => on;
export function setSound(v: boolean) {
  on = v;
  try { localStorage.setItem(S_KEY, v ? '1' : '0'); } catch { /* ignore */ }
  if (ctx) master.gain.setTargetAtTime(v ? 0.6 : 0, ctx.currentTime, 0.05);
}

/** Kurzer Impuls (Knistern, Tropfen, Blubbern) mit Stereo-Position */
function burst(freq: number, dur: number, vol: number, pan = 0, type: BiquadFilterType = 'bandpass', q = 1.2, buf: AudioBuffer = white) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const src = ctx.createBufferSource(); src.buffer = buf;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan));
  src.connect(f); f.connect(g); g.connect(p); p.connect(bus);
  src.start(t, Math.random() * 2, dur + 0.05);
}

/** Explosion: scharfer Schlag, abfallender Tiefton, Grollen im Hall. Stärke 0…1 */
function boom(strength: number, pan: number) {
  if (!ctx) return;
  const t = ctx.currentTime, s = Math.max(0.15, Math.min(1, strength));
  burst(3000, 0.05, 0.5 * s, pan, 'highpass', 0.7); // Knall
  burst(260, 0.5 + s * 0.7, 0.9 * s, pan, 'lowpass', 0.9, brown); // Druckwelle
  burst(90, 1.2 + s * 1.5, 1.1 * s, pan * 0.6, 'lowpass', 0.7, brown); // Grollen
  const o = ctx.createOscillator(), g = ctx.createGain(), p = ctx.createStereoPanner(); p.pan.value = pan * 0.5;
  o.type = 'sine'; o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(28, t + 0.9);
  g.gain.setValueAtTime(0.9 * s, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
  o.connect(g); g.connect(p); p.connect(bus); o.start(t); o.stop(t + 1.2);
}

/** Dauerklänge verstummen lassen (beim Verlassen einer Welt) */
export function soundHush() {
  if (ctx && L) for (const l of Object.values(L)) l.g.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
}

/**
 * Pro Aufruf (alle paar Bilder) den Zustand der Welt abtasten und die Klangebenen nachführen.
 * `paint`: Zustand des Stoffs, der gerade gemalt wird (null = nicht am Malen).
 */
export function soundSample(sim: Sim, paint: string | null) {
  if (!ctx || !on || !L) return;
  const t = ctx.currentTime, type = sim.type, w = sim.w, fr = sim.frame, mv = sim.moved;
  const fid = ID.FIRE, smk = ID.SMKE, stm = ID.STEM, wat = ID.WATR, lav = ID.LAVA;
  let fire = 0, fx = 0, smoke = 0, water = 0, wmoved = 0, lava = 0, lx = 0, wx = 0, powMoved = 0;
  for (let i = 0; i < type.length; i++) {
    const v = type[i]; if (!v) continue;
    if (v === fid) { fire++; fx += i % w; }
    else if (v === smk || v === stm) smoke++;
    else if (v === wat) { water++; if (mv[i] + 2 >= fr) { wmoved++; wx += i % w; } }
    else if (v === lav) { lava++; lx += i % w; }
    else if (STATE[v] === S_POWDER && mv[i] + 2 >= fr) powMoved++;
  }
  const pan = (sum: number, n: number) => (n ? Math.max(-0.8, Math.min(0.8, ((sum / n) / w) * 2 - 1)) : 0);
  const jit = () => 0.85 + Math.random() * 0.3;
  // Feuer: tiefes Fauchen (wächst mit der Flammenzahl) + Knistern
  const fp = pan(fx, fire);
  L.fire.g.gain.setTargetAtTime(Math.min(0.5, Math.sqrt(fire) * 0.016) * jit(), t, 0.12); L.fire.p.pan.setTargetAtTime(fp, t, 0.2);
  L.fire.f.frequency.setTargetAtTime(380 + Math.min(500, Math.sqrt(fire) * 25), t, 0.3);
  L.hiss.g.gain.setTargetAtTime(Math.min(0.08, Math.sqrt(smoke) * 0.0025), t, 0.15);
  if (fire > 0 && t > popAt) {
    popAt = t + 0.03 + Math.random() * 0.22 / (1 + Math.sqrt(fire) / 4);
    const loud = Math.random() < 0.12; // gelegentlich ein lauter Knacks
    burst(loud ? 900 + Math.random() * 900 : 1800 + Math.random() * 3800, loud ? 0.06 : 0.025, Math.min(0.7, (loud ? 0.35 : 0.1) + fire / 500), fp + (Math.random() - 0.5) * 0.4);
  }
  // Wasser: Plätschern folgt der Bewegung, Tropfen
  const wp = pan(wx, wmoved), wl = Math.min(0.3, Math.sqrt(wmoved) * 0.012);
  L.water.g.gain.setTargetAtTime(wl, t, 0.1); L.water.p.pan.setTargetAtTime(wp, t, 0.2);
  L.water.f.frequency.setTargetAtTime(900 + Math.min(1800, wmoved * 3), t, 0.2);
  if (wmoved > 2 && t > dripAt) { dripAt = t + 0.05 + Math.random() * 0.3 / (1 + Math.sqrt(wmoved) / 5); burst(700 + Math.random() * 1800, 0.07, Math.min(0.25, 0.05 + wmoved / 600), wp + (Math.random() - 0.5) * 0.5, 'bandpass', 6); }
  // Feuer trifft Wasser: Zischen (Wasser verschwindet schnell, während es brennt)
  if (fire > 0 && lastWater - water > 3 && t > sizzAt) { sizzAt = t + 0.3; burst(6000, 0.5, Math.min(0.5, 0.1 + (lastWater - water) / 60), fp, 'highpass', 0.6); }
  lastWater = water;
  // Lava: Blubbern
  const lp = pan(lx, lava);
  L.lava.g.gain.setTargetAtTime(Math.min(0.35, Math.sqrt(lava) * 0.01), t, 0.2); L.lava.p.pan.setTargetAtTime(lp, t, 0.3);
  if (lava > 0 && t > bubAt) { bubAt = t + 0.12 + Math.random() * 0.6 / (1 + Math.sqrt(lava) / 6); burst(140 + Math.random() * 260, 0.18, Math.min(0.5, 0.12 + lava / 800), lp + (Math.random() - 0.5) * 0.5, 'bandpass', 4, brown); }
  // Wind: mittlere Luftgeschwindigkeit
  let sp = 0, n = 0; const vx = sim.vx, vy = sim.vy, blk = sim.block;
  for (let c = 0; c < vx.length; c += 3) if (!blk[c]) { sp += Math.abs(vx[c]) + Math.abs(vy[c]); n++; }
  const wind = n ? sp / n : 0;
  L.wind.g.gain.setTargetAtTime(Math.min(0.22, wind * 0.9), t, 0.25); L.wind.f.frequency.setTargetAtTime(300 + Math.min(1400, wind * 2500), t, 0.3);
  // Rieselnder Sand
  L.sand.g.gain.setTargetAtTime(Math.min(0.12, Math.sqrt(powMoved) * 0.006), t, 0.08);
  // Explosion: stärkster Überdruck springt plötzlich an
  let mp = 0, mi = 0; const pr = sim.pres;
  for (let i = 0; i < pr.length; i++) { const a = Math.abs(pr[i]); if (a > mp) { mp = a; mi = i; } }
  if (mp - lastP > 1.2 && t > boomAt) { boomAt = t + 0.3; boom(0.25 + (mp - lastP) / 14, ((mi % sim.cw) / sim.cw) * 1.6 - 0.8); }
  lastP = lastP * 0.7 + mp * 0.3;
  // Malen: Körner rieseln (Pulver hell, Flüssigkeit plätschernd, Gas haucht)
  if (paint && paint !== 'ERAS' && ID[paint] !== undefined) {
    const st = STATE[ID[paint]];
    L.paint.f.frequency.setTargetAtTime(st === S_LIQUID ? 800 : st === S_POWDER ? 2200 : 3800, t, 0.05);
    L.paint.g.gain.setTargetAtTime(0.1, t, 0.03);
    if (st === S_POWDER && t > tickAt) { tickAt = t + 0.02 + Math.random() * 0.05; burst(2500 + Math.random() * 3000, 0.012, 0.12, (Math.random() - 0.5) * 0.3, 'bandpass', 3); }
  } else L.paint.g.gain.setTargetAtTime(0, t, 0.08);
}

// ── Musik: ruhige, erzeugte Lounge (Akkordfolge mit weichen Tönen), getrennt schaltbar ──
export const musicOn = () => musicOnFlag;
export function setMusic(v: boolean) {
  musicOnFlag = v;
  try { localStorage.setItem('cellsibar.music', v ? '1' : '0'); } catch { /* ignore */ }
  if (ctx && musicGain) musicGain.gain.setTargetAtTime(v ? 0.5 : 0, ctx.currentTime, 0.4);
}
const CHORDS: number[][] = [ // MIDI: Cmaj9, Am9, Fmaj9, G13
  [48, 55, 59, 62, 64], [45, 55, 59, 60, 64], [41, 52, 57, 60, 64], [43, 53, 59, 62, 64],
];
const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
let musicTimer = 0, nextChord = 0, chordIdx = 0;
function note(m: number, t: number, dur: number, vol: number) {
  if (!ctx || !musicGain) return;
  const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
  o.type = 'sine'; o2.type = 'triangle'; o.frequency.value = mtof(m); o2.frequency.value = mtof(m) * 2.003;
  f.type = 'lowpass'; f.frequency.value = 1800;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.35); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  const g2 = ctx.createGain(); g2.gain.value = 0.25;
  o.connect(g); o2.connect(g2); g2.connect(g); g.connect(f); f.connect(musicGain);
  o.start(t); o2.start(t); o.stop(t + dur + 0.1); o2.stop(t + dur + 0.1);
}
function startMusic() {
  if (musicTimer || !ctx) return;
  nextChord = ctx.currentTime + 0.3;
  musicTimer = window.setInterval(() => {
    if (!ctx || ctx.state !== 'running') return;
    while (nextChord < ctx.currentTime + 1.5) {
      const ch = CHORDS[chordIdx % CHORDS.length];
      ch.forEach((m, i) => note(m, nextChord + i * 0.18, 7, i === 0 ? 0.09 : 0.045)); // Bass etwas lauter, die Akkordtöne rollen leicht auf
      if (Math.random() < 0.7) note(ch[ch.length - 1] + [12, 14, 7, 9][Math.floor(Math.random() * 4)], nextChord + 2.4 + Math.random() * 2, 2.5, 0.03); // einzelne hohe Töne
      nextChord += 6.4; chordIdx++;
    }
  }, 500);
}

// ── Entsperren beim ersten Klick/Tippen/Taste irgendwo; Pause, wenn der Tab im Hintergrund ist ──
if (typeof window !== 'undefined') {
  const unlock = () => soundStart();
  for (const ev of ['pointerdown', 'touchend', 'keydown']) window.addEventListener(ev, unlock, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.visibilityState === 'hidden') ctx.suspend().catch(() => {}); else ctx.resume().catch(() => {});
  });
}
