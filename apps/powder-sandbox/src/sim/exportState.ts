import { rebuildVillagers } from './life';
import { Rule, sanitizeRule } from './logic';
import { ELEMENTS, ID } from './elements';
import { GAS_SPECIES, gasPixels } from './gasfield';
import { CELL, Sim } from './engine';
import { gzip } from './store';

export const SAVE_FORMAT = 'powder-sandbox-save';
export const SAVE_VERSION = 2;

/** Error with a message that is safe to show to the user */
export class SaveError extends Error {}

/* ───────────────────────────── Export ───────────────────────────── */

/** Typed array -> base64 (raw bytes, little-endian) */
function b64(a: ArrayBufferView): string {
  const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  let s = '';
  const CH = 0x8000;
  for (let i = 0; i < u.length; i += CH) s += String.fromCharCode.apply(null, u.subarray(i, i + CH) as unknown as number[]);
  return btoa(s);
}

type Field = { type: string; data: string };
const f = (type: string, a: ArrayBufferView): Field => ({ type, data: b64(a) });

/** Complete snapshot of the current simulation state (grid, temperature, pressure, air flow, radiation, electronics) */
export function buildSnapshot(sim: Sim) {
  const n = sim.w * sim.h;

  // Human-readable summary
  const counts: Record<string, number> = {};
  let tMin = Infinity, tMax = -Infinity;
  for (let i = 0; i < n; i++) {
    const t = sim.type[i];
    if (!t) continue;
    const k = ELEMENTS[t].key;
    counts[k] = (counts[k] ?? 0) + 1;
    const T = sim.temp[i];
    if (T < tMin) tMin = T;
    if (T > tMax) tMax = T;
  }
  let pMin = Infinity, pMax = -Infinity;
  for (let i = 0; i < sim.pres.length; i++) {
    const p = sim.pres[i];
    if (p < pMin) pMin = p;
    if (p > pMax) pMax = p;
  }
  const fin = (v: number) => (Number.isFinite(v) ? v : null);

  const en = sim.en;
  return {
    format: SAVE_FORMAT,
    version: SAVE_VERSION,
    exportedAt: new Date().toISOString(),
    byteOrder: 'little-endian',
    grid: { width: sim.w, height: sim.h, airCellSize: CELL, airWidth: sim.cw, airHeight: sim.ch, frame: sim.frame },
    summary: {
      particleCount: sim.count,
      particlesByElement: counts,
      particleTemperatureC: { min: fin(tMin), max: fin(tMax) },
      airPressure: { min: fin(pMin), max: fin(pMax) },
      radiationParticles: en,
    },
    /** Element id (index) -> key, so type/ctype ids stay readable */
    elements: ELEMENTS.map((e) => e.key),
    /** Regeltabelle der Logik-Bauteile (ctype eines Logik-Pixels = Index) */
    logicRules: sim.rules,
    /** Per pixel, row-major (index = y * width + x) */
    pixels: {
      type: f('uint16', sim.type), ctype: f('uint16', sim.ctype), shade: f('uint8', sim.shade),
      temp: f('float32', sim.temp), life: f('int16', sim.life),
      pvx: f('float32', sim.pvx), pvy: f('float32', sim.pvy),
      volt: f('float32', sim.volt), thr: f('float32', sim.thr),
      pc: f('uint16', sim.pc), pcc: f('uint16', sim.pcc), pct: f('float32', sim.pct),
      pprev: f('uint8', sim.pprev), pnext: f('int32', sim.pnext),
      ew: f('uint8', sim.ew), ewOpen: f('int16', sim.ewOpen),
      /** Schmelzwärme-Fortschritt (K) und Feuchte (0..255); fehlt in älteren Speicherständen */
      latent: f('float32', sim.lat), wet: f('uint8', sim.wet), dmg: f('uint8', sim.dmg),
    },
    /** Per air cell (airWidth x airHeight), row-major */
    air: {
      pressure: f('float32', sim.pres), velocityX: f('float32', sim.vx), velocityY: f('float32', sim.vy),
      temperatureC: f('float32', sim.hv),
      /** Air-blocking cells (walls, solids) that the next simulation step will use */
      blockNext: f('uint8', sim.blockNext),
    },
    /** Gas als Konzentrationsfeld (Rauch, CO₂): Menge je Zelle und Gasart plus Temperatur; fehlt in älteren Speicherständen */
    gas: {
      cellSize: 2, width: sim.gf.gw, height: sim.gf.gh, species: GAS_SPECIES.filter((_, k) => sim.gf.conc[k].some((v) => v > 0)).map((sp) => sp.key),
      conc: sim.gf.conc.filter((a) => a.some((v) => v > 0)).map((a) => f('float32', a)), temperatureC: f('float32', sim.gf.temp),
    },
    /** Free-flying radiation particles (neutrons, protons, electrons, photons) */
    radiation: {
      count: en,
      type: f('uint16', sim.et.slice(0, en)), x: f('float32', sim.ex.slice(0, en)), y: f('float32', sim.ey.slice(0, en)),
      vx: f('float32', sim.evx.slice(0, en)), vy: f('float32', sim.evy.slice(0, en)), life: f('int16', sim.elife.slice(0, en)),
    },
  };
}

const pad = (n: number, len = 2) => String(n).padStart(len, '0');

export type ExportResult =
  | { status: 'saved'; filename: string; bytes: number }
  | { status: 'busy' }       // another export is still running → this request is ignored
  | { status: 'unchanged' }; // identical to the last successful export → no duplicate file

let exporting = false;
let lastExportKey: string | null = null;

/** Forget the last export (e.g. after a different world was loaded) */
export function resetExportMemory() { lastExportKey = null; }

/** Short fingerprint of a (large) string: length + FNV-1a hash */
function fingerprint(str: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return `${str.length}:${h >>> 0}`;
}

/**
 * Builds the snapshot, compresses it (gzip, if supported) and triggers ONE file download.
 * Safe against double presses: concurrent requests are ignored, and an unchanged state is not exported twice.
 */
export async function downloadSnapshot(sim: Sim): Promise<ExportResult> {
  if (exporting) return { status: 'busy' };
  exporting = true;
  try {
    const d = new Date();
    // synchronous: consistent state. The timestamp is inserted afterwards so identical states have identical fingerprints
    const body = JSON.stringify({ ...buildSnapshot(sim), exportedAt: '' });
    const key = fingerprint(body);
    if (key === lastExportKey) return { status: 'unchanged' };
    const json = body.replace('"exportedAt":""', `"exportedAt":"${d.toISOString()}"`);

    const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}-${pad(d.getMilliseconds(), 3)}`;
    let blob: Blob;
    let filename: string;
    if (typeof CompressionStream !== 'undefined') {
      const stream = new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'));
      blob = await new Response(stream).blob();
      filename = `powder-sandbox-${stamp}.json.gz`;
    } else {
      blob = new Blob([json], { type: 'application/json' });
      filename = `powder-sandbox-${stamp}.json`;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    lastExportKey = key; // only remembered after a successful download
    return { status: 'saved', filename, bytes: blob.size };
  } finally {
    exporting = false;
  }
}

/* ───────────────────────────── Import ───────────────────────────── */

/** ctype-Marker für Ziegel, die als Rohrhülle gewachsen sind (wie SHELL in engine.ts) */
const SHELL_MARK = 65000;

const MAX_FILE_BYTES = 300 * 1024 * 1024;
const MAX_SIDE = 4096;
const MAX_PIXELS = 16_000_000;

const CTORS = { uint8: Uint8Array, uint16: Uint16Array, int16: Int16Array, int32: Int32Array, float32: Float32Array };
type Kind = keyof typeof CTORS;

function decode(fld: unknown, kind: 'uint8', len: number, name: string): Uint8Array;
function decode(fld: unknown, kind: 'uint16', len: number, name: string): Uint16Array;
function decode(fld: unknown, kind: 'int16', len: number, name: string): Int16Array;
function decode(fld: unknown, kind: 'int32', len: number, name: string): Int32Array;
function decode(fld: unknown, kind: 'float32', len: number, name: string): Float32Array;
function decode(fld: unknown, kind: Kind, len: number, name: string): Uint8Array | Uint16Array | Int16Array | Int32Array | Float32Array {
  const o = fld as { type?: unknown; data?: unknown } | null | undefined;
  if (!o || o.type !== kind || typeof o.data !== 'string') throw new SaveError(`Field "${name}" is missing or has the wrong type`);
  let bin: string;
  try { bin = atob(o.data); } catch { throw new SaveError(`Field "${name}" is corrupted`); }
  const Ctor = CTORS[kind];
  if (bin.length !== len * Ctor.BYTES_PER_ELEMENT) throw new SaveError(`Field "${name}" has the wrong size`);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Ctor(bytes.buffer);
}

/**
 * Builds a new simulation from a parsed save file. The saved grid size is kept exactly,
 * so pixel-position data (pipe links) stays valid and nothing is cropped.
 * `skipped` counts pixels with an invalid element id that were cleared.
 */
export function loadSnapshot(snap: unknown): { sim: Sim; skipped: number } {
  const s = snap as Record<string, any> | null; // eslint-disable-line @typescript-eslint/no-explicit-any
  if (!s || typeof s !== 'object' || s.format !== SAVE_FORMAT) throw new SaveError('This is not a Powder Sandbox save file');
  if (typeof s.version !== 'number' || s.version > SAVE_VERSION) throw new SaveError('This save was made with a newer version of the app');
  if (s.byteOrder !== 'little-endian') throw new SaveError('Unsupported byte order');

  const g = s.grid ?? {};
  const w = g.width, h = g.height;
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1 || w > MAX_SIDE || h > MAX_SIDE || w * h > MAX_PIXELS) throw new SaveError('Invalid grid size');
  if (g.airCellSize !== CELL) throw new SaveError('Incompatible air cell size');

  // Die gespeicherte Elementliste darf von der aktuellen abweichen (neue Elemente zwischendrin, z. B. WiFi): IDs werden über die Schlüssel umgerechnet
  const keys: unknown = s.elements;
  if (!Array.isArray(keys) || keys.length === 0 || keys.length > 65000 || keys.some((k) => typeof k !== 'string')) {
    throw new SaveError('This save has an invalid element list');
  }
  const curId = new Map(ELEMENTS.map((e, i) => [e.key, i]));
  const idMap = new Uint16Array(keys.length); // gespeicherte ID → aktuelle ID (unbekannt → 0)
  let identity = true;
  (keys as string[]).forEach((k, i) => { const c = curId.get(k) ?? 0; idMap[i] = c; if (c !== i) identity = false; });

  const sim = new Sim(w, h);
  if (g.airWidth !== sim.cw || g.airHeight !== sim.ch) throw new SaveError('Invalid air grid size');
  const n = w * h, cn = sim.cw * sim.ch;
  const px = s.pixels ?? {}, air = s.air ?? {}, rad = s.radiation ?? {};
  const NE = ELEMENTS.length;
  const wide = s.version >= 2;

  // Stoff-IDs: ab Version 2 als 16 Bit, ältere Stände als 8 Bit gespeichert
  const ids = (fld: unknown, len: number, name: string) => Uint16Array.from(wide ? decode(fld, 'uint16', len, name) : decode(fld, 'uint8', len, name));
  const type = ids(px.type, n, 'pixels.type');
  const ctype = ids(px.ctype, n, 'pixels.ctype');
  const pc = ids(px.pc, n, 'pixels.pc');
  const pcc = ids(px.pcc, n, 'pixels.pcc');
  const temp = decode(px.temp, 'float32', n, 'pixels.temp');
  const pnext = decode(px.pnext, 'int32', n, 'pixels.pnext');

  let skipped = 0;
  // IDs auf die aktuelle Elementliste umrechnen (ctype nur dort, wo es eine Element-ID ist)
  if (!identity) {
    const idCt = new Set<number>([ID.CLNE, ID.PWDR, ID.DSTG, ID.FRZN, ID.MELT, ID.VAPR, ID.FIRE, ID.SPRK].filter((v) => v !== undefined));
    for (let i = 0; i < n; i++) {
      if (type[i] >= keys.length) { type[i] = 0; skipped++; continue; }
      const t = idMap[type[i]];
      type[i] = t;
      if (idCt.has(t) && ctype[i] < keys.length) ctype[i] = idMap[ctype[i]];
      if (pc[i] < keys.length) pc[i] = idMap[pc[i]];
      if (pcc[i] < keys.length) pcc[i] = idMap[pcc[i]];
    }
  }

  // Sanitize ids / values so a damaged file can never crash the engine
  for (let i = 0; i < n; i++) {
    if (type[i] >= NE) { type[i] = 0; skipped++; }
    if (type[i] === ID.BRCK && ctype[i] === (wide ? SHELL_MARK : 250)) ctype[i] = SHELL_MARK; // Rohrhülle (alte Stände: 250)
    else if (ctype[i] >= NE) ctype[i] = 0;
    if (pc[i] >= NE) pc[i] = 0;
    if (pcc[i] >= NE) pcc[i] = 0;
    if (!Number.isFinite(temp[i])) temp[i] = 22;
    if (pnext[i] < -1 || pnext[i] >= n) pnext[i] = -1;
  }

  sim.netHot = true; sim.type.set(type); sim.ctype.set(ctype); sim.pc.set(pc); sim.pcc.set(pcc); sim.temp.set(temp); sim.pnext.set(pnext);
  sim.shade.set(decode(px.shade, 'uint8', n, 'pixels.shade'));
  sim.life.set(decode(px.life, 'int16', n, 'pixels.life'));
  sim.pvx.set(decode(px.pvx, 'float32', n, 'pixels.pvx'));
  sim.pvy.set(decode(px.pvy, 'float32', n, 'pixels.pvy'));
  sim.volt.set(decode(px.volt, 'float32', n, 'pixels.volt'));
  sim.thr.set(decode(px.thr, 'float32', n, 'pixels.thr'));
  sim.pct.set(decode(px.pct, 'float32', n, 'pixels.pct'));
  if (Array.isArray(s.logicRules)) { const keys = new Set(ELEMENTS.map((e) => e.key)); sim.setRules(s.logicRules.map((r: unknown) => sanitizeRule(r, keys)).filter((r: Rule | null): r is Rule => !!r)); }
  sim.pprev.set(decode(px.pprev, 'uint8', n, 'pixels.pprev'));
  for (let i = 0; i < n; i++) if (sim.type[i] === ID.PIPE && sim.pprev[i] > 3) { sim.pprev[i] = 0; sim.pnext[i] = -1; } // Kanäle (0–3) bleiben erhalten; Flags sehr alter Rohrsysteme werden verworfen. Streifenrichtung wird nach dem Laden neu aufgebaut
  sim.ew.set(decode(px.ew, 'uint8', n, 'pixels.ew'));
  sim.ewOpen.set(decode(px.ewOpen, 'int16', n, 'pixels.ewOpen'));
  // optional (nicht in älteren Speicherständen): Schmelzwärme-Fortschritt und Feuchte
  if (px.latent) { const l = decode(px.latent, 'float32', n, 'pixels.latent'); for (let i = 0; i < n; i++) if (!Number.isFinite(l[i]) || l[i] < 0) l[i] = 0; sim.lat.set(l); }
  if (px.wet) sim.wet.set(decode(px.wet, 'uint8', n, 'pixels.wet'));
  if (px.dmg) sim.dmg.set(decode(px.dmg, 'uint8', n, 'pixels.dmg'));
  rebuildVillagers(sim); // Bewohner sind Agenten: aus den gespeicherten VILG-Pixeln neu aufbauen

  const hv = decode(air.temperatureC, 'float32', cn, 'air.temperatureC');
  for (let i = 0; i < cn; i++) if (!Number.isFinite(hv[i])) hv[i] = 22;
  sim.hv.set(hv);
  sim.gpuAir?.reset(sim);
  sim.pres.set(decode(air.pressure, 'float32', cn, 'air.pressure'));
  sim.vx.set(decode(air.velocityX, 'float32', cn, 'air.velocityX'));
  sim.vy.set(decode(air.velocityY, 'float32', cn, 'air.velocityY'));
  if (air.blockNext) {
    const b = decode(air.blockNext, 'uint8', cn, 'air.blockNext');
    sim.blockNext.set(b); sim.block.set(b);
  }

  // Radiation particles
  const rc = rad.count;
  if (!Number.isInteger(rc) || rc < 0 || rc > sim.et.length) throw new SaveError('Invalid radiation particle count');
  if (rc > 0) {
    const et = ids(rad.type, rc, 'radiation.type');
    for (let i = 0; i < rc; i++) et[i] = et[i] < keys.length ? idMap[et[i]] : 0;
    sim.et.set(et);
    sim.ex.set(decode(rad.x, 'float32', rc, 'radiation.x'));
    sim.ey.set(decode(rad.y, 'float32', rc, 'radiation.y'));
    sim.evx.set(decode(rad.vx, 'float32', rc, 'radiation.vx'));
    sim.evy.set(decode(rad.vy, 'float32', rc, 'radiation.vy'));
    sim.elife.set(decode(rad.life, 'int16', rc, 'radiation.life'));
  }
  sim.en = rc;

  // Gas-Konzentrationsfeld (optional)
  const gs = s.gas;
  if (gs && gs.cellSize === 2 && gs.width === sim.gf.gw && gs.height === sim.gf.gh && Array.isArray(gs.species) && Array.isArray(gs.conc)) {
    const gn = sim.gf.gw * sim.gf.gh;
    GAS_SPECIES.forEach((sp, k) => {
      const at = (gs.species as unknown[]).indexOf(sp.key);
      if (at < 0 || !gs.conc[at]) return;
      const a = decode(gs.conc[at], 'float32', gn, 'gas.conc');
      for (let i = 0; i < gn; i++) { const v = a[i]; sim.gf.conc[k][i] = Number.isFinite(v) && v > 0 ? Math.min(v, 1000) : 0; }
    });
    if (gs.temperatureC) { const t = decode(gs.temperatureC, 'float32', gn, 'gas.temperatureC'); for (let i = 0; i < gn; i++) sim.gf.temp[i] = Number.isFinite(t[i]) ? t[i] : 22; }
    sim.gf.rebuild();
    if (gasPixels.on) sim.gf.toPixels();
  }

  // Derived state
  let count = 0;
  sim.ewList = [];
  for (let i = 0; i < n; i++) { if (sim.type[i]) count++; if (sim.ew[i]) sim.ewList.push(i); }
  sim.count = count + rc;
  sim.frame = Number.isInteger(g.frame) && g.frame >= 0 ? g.frame : 0;
  sim.wakeAll();
  return { sim, skipped };
}

/** Komprimierter Spielstand für den Browser-Speicher (Speicherplätze): sofort, ohne Download */
export async function snapshotBytes(sim: Sim): Promise<{ data: ArrayBuffer; gz: boolean }> {
  const json = JSON.stringify(buildSnapshot(sim)); // synchron: konsistenter Zustand
  return gzip(new TextEncoder().encode(json));
}

/** Builds a simulation from the raw bytes of a save (.json or gzip-compressed .json.gz) */
export async function parseSnapshotBytes(buf: Uint8Array): Promise<{ sim: Sim; skipped: number }> {
  let text: string;
  if (buf[0] === 0x1f && buf[1] === 0x8b) {
    if (typeof DecompressionStream === 'undefined') throw new SaveError('This browser cannot read .gz files');
    try {
      const stream = new Blob([buf as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
      text = await new Response(stream).text();
    } catch { throw new SaveError('The compressed file is damaged'); }
  } else {
    text = new TextDecoder().decode(buf);
  }
  let data: unknown;
  try { data = JSON.parse(text); } catch { throw new SaveError('This is not a Powder Sandbox save file'); }
  return loadSnapshot(data);
}

/** Reads a save file (.json or gzip-compressed .json.gz) and builds a simulation from it */
export async function parseSnapshotFile(file: File): Promise<{ sim: Sim; skipped: number }> {
  if (file.size > MAX_FILE_BYTES) throw new SaveError('File is too large');
  return parseSnapshotBytes(new Uint8Array(await file.arrayBuffer()));
}
