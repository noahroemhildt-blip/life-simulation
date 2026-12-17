import type { Sim } from './engine';
import { ELEMENTS, ID } from './elements';

/** Ausschnitt der Welt (Auswahl): Kopieren, Drehen, Spiegeln, Einfügen, Vorlagen */
export interface Clip {
  w: number; h: number;
  type: Uint16Array; ctype: Uint16Array; shade: Uint8Array; temp: Float32Array; life: Int16Array; wet: Uint8Array; ew: Uint8Array;
}

export const MAX_CLIP_PIXELS = 160_000;

/** Bewohner (Agenten) und Rohre (Verbindungen hängen an Positionen) werden nicht mitkopiert */
const skip = (t: number) => t === ID.VILG || t === ID.PIPE;

export function emptyClip(w: number, h: number): Clip {
  const n = w * h;
  return { w, h, type: new Uint16Array(n), ctype: new Uint16Array(n), shade: new Uint8Array(n), temp: new Float32Array(n), life: new Int16Array(n), wet: new Uint8Array(n), ew: new Uint8Array(n) };
}

/** Rechteck (inklusive Ecken, wird auf die Welt begrenzt) kopieren */
export function copyRect(sim: Sim, x0: number, y0: number, x1: number, y1: number): Clip | null {
  const ax = Math.max(0, Math.min(x0, x1)), bx = Math.min(sim.w - 1, Math.max(x0, x1));
  const ay = Math.max(0, Math.min(y0, y1)), by = Math.min(sim.h - 1, Math.max(y0, y1));
  const w = bx - ax + 1, h = by - ay + 1;
  if (w < 1 || h < 1 || w * h > MAX_CLIP_PIXELS) return null;
  const c = emptyClip(w, h);
  let any = false;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const s = (ay + y) * sim.w + ax + x, d = y * w + x;
    c.ew[d] = sim.ew[s];
    if (sim.ew[s]) any = true;
    const t = sim.type[s]; if (!t || skip(t)) continue;
    any = true;
    c.type[d] = t; c.ctype[d] = sim.ctype[s]; c.shade[d] = sim.shade[s]; c.temp[d] = sim.temp[s]; c.life[d] = sim.life[s]; c.wet[d] = sim.wet[s];
  }
  return any ? c : null;
}

/** Rechteck leeren (wie der Radierer; Bewohner bleiben) */
export function eraseRect(sim: Sim, x0: number, y0: number, x1: number, y1: number) {
  const ax = Math.max(0, Math.min(x0, x1)), bx = Math.min(sim.w - 1, Math.max(x0, x1));
  const ay = Math.max(0, Math.min(y0, y1)), by = Math.min(sim.h - 1, Math.max(y0, y1));
  for (let y = ay; y <= by; y++) for (let x = ax; x <= bx; x++) {
    const i = y * sim.w + x;
    if (sim.type[i] === ID.VILG) continue;
    sim.paint(x, y, 0, 'ERAS');
  }
}

/** Gedreht um 90° im Uhrzeigersinn */
export function rotate(c: Clip): Clip {
  const o = emptyClip(c.h, c.w);
  for (let y = 0; y < c.h; y++) for (let x = 0; x < c.w; x++) {
    const s = y * c.w + x, d = x * o.w + (c.h - 1 - y);
    o.type[d] = c.type[s]; o.ctype[d] = c.ctype[s]; o.shade[d] = c.shade[s]; o.temp[d] = c.temp[s]; o.life[d] = c.life[s]; o.wet[d] = c.wet[s]; o.ew[d] = c.ew[s];
  }
  return o;
}
export function flipH(c: Clip): Clip {
  const o = emptyClip(c.w, c.h);
  for (let y = 0; y < c.h; y++) for (let x = 0; x < c.w; x++) {
    const s = y * c.w + x, d = y * c.w + (c.w - 1 - x);
    o.type[d] = c.type[s]; o.ctype[d] = c.ctype[s]; o.shade[d] = c.shade[s]; o.temp[d] = c.temp[s]; o.life[d] = c.life[s]; o.wet[d] = c.wet[s]; o.ew[d] = c.ew[s];
  }
  return o;
}
export function flipV(c: Clip): Clip {
  const o = emptyClip(c.w, c.h);
  for (let y = 0; y < c.h; y++) for (let x = 0; x < c.w; x++) {
    const s = y * c.w + x, d = (c.h - 1 - y) * c.w + x;
    o.type[d] = c.type[s]; o.ctype[d] = c.ctype[s]; o.shade[d] = c.shade[s]; o.temp[d] = c.temp[s]; o.life[d] = c.life[s]; o.wet[d] = c.wet[s]; o.ew[d] = c.ew[s];
  }
  return o;
}

/**
 * Einfügen mit der linken oberen Ecke bei (x0,y0). Nur gefüllte Pixel überschreiben (Aufkleber); mit `replace` wird das ganze Rechteck ersetzt.
 * Bewohner-Pixel in der Zielfläche bleiben unberührt.
 */
export function stamp(sim: Sim, c: Clip, x0: number, y0: number, replace = false) {
  sim.wakeRect(x0 - 1, y0 - 1, x0 + c.w, y0 + c.h);
  for (let y = 0; y < c.h; y++) for (let x = 0; x < c.w; x++) {
    const gx = x0 + x, gy = y0 + y;
    if (gx < 0 || gy < 0 || gx >= sim.w || gy >= sim.h) continue;
    const i = gy * sim.w + gx, s = y * c.w + x;
    if (sim.type[i] === ID.VILG) continue;
    const t = c.type[s];
    if (!t) { if (replace) { sim.paint(gx, gy, 0, 'ERAS'); } if (c.ew[s] && !sim.ew[i]) { sim.ew[i] = 1; sim.ewOpen[i] = 0; sim.ewList.push(i); } continue; }
    if (t >= ELEMENTS.length) continue;
    sim.place(i, t, c.temp[s]);
    sim.ctype[i] = c.ctype[s]; sim.shade[i] = c.shade[s]; sim.life[i] = c.life[s]; sim.wet[i] = c.wet[s];
    if (c.ew[s] && !sim.ew[i]) { sim.ew[i] = 1; sim.ewOpen[i] = 0; sim.ewList.push(i); }
  }
}

/* ───────────── Vorlagen speichern: kompakt, mit Element-Schlüsseln statt IDs ───────────── */

export interface PackedClip { w: number; h: number; keys: string[]; data: ArrayBuffer }

/** Pixel nach (Schlüsseltabelle + Binärdaten) – bleibt gültig, wenn sich die Elementliste ändert */
export function packClip(c: Clip): PackedClip {
  const used = new Map<number, number>(), keys: string[] = [];
  const idx = (t: number) => { if (!t) return 0; let k = used.get(t); if (k === undefined) { keys.push(ELEMENTS[t].key); k = keys.length; used.set(t, k); } return k; };
  const n = c.w * c.h, b = new ArrayBuffer(n * 11), dv = new DataView(b);
  for (let i = 0; i < n; i++) {
    const o = i * 11, t = c.type[i];
    dv.setUint16(o, idx(t), true);
    // ctype bleibt roh (Element-IDs werden nur angehängt, nie umsortiert)
    dv.setUint16(o + 2, c.ctype[i], true);
    dv.setUint8(o + 4, c.shade[i]);
    dv.setInt16(o + 5, Math.max(-300, Math.min(32000, Math.round(c.temp[i]))), true);
    dv.setInt16(o + 7, c.life[i], true);
    dv.setUint8(o + 9, c.wet[i]);
    dv.setUint8(o + 10, c.ew[i]);
  }
  return { w: c.w, h: c.h, keys, data: b };
}

export function unpackClip(p: PackedClip): Clip | null {
  const n = p.w * p.h;
  if (!(p.w > 0 && p.h > 0) || n > MAX_CLIP_PIXELS * 2 || p.data.byteLength !== n * 11) return null;
  const c = emptyClip(p.w, p.h), dv = new DataView(p.data);
  const ids = p.keys.map((k) => ID[k] ?? 0);
  for (let i = 0; i < n; i++) {
    const o = i * 11, k = dv.getUint16(o, true);
    c.type[i] = k > 0 && k <= ids.length ? ids[k - 1] : 0;
    const ct = dv.getUint16(o + 2, true); c.ctype[i] = ct < ELEMENTS.length || c.type[i] === ID.BRCK ? ct : 0;
    c.shade[i] = dv.getUint8(o + 4); c.temp[i] = dv.getInt16(o + 5, true); c.life[i] = dv.getInt16(o + 7, true);
    c.wet[i] = dv.getUint8(o + 9); c.ew[i] = dv.getUint8(o + 10) ? 1 : 0;
  }
  return c;
}
