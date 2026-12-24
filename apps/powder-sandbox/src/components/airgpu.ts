/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Luft als echtes Strömungsmodell auf der GPU: kompressible Euler-Gleichungen (ideales Gas, γ = 1,4) mit Dichte, Impuls und Energie je Zelle,
 * Finite-Volumen-Verfahren (Rusanov-Fluss, MUSCL mit Minmod-Begrenzer, Heun-Zeitschritt) als Compute-Shader.
 *
 * Folgen daraus ohne Sonderregeln: Druckwellen laufen mit Schallgeschwindigkeit und werden an Wänden gespiegelt/gebeugt; in der Mitte einer Explosion entsteht
 * Unterdruck; Erwärmung in geschlossenen Räumen baut Druck auf, offene gleichen sich über die Strömung aus; Masse und Energie bleiben erhalten.
 *
 * Kopplung mit den Teilchen (CPU): Die Teilchen lesen und ändern weiter sim.pres / vx / vy / hv. Änderungen der CPU seit dem letzten Abgleich werden als
 * Differenz (Delta) an die GPU geschickt und dort in Primitivgrößen aufgebracht (Druck bei gleicher Temperatur = Masse, Temperatur = Energie, Geschwindigkeit = Impuls);
 * das Ergebnis kommt ein bis zwei Bilder später zurück und wird als GPU-Entwicklung seit dem Senden auf die Spiegelwerte der CPU addiert (CPU-Änderungen gehen so nie verloren).
 * Zeitschritt: aus der größten Wellengeschwindigkeit (heißeste Zelle, schnellste Strömung) wird die Zahl der Teilschritte so gewählt, dass die CFL-Zahl ≤ 0,3 bleibt.
 */
import { AMBIENT, CELL, MAX_P, MIN_P, airCfg } from '../sim/engine';
import { airTimeStep } from '../sim/pressure-motion';
import type { Sim } from '../sim/engine';
import type { GpuResources } from './gfx-gpu';

export const T0 = AMBIENT + 273.15;        // Umgebungstemperatur in K (= 1 in dimensionslosen Einheiten)
const GAMMA = 1.4;
const C0F = 4;                              // Schallweg in Zellen je Bild bei Umgebungstemperatur
const TF = C0F / Math.sqrt(GAMMA);          // dimensionslose Zeit je Bild
const CFL = 0.3, MAX_SUB = 72;
const TMAX = (3500 + 273.15) / T0;          // Temperaturgrenze (dimensionslos)
const U_BYTES = 64;
/** Pixel je Bild je dimensionsloser Geschwindigkeit (Schallgeschwindigkeit = C0F Zellen je Bild). Die Luft liefert den Teilchen ihre Geschwindigkeit unverändert;
 *  umgekehrt wirken Geschwindigkeitsänderungen der Teilchen (Schleppkraft fallender Körner, Wind-Pinsel, Flammen) nur mit dem Faktor INK auf die Luft:
 *  Körner fallen mit bis zu 9 px/Bild, das wäre bei Schallgeschwindigkeit 8 px/Bild Überschall – echte Körner treiben die Luft nur bei Mach ≪ 1 an. */
const VEL = TF * CELL, INK = 0.25;

const SHADER = /* wgsl */ `
struct PP { w:u32, h:u32, dt:f32, mode:u32, tf:f32, cell:f32, kpor:f32, kliq:f32, grav:f32, kappa:f32, relax:f32, tmax:f32, vscale:f32, drag:f32, nu:f32, edges:u32 };
@group(0) @binding(0) var<uniform> P: PP;
@group(0) @binding(1) var<storage,read> src: array<vec4f>;
@group(0) @binding(2) var<storage,read_write> dst: array<vec4f>;
@group(0) @binding(3) var<storage,read> solid: array<u32>;
@group(0) @binding(4) var<storage,read> porous: array<u32>;
@group(0) @binding(5) var<storage,read> delta: array<vec4f>;
@group(0) @binding(6) var<storage,read_write> outp: array<vec4f>;
const G = 1.4;
fn pr(q:vec4f)->f32 { let r = max(q.x, 1e-3); return max((G - 1.0) * (q.w - 0.5 * (q.y*q.y + q.z*q.z) / r), 1e-4); }
fn inDom(x:i32, y:i32)->bool { return !(x < 0 || y < 0 || x >= i32(P.w) || y >= i32(P.h)); }
fn isS(x:i32, y:i32)->bool { if (!inDom(x, y)) { return false; } return solid[u32(y) * P.w + u32(x)] == 1u; }
fn at(x:i32, y:i32)->vec4f { return src[u32(y) * P.w + u32(x)]; }
fn fl(q:vec4f, d:u32)->vec4f { let r = max(q.x, 1e-3); let u = q.y / r; let v = q.z / r; let p = pr(q);
  if (d == 0u) { return vec4f(q.y, q.y*u + p, q.z*u, (q.w + p) * u); } return vec4f(q.z, q.y*v, q.z*v + p, (q.w + p) * v); }
fn sp(q:vec4f, d:u32)->f32 { let r = max(q.x, 1e-3); var u = q.y / r; if (d == 1u) { u = q.z / r; } return abs(u) + sqrt(G * pr(q) / r); }
fn mm(a:vec4f, b:vec4f)->vec4f { return select(vec4f(0.0), sign(a) * min(abs(a), abs(b)), a * b > vec4f(0.0)); }
// Fluss aus Zelle (x,y) in Richtung (dx,dy) hinaus; Wand = gespiegelte Zelle, Weltrand = offen (Nullgradient)
fn face(x:i32, y:i32, dx:i32, dy:i32, q:vec4f)->vec4f {
  var d = 0u; if (dy != 0) { d = 1u; } let sg = f32(dx + dy);
  var ql = q; var qr: vec4f;
  if (!inDom(x + dx, y + dy)) {
    let isOpen = (dx != 0 && (P.edges & 1u) != 0u) || (dy < 0 && (P.edges & 2u) != 0u) || (dy > 0 && (P.edges & 4u) != 0u);
    if (isOpen) { qr = vec4f(1.0, 0.0, 0.0, 1.0 / (G - 1.0)); }
    else { qr = q; if (dx != 0) { qr.y = -q.y; } if (dy != 0) { qr.z = -q.z; } }
  }
  else if (isS(x + dx, y + dy)) { qr = q; if (dx != 0) { qr.y = -q.y; } if (dy != 0) { qr.z = -q.z; } }
  else {
    qr = at(x + dx, y + dy);
    if (inDom(x - dx, y - dy) && !isS(x - dx, y - dy) && inDom(x + 2*dx, y + 2*dy) && !isS(x + 2*dx, y + 2*dy)) {
      let qb = at(x - dx, y - dy); let qn = qr; let qnn = at(x + 2*dx, y + 2*dy);
      let a = q + 0.5 * mm(q - qb, qn - q); let b = qn - 0.5 * mm(qn - q, qnn - qn);
      if (pr(a) > 1e-2 && a.x > 1e-2 && pr(b) > 1e-2 && b.x > 1e-2) { ql = a; qr = b; }
    }
  }
  let a = max(sp(ql, d), sp(qr, d));
  return sg * 0.5 * (fl(ql, d) + fl(qr, d)) - 0.5 * a * (qr - ql);
}
fn temp(q:vec4f)->f32 { return pr(q) / max(q.x, 1e-3); }
fn limit(q0:vec4f)->vec4f {
  var q = q0; q.x = clamp(q.x, 1e-2, 40.0);
  var u = q.y / q.x; var v = q.z / q.x; let s = length(vec2f(u, v)); let sm = 6.0;
  let ke0 = 0.5 * q.x * (u*u + v*v); let e = clamp(q.w - ke0, q.x * 0.05 / (G - 1.0), q.x * P.tmax / (G - 1.0)); // innere Energie vor der Geschwindigkeitsbegrenzung
  if (s > sm) { u *= sm / s; v *= sm / s; q.y = q.x * u; q.z = q.x * v; }
  q.w = e + 0.5 * q.x * (u*u + v*v); return q; // begrenzte Bewegungsenergie wird nicht zu Wärme
}
@compute @workgroup_size(8,8) fn step(@builtin(global_invocation_id) g:vec3u) {
  if (g.x >= P.w || g.y >= P.h) { return; }
  let x = i32(g.x); let y = i32(g.y); let i = g.y * P.w + g.x;
  if (solid[i] == 1u) { return; }
  let q = at(x, y);
  let net = face(x, y, 1, 0, q) + face(x, y, -1, 0, q) + face(x, y, 0, 1, q) + face(x, y, 0, -1, q);
  var o = q - P.dt * net;
  if (P.mode == 1u) {
    o = 0.5 * (dst[i] + o);
    // Quellen: Auftrieb (leichte Luft steigt), Durchlässigkeit von Pulver/Flüssigkeit (Bremsung), Wärmeleitung, Angleichen an die Umgebung
    let pk = porous[i]; let pf = f32(pk & 255u); let lf = f32((pk >> 8u) & 255u);
    let kd = (P.kpor * pf + P.kliq * lf) / (P.cell * P.cell);
    let damp = exp(-kd * P.dt / P.tf);
    // Zähigkeit + Reibung: Euler-Luft hat keine Dämpfung, ohne sie hallen Wellen ewig nach und Winde hören nie auf
    var lu = vec2f(0.0); let u0 = vec2f(q.y, q.z) / max(q.x, 1e-2);
    if (inDom(x + 1, y) && !isS(x + 1, y)) { let n = at(x + 1, y); lu += vec2f(n.y, n.z) / max(n.x, 1e-2) - u0; }
    if (inDom(x - 1, y) && !isS(x - 1, y)) { let n = at(x - 1, y); lu += vec2f(n.y, n.z) / max(n.x, 1e-2) - u0; }
    if (inDom(x, y + 1) && !isS(x, y + 1)) { let n = at(x, y + 1); lu += vec2f(n.y, n.z) / max(n.x, 1e-2) - u0; }
    if (inDom(x, y - 1) && !isS(x, y - 1)) { let n = at(x, y - 1); lu += vec2f(n.y, n.z) / max(n.x, 1e-2) - u0; }
    let fr = exp(-P.drag * P.dt / P.tf);
    let ke0 = 0.5 * (o.y * o.y + o.z * o.z) / max(o.x, 1e-2);
    o.y = (o.y + q.x * P.nu * lu.x * P.dt) * damp * fr; o.z = (o.z + q.x * P.nu * lu.y * P.dt) * damp * fr;
    // Auftrieb nur gegenüber der Umgebung (Mittel der Luft im Abstand 3): ein gleichmäßig warmer Raum steigt nicht als Ganzes, nur Blasen/Schwaden
    var rs = 0.0; var rn = 0.0;
    for (var k = 0; k < 8; k++) {
      var o8 = vec2i(0, 0);
      switch (k) { case 0: { o8 = vec2i(3, 0); } case 1: { o8 = vec2i(-3, 0); } case 2: { o8 = vec2i(0, 3); } case 3: { o8 = vec2i(0, -3); }
        case 4: { o8 = vec2i(2, 2); } case 5: { o8 = vec2i(-2, 2); } case 6: { o8 = vec2i(2, -2); } default: { o8 = vec2i(-2, -2); } }
      let nx = x + o8.x; let ny = y + o8.y;
      if (inDom(nx, ny) && !isS(nx, ny)) { rs += at(nx, ny).x; rn += 1.0; }
    }
    if (rn > 0.0) { o.z += (q.x - rs / rn) * P.grav * P.dt; }
    // Reibung, Zähigkeit und Auftrieb sind rein mechanisch: sie ändern die Bewegungsenergie, nie die innere Energie (Wärme) → kein Aufheizen durch Reibung, keine Energie aus dem Nichts
    o.w += 0.5 * (o.y * o.y + o.z * o.z) / max(o.x, 1e-2) - ke0;
    var lap = 0.0; let t0 = temp(q);
    if (inDom(x + 1, y) && !isS(x + 1, y)) { lap += temp(at(x + 1, y)) - t0; }
    if (inDom(x - 1, y) && !isS(x - 1, y)) { lap += temp(at(x - 1, y)) - t0; }
    if (inDom(x, y + 1) && !isS(x, y + 1)) { lap += temp(at(x, y + 1)) - t0; }
    if (inDom(x, y - 1) && !isS(x, y - 1)) { lap += temp(at(x, y - 1)) - t0; }
    o.w += o.x / (G - 1.0) * (P.kappa * lap - P.relax * (t0 - 1.0)) * P.dt;
    o = limit(o);
  }
  dst[i] = o;
}
// CPU-Änderungen aufbringen: Δp (Masse bei gleicher Temperatur), ΔT (Energie), Δu (Impuls); solid==2: Zelle wurde frei → Umgebungszustand
@compute @workgroup_size(8,8) fn apply(@builtin(global_invocation_id) g:vec3u) {
  if (g.x >= P.w || g.y >= P.h) { return; }
  let i = g.y * P.w + g.x;
  if (solid[i] == 1u) { return; }
  var q = dst[i];
  if (solid[i] == 2u) { q = vec4f(1.0, 0.0, 0.0, 1.0 / (G - 1.0)); }
  let d = delta[i];
  var r = max(q.x, 1e-2); var u = q.y / r; var v = q.z / r; let p = pr(q); var t = p / r;
  // Druckänderung der CPU = Energie bei gleicher Dichte (Masse entsteht nie aus dem Nichts → kein Aufschaukeln bis zum Höchstdruck)
  t = clamp(t + d.y + d.x / r, 0.1, P.tmax); u += d.z; v += d.w;
  let pp = r * t;
  q = vec4f(r, r * u, r * v, pp / (G - 1.0) + 0.5 * r * (u*u + v*v));
  dst[i] = limit(q);
}
@compute @workgroup_size(8,8) fn finish(@builtin(global_invocation_id) g:vec3u) {
  if (g.x >= P.w || g.y >= P.h) { return; }
  let i = g.y * P.w + g.x;
  let q = dst[i]; let r = max(q.x, 1e-2);
  outp[i] = vec4f(pr(q) - 1.0, q.y / r * P.vscale, q.z / r * P.vscale, temp(q) * ${T0.toFixed(4)} - 273.15);
}
`;

export interface AirPipes { layout: any; step: any; apply: any; finish: any }

/** Pipelines der Luft übersetzen (aus initWebGPU); bei Fehler null → Luft bleibt auf der CPU */
export async function buildAirPipes(device: any): Promise<AirPipes | null> {
  try {
    const S = (globalThis as any).GPUShaderStage;
    const ent = (b: number, type: string) => ({ binding: b, visibility: S.COMPUTE, buffer: { type } });
    const bgl = device.createBindGroupLayout({ entries: [ent(0, 'uniform'), ent(1, 'read-only-storage'), ent(2, 'storage'), ent(3, 'read-only-storage'), ent(4, 'read-only-storage'), ent(5, 'read-only-storage'), ent(6, 'storage')] });
    const layout = device.createPipelineLayout({ bindGroupLayouts: [bgl] });
    const mod = device.createShaderModule({ code: SHADER });
    const info = await mod.getCompilationInfo();
    const err = info.messages.find((m: any) => m.type === 'error');
    if (err) throw new Error(`WGSL air: ${err.message} (Zeile ${err.lineNum})`);
    const mk = (entryPoint: string) => device.createComputePipelineAsync({ layout, compute: { module: mod, entryPoint } });
    const [step, apply, finish] = await Promise.all([mk('step'), mk('apply'), mk('finish')]);
    return { layout: bgl, step, apply, finish };
  } catch (e) { console.warn('GPU-Luft nicht verfügbar', e); return null; }
}

export class GpuAir {
  private d: any; private q: any; private P: AirPipes; private n: number; private cw: number; private ch: number;
  private A: any; private B: any; private solid: any; private porous: any; private delta: any; private outp: any; private stage: any; private ub: any[] = [];
  private gBA: any; private gAB: any;
  private baseP: Float32Array; private baseU: Float32Array; private baseV: Float32Array; private baseH: Float32Array; // Zustand der GPU (primitiv) laut letztem Rücklesen
  private sentP: Float32Array; private sentU: Float32Array; private sentV: Float32Array; private sentH: Float32Array; // CPU-Spiegel zum Sendezeitpunkt
  private sentMask: Uint8Array; private mask: Uint8Array; private deltaData: Float32Array; private maskData: Uint32Array; private porData: Uint32Array;
  private inflight = false; private ready = false; private frames = 0; private idle = false; private edgeMask = 0; lastSub = 0; failed = false;

  constructor(res: GpuResources, P: AirPipes, sim: Sim) {
    this.d = res.device; this.q = this.d.queue; this.P = P; this.cw = sim.cw; this.ch = sim.ch; const n = (this.n = sim.cw * sim.ch);
    const U = (globalThis as any).GPUBufferUsage, mkb = (size: number, usage: number) => this.d.createBuffer({ size, usage });
    const st = U.STORAGE | U.COPY_DST | U.COPY_SRC;
    this.A = mkb(n * 16, st); this.B = mkb(n * 16, st); this.solid = mkb(n * 4, st); this.porous = mkb(n * 4, st); this.delta = mkb(n * 16, st); this.outp = mkb(n * 16, st);
    this.stage = mkb(n * 16, U.MAP_READ | U.COPY_DST);
    const mk = () => new Float32Array(n);
    this.baseP = mk(); this.baseU = mk(); this.baseV = mk(); this.baseH = new Float32Array(n).fill(AMBIENT);
    this.sentP = mk(); this.sentU = mk(); this.sentV = mk(); this.sentH = mk();
    this.sentMask = new Uint8Array(n); this.mask = new Uint8Array(n); this.deltaData = new Float32Array(n * 4); this.maskData = new Uint32Array(n); this.porData = new Uint32Array(n);
    // Anfangszustand: Umgebungsluft überall
    const q0 = new Float32Array(n * 4); for (let i = 0; i < n; i++) { q0[i * 4] = 1; q0[i * 4 + 3] = 1 / (GAMMA - 1); }
    this.q.writeBuffer(this.A, 0, q0);
    this.gAB = this.bind(this.A, this.B, 0); this.gBA = this.bind(this.B, this.A, 1); // BA wird auch für apply/finish benutzt (dst = A)
  }

  private bind(src: any, dst: any, k: number) {
    // src/dst dürfen nicht derselbe Puffer sein; jede Gruppe bekommt ihre eigenen Uniforms (Teilschritt-Modus)
    const U = (globalThis as any).GPUBufferUsage;
    const ub = this.d.createBuffer({ size: U_BYTES, usage: U.UNIFORM | U.COPY_DST }); this.ub[k] = ub;
    return this.d.createBindGroup({ layout: this.P.layout, entries: [{ binding: 0, resource: { buffer: ub } }, { binding: 1, resource: { buffer: src } }, { binding: 2, resource: { buffer: dst } },
      { binding: 3, resource: { buffer: this.solid } }, { binding: 4, resource: { buffer: this.porous } }, { binding: 5, resource: { buffer: this.delta } }, { binding: 6, resource: { buffer: this.outp } }] });
  }

  /** Zurücksetzen (z. B. nach Laden/Leeren): GPU-Luft = Umgebung, Abgleich neu */
  reset(sim: Sim) {
    const n = this.n, q0 = new Float32Array(n * 4); for (let i = 0; i < n; i++) { q0[i * 4] = 1; q0[i * 4 + 3] = 1 / (GAMMA - 1); }
    this.q.writeBuffer(this.A, 0, q0);
    this.baseP.fill(0); this.baseU.fill(0); this.baseV.fill(0); this.baseH.fill(AMBIENT); this.sentMask.fill(0);
    // Läuft noch eine Rückleseanfrage (mapAsync), darf der Puffer nicht neu belegt werden (sonst "buffer already mapping" → Ausfall):
    // Ergebnis wird in frame() verworfen, erst danach geht es mit einem frischen Schritt weiter
    if (this.inflight) this.dropResult = true; else this.ready = false;
    void sim;
  }
  private dropResult = false;

  private uni(k: number, dt: number, mode: number) {
    const b = new ArrayBuffer(U_BYTES), u = new Uint32Array(b), f = new Float32Array(b);
    u[0] = this.cw; u[1] = this.ch; f[2] = dt; u[3] = mode; f[4] = TF; f[5] = CELL; f[6] = airCfg.porous; f[7] = airCfg.porousLiq; f[8] = 0.01; f[9] = 0.15; f[10] = 0.003 / TF; f[11] = TMAX; f[12] = VEL; f[13] = airCfg.airDrag; f[14] = airCfg.airVisc; u[15] = this.edgeMask;
    this.q.writeBuffer(this.ub[k], 0, b);
  }

  /** Einmal je Simulationsbild aufrufen (ersetzt die CPU-Luftschritte) */
  frame(sim: Sim) {
    if (this.failed) return;
    this.frames++;
    if (this.inflight) {
      if (!this.ready) return;
      if (this.dropResult) { try { this.stage.unmap(); } catch { /* ignore */ } this.dropResult = false; this.inflight = false; this.ready = false; this.frames = 1; }
      else this.merge(sim);
    }
    this.submit(sim);
  }

  private submit(sim: Sim) {
    const n = this.n, { pres, vx, vy, hv, block, powCnt, liqCnt } = sim;
    this.edgeMask = (sim.openEdges.walls ? 1 : 0) | (sim.openEdges.ceil ? 2 : 0) | (sim.openEdges.floor ? 4 : 0);
    // Wandkarte: 1 = Wand, 2 = gerade frei geworden (GPU-Zelle startet als Umgebungsluft), 0 = Luft
    let maskChanged = false;
    for (let c = 0; c < n; c++) {
      const m = block[c] ? 1 : 0, was = this.mask[c];
      if (m !== was) maskChanged = true;
      this.maskData[c] = m ? 1 : was ? 2 : 0;
      if (this.maskData[c] === 2) { this.baseP[c] = 0; this.baseU[c] = 0; this.baseV[c] = 0; this.baseH[c] = AMBIENT; }
      this.mask[c] = m;
    }
    this.q.writeBuffer(this.solid, 0, this.maskData);
    this.sentMask.set(this.mask);
    let anyDelta = false, maxT = AMBIENT, maxV = 0, maxP = 0;
    const dd = this.deltaData;
    for (let c = 0; c < n; c++) {
      this.sentP[c] = pres[c]; this.sentU[c] = vx[c]; this.sentV[c] = vy[c]; this.sentH[c] = hv[c];
      const a = (c << 2);
      if (this.mask[c]) { dd[a] = dd[a + 1] = dd[a + 2] = dd[a + 3] = 0; this.porData[c] = 0; continue; }
      const dP = pres[c] - this.baseP[c], dT = (hv[c] - this.baseH[c]) / T0, dU = (vx[c] - this.baseU[c]) * INK / VEL, dV = (vy[c] - this.baseV[c]) * INK / VEL;
      dd[a] = dP; dd[a + 1] = dT; dd[a + 2] = dU; dd[a + 3] = dV;
      if (dP !== 0 || dT !== 0 || dU !== 0 || dV !== 0) anyDelta = true;
      if (hv[c] > maxT) maxT = hv[c];
      const s = Math.abs(vx[c]) + Math.abs(vy[c]); if (s > maxV) maxV = s;
      const ap = Math.abs(pres[c]); if (ap > maxP) maxP = ap;
      this.porData[c] = powCnt[c] | (liqCnt[c] << 8);
    }
    // Völlig ruhig und nichts zu senden: GPU-Schritt auslassen (spart Strom)
    if (!anyDelta && !maskChanged && this.idle && maxT - AMBIENT < 0.2 && maxV < 0.01 && maxP < 0.004) { this.frames = 0; return; }
    this.q.writeBuffer(this.delta, 0, dd); this.q.writeBuffer(this.porous, 0, this.porData);
    // Teilschritte aus der größten Wellengeschwindigkeit
    const cmax = Math.sqrt(GAMMA * Math.min(TMAX, Math.max(1, (maxT + 273.15) / T0) * (1 + maxP))), umax = maxV / VEL;
    // Rusanov flux in 2D needs the sum of both directional wave speeds, with headroom for evolution.
    const speed = 1.1 * (2 * cmax + umax);
    const { steps: N, dt } = airTimeStep(TF * this.frames, speed, MAX_SUB, CFL);
    this.lastSub = N; this.frames = 0;
    this.uni(0, dt, 0); this.uni(1, dt, 1);
    const enc = this.d.createCommandEncoder(), wx = Math.ceil(this.cw / 8), wy = Math.ceil(this.ch / 8);
    const run = (pipe: any, grp: any) => { const p = enc.beginComputePass(); p.setPipeline(pipe); p.setBindGroup(0, grp); p.dispatchWorkgroups(wx, wy); p.end(); };
    run(this.P.apply, this.gBA);
    for (let k = 0; k < N; k++) { run(this.P.step, this.gAB); run(this.P.step, this.gBA); }
    run(this.P.finish, this.gBA);
    enc.copyBufferToBuffer(this.outp, 0, this.stage, 0, this.n * 16);
    this.q.submit([enc.finish()]);
    this.inflight = true; this.ready = false; this.idle = !anyDelta;
    this.stage.mapAsync((globalThis as any).GPUMapMode.READ).then(() => { this.ready = true; }, () => { this.failed = true; });
  }
  merges = 0;
  private merge(sim: Sim) {
    this.merges++;
    const n = this.n, o = new Float32Array(this.stage.getMappedRange().slice(0)); this.stage.unmap();
    const { pres, vx, vy, hv, block } = sim;
    for (let c = 0; c < n; c++) {
      const a = c << 2, gp = o[a], gu = o[a + 1], gv = o[a + 2], gh = o[a + 3];
      if (this.sentMask[c] === 1 || block[c] || !isFinite(gp + gu + gv + gh)) { this.baseP[c] = pres[c]; this.baseU[c] = vx[c]; this.baseV[c] = vy[c]; this.baseH[c] = hv[c]; continue; }
      // CPU-Spiegel = aktueller Wert + Entwicklung der GPU seit dem Senden; Basis für das nächste Delta = Zustand der GPU
      const p = pres[c] + (gp - this.sentP[c]), u = vx[c] + (gu - this.sentU[c]), v = vy[c] + (gv - this.sentV[c]), h = hv[c] + (gh - this.sentH[c]);
      pres[c] = p > MAX_P ? MAX_P : p < MIN_P ? MIN_P : p; vx[c] = Math.max(-MAX_P, Math.min(MAX_P, u)); vy[c] = Math.max(-MAX_P, Math.min(MAX_P, v)); hv[c] = h;
      this.baseP[c] = gp; this.baseU[c] = gu; this.baseV[c] = gv; this.baseH[c] = gh;
    }
    this.inflight = false; this.ready = false;
  }

  destroy() { for (const b of [this.A, this.B, this.solid, this.porous, this.delta, this.outp, this.stage, ...this.ub]) { try { b?.destroy(); } catch { /* Gerät schon verloren */ } } }
}
