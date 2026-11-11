import { ELEMENTS } from './elements';
import { CELL } from './engine';
import type { Sim } from './engine';

export const SAVE_FORMAT = 'powder-sandbox-save';
export const SAVE_VERSION = 1;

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
    /** Per pixel, row-major (index = y * width + x) */
    pixels: {
      type: f('uint8', sim.type), ctype: f('uint8', sim.ctype), shade: f('uint8', sim.shade),
      temp: f('float32', sim.temp), life: f('int16', sim.life),
      pvx: f('float32', sim.pvx), pvy: f('float32', sim.pvy),
      volt: f('float32', sim.volt), thr: f('float32', sim.thr),
      pc: f('uint8', sim.pc), pcc: f('uint8', sim.pcc), pct: f('float32', sim.pct),
      pprev: f('uint8', sim.pprev), pnext: f('int32', sim.pnext),
      ew: f('uint8', sim.ew), ewOpen: f('int16', sim.ewOpen),
    },
    /** Per air cell (airWidth x airHeight), row-major */
    air: {
      pressure: f('float32', sim.pres), velocityX: f('float32', sim.vx), velocityY: f('float32', sim.vy),
      temperatureC: f('float32', sim.hv),
    },
    /** Free-flying radiation particles (neutrons, protons, electrons, photons) */
    radiation: {
      count: en,
      type: f('uint8', sim.et.slice(0, en)), x: f('float32', sim.ex.slice(0, en)), y: f('float32', sim.ey.slice(0, en)),
      vx: f('float32', sim.evx.slice(0, en)), vy: f('float32', sim.evy.slice(0, en)), life: f('int16', sim.elife.slice(0, en)),
    },
  };
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Builds the snapshot, compresses it (gzip, if supported) and triggers a file download */
export async function downloadSnapshot(sim: Sim): Promise<{ filename: string; bytes: number }> {
  const json = JSON.stringify(buildSnapshot(sim)); // synchronous: consistent state
  const d = new Date();
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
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
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return { filename, bytes: blob.size };
}
