/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Grafik auf WebGPU: gleiche Durchgänge und Formeln wie gfx.ts (WebGL2), als WGSL-Shader.
 * Compose → Bright → Blur/Down (Bloom) → Licht → Szene → Final. Die CPU liefert weiterhin das Farbbild und die Rohfelder.
 *
 * Start: `initWebGPU()` (async) fordert Adapter und Gerät an und übersetzt alle Shader vollständig, BEVOR ein Canvas-Kontext
 * angelegt wird. Schlägt etwas fehl, bleibt das Canvas frei für WebGL2/Canvas 2D (ein Canvas kann nur einen Kontexttyp haben).
 */
import { ELEMENTS as E } from '../sim/elements';
import { STATE, S_ENERGY, S_NONE } from '../sim/engine';
import type { Sim } from '../sim/engine';
import type { GfxOptions } from './gfx';
import { EMIT, MAT, MAT_NONE, smoothK } from './gfx';
import { buildAirPipes } from './airgpu';
import type { AirPipes } from './airgpu';

const U_SIZE = 80;

const HEAD = /* wgsl */ `
struct U { world: vec2i, size: vec2i, g: vec2f, dir: vec2f, canvas: vec2f, worldF: vec2f, shake: vec2f,
  scale: f32, time: f32, night: f32, fx: i32, view: i32, haze: i32 };
@group(0) @binding(0) var<uniform> u: U;
fn hash(p0: vec2f) -> f32 { var p = fract(p0 * vec2f(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
fn gmod(x: f32, y: f32) -> f32 { return x - y * floor(x / y); }
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}
`;

/** Bilineares Abtasten von Hand (für Float32-Texturen, die nicht filterbar sind) */
const BILIN = /* wgsl */ `
fn bilin(t: texture_2d<f32>, uv: vec2f, dim: vec2i) -> vec4f {
  let q = uv * vec2f(dim) - 0.5; let i0 = vec2i(floor(q)); let f = q - floor(q);
  let hi = dim - 1;
  let a = textureLoad(t, clamp(i0, vec2i(0), hi), 0); let b = textureLoad(t, clamp(i0 + vec2i(1, 0), vec2i(0), hi), 0);
  let c = textureLoad(t, clamp(i0 + vec2i(0, 1), vec2i(0), hi), 0); let d = textureLoad(t, clamp(i0 + vec2i(1, 1), vec2i(0), hi), 0);
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
`;

const FS_COMPOSE = HEAD + BILIN + /* wgsl */ `
@group(0) @binding(1) var uColor: texture_2d<f32>;
@group(0) @binding(2) var uType: texture_2d<u32>;
@group(0) @binding(3) var uProp: texture_2d<f32>;
@group(0) @binding(4) var uGas: texture_2d<f32>;
@group(0) @binding(5) var uGlow: texture_2d<f32>;
@fragment fn fs(@builtin(position) fp: vec4f) -> @location(0) vec4f {
  let p = vec2i(fp.xy); var c = textureLoad(uColor, p, 0).rgb;
  if (u.haze == 1) {
    let t = textureLoad(uType, p, 0).r; let st = floor(textureLoad(uProp, vec2i(i32(t), 0), 0).r * 255.0 + 0.5);
    let g = ((vec2f(p) + 0.5) / 3.0) / u.g;
    if (t == 0u || st == 3.0) { let gs = bilin(uGas, g, vec2i(u.g)); if (gs.a > 0.01) { c = mix(c, gs.rgb / gs.a / 255.0, min(0.95, gs.a / 9.0 * 1.4)); } }
    c += bilin(uGlow, g, vec2i(u.g)).rgb / 255.0;
  }
  return vec4f(c, 1.0);
}`;

const FS_BRIGHT = HEAD + /* wgsl */ `
@group(0) @binding(1) var uColor: texture_2d<f32>;
@group(0) @binding(2) var uType: texture_2d<u32>;
@group(0) @binding(3) var uTemp: texture_2d<f32>;
@group(0) @binding(4) var uProp: texture_2d<f32>;
@fragment fn fs(@builtin(position) fp: vec4f) -> @location(0) vec4f {
  let b = vec2i(fp.xy) * 2; var acc = vec3f(0.0);
  for (var j = 0; j < 2; j++) { for (var i = 0; i < 2; i++) {
    let p = min(b + vec2i(i, j), u.world - 1);
    let c = textureLoad(uColor, p, 0).rgb; let t = textureLoad(uType, p, 0).r;
    let em = textureLoad(uProp, vec2i(i32(t), 0), 0).g;
    let tt = textureLoad(uTemp, p, 0).r;
    let lum = dot(c, vec3f(0.299, 0.587, 0.114));
    var nz = 1.0; if (t == 0u) { nz = 0.0; }
    let w = max(em * smoothstep(0.25, 0.75, lum), smoothstep(520.0, 1500.0, tt) * nz);
    acc += c * w;
  } }
  return vec4f(acc * 0.25, 1.0);
}`;

const FS_BLUR = HEAD + /* wgsl */ `
@group(0) @binding(1) var uSrc: texture_2d<f32>;
@group(0) @binding(2) var smp: sampler;
@fragment fn fs(@builtin(position) fp: vec4f) -> @location(0) vec4f {
  let sz = vec2f(u.size); let uv = fp.xy / sz; let d = u.dir / sz;
  var c = textureSampleLevel(uSrc, smp, uv, 0.0).rgb * 0.227027;
  c += (textureSampleLevel(uSrc, smp, uv + d * 1.3846, 0.0).rgb + textureSampleLevel(uSrc, smp, uv - d * 1.3846, 0.0).rgb) * 0.316216;
  c += (textureSampleLevel(uSrc, smp, uv + d * 3.2308, 0.0).rgb + textureSampleLevel(uSrc, smp, uv - d * 3.2308, 0.0).rgb) * 0.070270;
  return vec4f(c, 1.0);
}`;

const FS_DOWN = HEAD + /* wgsl */ `
@group(0) @binding(1) var uSrc: texture_2d<f32>;
@group(0) @binding(2) var smp: sampler;
@fragment fn fs(@builtin(position) fp: vec4f) -> @location(0) vec4f {
  return vec4f(textureSampleLevel(uSrc, smp, fp.xy / vec2f(u.size), 0.0).rgb, 1.0);
}`;

const FS_LIGHT = HEAD + /* wgsl */ `
@group(0) @binding(1) var uPrev: texture_2d<f32>;
@group(0) @binding(2) var uEmit: texture_2d<f32>;
@group(0) @binding(3) var uType: texture_2d<u32>;
@group(0) @binding(4) var uProp: texture_2d<f32>;
fn occAt(p: vec2i) -> f32 {
  let t = textureLoad(uType, clamp(p, vec2i(0), u.world - 1), 0).r; let s = textureLoad(uProp, vec2i(i32(t), 0), 0).r * 255.0;
  if (s > 3.5 && s < 4.5) { return 1.0; }
  if (s > 0.5 && s < 1.5) { return 0.9; }
  if (s > 1.5 && s < 2.5) { return 0.35; }
  return 0.0;
}
@fragment fn fs(@builtin(position) fp: vec4f) -> @location(0) vec4f {
  let q = vec2i(fp.xy); let w = q * 4;
  let occ = (occAt(w + vec2i(1, 1)) + occAt(w + vec2i(2, 1)) + occAt(w + vec2i(1, 2)) + occAt(w + vec2i(2, 2))) * 0.25;
  var mx = 0.0; var sm = 0.0;
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    if (i == 0 && j == 0) { continue; }
    var k = 1.0; if (i != 0 && j != 0) { k = 0.93; }
    let v = textureLoad(uPrev, clamp(q + vec2i(i, j), vec2i(0), u.size - 1), 0).g * k;
    mx = max(mx, v); sm += v;
  } }
  let e = textureLoad(uEmit, q, 0).rgb;
  let src = dot(e, vec3f(0.4, 0.4, 0.2)) * 3.0;
  let inc = max(src, (mx * 0.6 + sm / 8.0 * 0.4) * 0.955);
  return vec4f(min(inc, 1.5), min(inc, 1.5) * (1.0 - occ), 0.0, 1.0);
}`;

const FS_SCENE = HEAD + BILIN + /* wgsl */ `
@group(0) @binding(1) var uColor: texture_2d<f32>;
@group(0) @binding(2) var uType: texture_2d<u32>;
@group(0) @binding(3) var uProp: texture_2d<f32>;
@group(0) @binding(4) var uDepth: texture_2d<f32>;
@group(0) @binding(5) var uTemp: texture_2d<f32>;
@group(0) @binding(6) var uBloomA: texture_2d<f32>;
@group(0) @binding(7) var uBloomB: texture_2d<f32>;
@group(0) @binding(8) var uLight: texture_2d<f32>;
@group(0) @binding(9) var uVx: texture_2d<f32>;
@group(0) @binding(10) var uVy: texture_2d<f32>;
@group(0) @binding(11) var smp: sampler;
fn prop(p: vec2i) -> vec4f { let t = textureLoad(uType, clamp(p, vec2i(0), u.world - 1), 0).r; return textureLoad(uProp, vec2i(i32(t), 0), 0); }
fn stOf(pr: vec4f) -> f32 { return floor(pr.r * 255.0 + 0.5); }
fn openAt(p: vec2i) -> f32 {
  if (p.x < 0 || p.y < 0 || p.x >= u.world.x || p.y >= u.world.y) { return 0.0; }
  let s = stOf(prop(p)); if (s < 0.5 || s == 3.0 || s == 5.0) { return 1.0; } return 0.0;
}
@fragment fn fs(@builtin(position) fpos: vec4f) -> @location(0) vec4f {
  let p = vec2i(fpos.xy); let uv = (vec2f(p) + 0.5) / vec2f(u.world);
  var c = textureLoad(uColor, p, 0).rgb;
  if (u.fx == 0 || u.view == 1 || u.view == 2) { return vec4f(c, 1.0); }
  let pr = prop(p); let st = stOf(pr); let mt = floor(pr.b * 255.0 + 0.5); let em = pr.g;
  let tt = textureLoad(uTemp, p, 0).r; let hot = smoothstep(520.0, 1500.0, tt);
  let fp = vec2f(p);
  if (st == 4.0 && hot < 0.5) {
    if (mt == 1.0) { let g = sin((fp.y + 2.2 * sin(fp.x * 0.17 + hash(vec2f(floor(fp.x / 9.0), 3.0)) * 6.0)) * 1.25); c *= 1.0 + 0.07 * g; }
    else if (mt == 2.0) { let row = floor(fp.y / 4.0); let bx = fp.x + gmod(row, 2.0) * 4.0; let mortar = gmod(fp.y, 4.0) < 1.0 || gmod(bx, 8.0) < 1.0;
      if (mortar) { c *= 0.72; } else { c *= 1.0 + (hash(vec2f(floor(bx / 8.0), row)) - 0.5) * 0.12; } }
    else if (mt == 3.0) { let s = sin((fp.x - fp.y) * 0.06) * 0.5 + 0.5; c *= 0.93 + 0.14 * s; c += pow(s, 12.0) * 0.06; }
    else if (mt == 4.0) { var s = 0.0; if (gmod(fp.x + fp.y, 29.0) < 1.0 && hash(vec2f(floor((fp.x - fp.y) / 7.0), 1.0)) > 0.45) { s = 1.0; } c = mix(c, vec3f(1.0), 0.09 * s + 0.03); }
    else if (mt == 5.0) { c *= 1.0 + (hash(floor(fp / 2.0)) - 0.5) * 0.09; }
  }
  if (st == 4.0 || st == 1.0) {
    var k = 0.55; if (st == 4.0) { k = 1.0; }
    let up = openAt(p + vec2i(0, -1)); let lf = openAt(p + vec2i(-1, 0)); let dn = openAt(p + vec2i(0, 1)); let rt = openAt(p + vec2i(1, 0));
    let up2 = openAt(p + vec2i(0, -2)) * (1.0 - up);
    c *= 1.0 + k * (0.13 * up + 0.06 * lf + 0.05 * up2 - 0.13 * dn - 0.06 * rt);
  }
  if (st == 2.0 && em < 0.1) {
    let d = textureLoad(uDepth, p, 0).r * 255.0;
    if (d < 0.5) {
      let wv = 0.5 + 0.5 * sin(fp.x * 0.35 + u.time * 2.2 + sin(fp.x * 0.11 - u.time * 0.9) * 2.0);
      c = mix(c, vec3f(1.0), 0.16 + 0.16 * wv);
    } else if (d < 120.0) {
      let q = fp * 0.16; let t = u.time * 0.7;
      var cs = abs(sin(q.x + sin(q.y * 1.3 + t) + t) + sin(q.y * 0.9 - sin(q.x * 1.1 - t * 1.3) - t * 0.8));
      cs = pow(max(0.0, 1.0 - cs * 0.6), 4.0);
      c += cs * 0.10 * (1.0 - d / 120.0) * vec3f(0.7, 0.9, 1.0);
    }
  }
  let bl = textureSampleLevel(uBloomA, smp, uv, 0.0).rgb * 0.75 + textureSampleLevel(uBloomB, smp, uv, 0.0).rgb * 1.1;
  let L = textureSampleLevel(uLight, smp, uv, 0.0);
  let bb = textureSampleLevel(uBloomB, smp, uv, 0.0).rgb; let bm = max(bb.r, max(bb.g, bb.b));
  let lc = mix(vec3f(1.0, 0.78, 0.52), bb / max(1e-3, bm), smoothstep(0.02, 0.15, bm) * 0.6);
  let selfl = max(em * smoothstep(0.2, 0.7, dot(c, vec3f(0.3, 0.59, 0.11))), hot);
  var dark = 0.16; if (st == 0.0) { dark = 0.55; }
  let amb = mix(1.0, dark, u.night);
  let lit = c * (amb + L.r * lc * mix(0.22, 1.35, u.night));
  c = mix(lit, max(lit, c), selfl) + bl * mix(0.55, 0.85, u.night);
  if (u.view == 3) {
    let v = vec2f(bilin(uVx, uv, vec2i(textureDimensions(uVx))).r, bilin(uVy, uv, vec2i(textureDimensions(uVy))).r); let sp = length(v);
    var dir = vec2f(0.0); if (sp > 1e-4) { dir = v / sp; }
    var acc = 0.0;
    for (var k = 0; k <= 10; k++) { let q = fp - dir * f32(k) * 1.2; let h = hash(floor(q / 3.0)); acc += step(0.975, h) * (1.0 - f32(k) / 11.0); }
    acc *= 0.6 + 0.4 * sin(u.time * 3.0 - dot(fp, dir) * 0.25);
    var opn = 0.0; if (st < 0.5 || st == 3.0 || st == 5.0) { opn = 1.0; }
    let m = smoothstep(0.01, 0.15, sp) * opn;
    let col = mix(vec3f(0.2, 0.5, 1.0), mix(vec3f(0.2, 1.0, 0.9), vec3f(1.0, 0.85, 0.2), smoothstep(0.4, 1.5, sp)), smoothstep(0.05, 0.5, sp));
    c = c * 0.55 + col * min(1.0, acc * 0.9) * m + col * 0.06 * m;
  }
  return vec4f(c, 1.0);
}`;

const FS_FINAL = HEAD + /* wgsl */ `
@group(0) @binding(1) var uScene: texture_2d<f32>;
@group(0) @binding(2) var smp: sampler;
@group(0) @binding(3) var uType: texture_2d<u32>;
@group(0) @binding(4) var uProp: texture_2d<f32>;
fn smoothable(t: u32) -> bool { if (t == 0u) { return true; } let st = floor(textureLoad(uProp, vec2i(i32(t), 0), 0).r * 255.0 + 0.5); return st == 1.0 || st == 2.0 || st == 4.0; }
// Formglättung (siehe gfx.ts): u.night trägt hier den Bonus des eigenen Stoffs, 0 = aus
@fragment fn fs(@builtin(position) fpos: vec4f) -> @location(0) vec4f {
  let suv = fpos.xy / u.canvas;
  let uv = suv + u.shake / u.worldF;
  let tx = uv * u.worldF - 0.5; let i = floor(tx); let f = clamp((tx - i - 0.5) * u.scale + 0.5, vec2f(0.0), vec2f(1.0));
  var c = textureSampleLevel(uScene, smp, (i + f + 0.5) / u.worldF, 0.0).rgb;
  if (u.night > 0.0) {
    // 4×4 Zellen, gaußgewichtet (siehe gfx.ts); u.night = Stufe (1 leicht, 2 stark), Breite und Bonus kommen aus den Konstanten unten
    let fr = tx - i; let i0 = vec2i(i); let hi = u.world - 1; let lo = vec2i(0);
    let sg = select(0.8, 0.6, u.night < 1.5); let bias = 0.0;
    var gx = array<f32, 4>(0.0, 0.0, 0.0, 0.0); var gy = array<f32, 4>(0.0, 0.0, 0.0, 0.0);
    for (var k = 0; k < 4; k++) { let dx = f32(k - 1) - fr.x; let dy = f32(k - 1) - fr.y; gx[k] = exp(-dx * dx / (2.0 * sg * sg)); gy[k] = exp(-dy * dy / (2.0 * sg * sg)); }
    var id = array<u32, 16>(0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u);
    var wt = array<f32, 16>(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
    var wsum = 0.0;
    for (var k = 0; k < 16; k++) { let cx = k & 3; let cy = k >> 2; id[k] = textureLoad(uType, clamp(i0 + vec2i(cx - 1, cy - 1), lo, hi), 0).r; wt[k] = gx[cx] * gy[cy]; wsum += wt[k]; }
    let own = select(2, 1, fr.y < 0.5) * 4 + select(2, 1, fr.x < 0.5);
    let oid = id[own]; var ownF = 0.0;
    for (var k = 0; k < 16; k++) { if (id[k] == oid) { ownF += wt[k]; } }
    let ownS = ownF / wsum + bias; var bs = ownS; var best = own;
    if (smoothable(oid)) {
      for (var k = 5; k < 11; k++) {
        if (k == 7 || k == 8) { continue; }
        let cid = id[k];
        if (cid == oid || !smoothable(cid)) { continue; }
        var f = 0.0;
        for (var j = 0; j < 16; j++) { if (id[j] == cid) { f += wt[j]; } }
        f = f / wsum;
        if (f > bs) { bs = f; best = k; }
      }
    }
    let dc = vec2f(select(fr.x - 1.0, fr.x, fr.x < 0.5), select(fr.y - 1.0, fr.y, fr.y < 0.5));
    let t = select(smoothstep(0.0, 0.1, bs - ownS), 0.0, max(abs(dc.x), abs(dc.y)) < 0.3);
    let bc = clamp(i0 + vec2i((best & 3) - 1, (best >> 2) - 1), lo, hi); let oc = clamp(i0 + vec2i((own & 3) - 1, (own >> 2) - 1), lo, hi);
    c = mix(textureSampleLevel(uScene, smp, (vec2f(oc) + 0.5) / u.worldF, 0.0).rgb, textureSampleLevel(uScene, smp, (vec2f(bc) + 0.5) / u.worldF, 0.0).rgb, t);
  }
  if (u.fx == 1) {
    let l = dot(c, vec3f(0.299, 0.587, 0.114)); c = mix(vec3f(l), c, 1.07);
    c = mix(c, c * c * (3.0 - 2.0 * c), 0.18);
    let d = suv - 0.5; c *= 1.0 - 0.32 * dot(d, d) * 1.6;
    c += (hash(fpos.xy + fract(u.time) * 61.0) - 0.5) / 255.0;
  }
  return vec4f(clamp(c, vec3f(0.0), vec3f(1.0)), 1.0);
}`;

const SRC: Record<string, string> = { compose: FS_COMPOSE, bright: FS_BRIGHT, blur: FS_BLUR, down: FS_DOWN, light: FS_LIGHT, scene: FS_SCENE, final: FS_FINAL };

/** Gerät und fertig übersetzte Pipelines; wird einmal angelegt und von allen Canvas-Neuaufbauten geteilt */
export interface GpuResources { device: any; format: string; pipes: Record<string, any>; prop: any; lost: boolean; air: AirPipes | null }

let probe: Promise<GpuResources | null> | null = null;

/** WebGPU vorbereiten (einmalig, async). null = nicht verfügbar → Rückfall auf WebGL2 */
export function initWebGPU(): Promise<GpuResources | null> {
  if (probe) return probe;
  probe = (async () => {
    try {
      const gpu = (navigator as any).gpu;
      if (!gpu) return null;
      const adapter = await gpu.requestAdapter({ powerPreference: 'high-performance' });
      if (!adapter) return null;
      const device = await adapter.requestDevice();
      const format = gpu.getPreferredCanvasFormat();
      const res: GpuResources = { device, format, pipes: {}, prop: null, lost: false, air: null };
      device.lost.then(() => { res.lost = true; probe = null; }); // Gerät verloren (Fenster zu/Ruhezustand/Treiberreset): nächster initWebGPU() baut ein neues
      device.pushErrorScope('validation');
      const mk = async (name: string, fmt: string) => {
        const mod = device.createShaderModule({ code: SRC[name] });
        const info = await mod.getCompilationInfo();
        const err = info.messages.find((m: any) => m.type === 'error');
        if (err) throw new Error(`WGSL ${name}: ${err.message} (Zeile ${err.lineNum})`);
        res.pipes[name] = await device.createRenderPipelineAsync({
          layout: 'auto',
          vertex: { module: mod, entryPoint: 'vs' },
          fragment: { module: mod, entryPoint: 'fs', targets: [{ format: fmt }] },
          primitive: { topology: 'triangle-list' },
        });
      };
      await Promise.all([mk('compose', 'rgba8unorm'), mk('bright', 'rgba8unorm'), mk('blur', 'rgba8unorm'), mk('down', 'rgba8unorm'),
        mk('light', 'rgba16float'), mk('scene', 'rgba8unorm'), mk('final', format)]);
      res.air = await buildAirPipes(device);
      const v = await device.popErrorScope();
      if (v) throw new Error(`WebGPU: ${v.message}`);
      // Stofftabelle: R = Zustand, G = Eigenleuchten, B = Texturklasse
      const pd = new Uint8Array(256 * 4);
      E.forEach((e, i) => {
        if (i >= 256) return;
        pd[i * 4] = STATE[i] ?? S_NONE;
        pd[i * 4 + 1] = Math.round((EMIT[e.key] ?? (STATE[i] === S_ENERGY ? 0.6 : 0)) * 255);
        pd[i * 4 + 2] = MAT[e.key] ?? MAT_NONE;
        pd[i * 4 + 3] = 255;
      });
      const U = (globalThis as any).GPUTextureUsage;
      res.prop = device.createTexture({ size: [256, 1], format: 'rgba8unorm', usage: U.TEXTURE_BINDING | U.COPY_DST });
      device.queue.writeTexture({ texture: res.prop }, pd, { bytesPerRow: 1024 }, [256, 1]);
      return res;
    } catch (e) { console.warn('WebGPU nicht verfügbar', e); return null; }
  })();
  return probe;
}

interface Tx { t: any; v: any; w: number; h: number }

export class GpuGfx {
  private d: any; private q: any; private cx: any; private R: GpuResources;
  private smp: any; private ubufs: any[] = []; private un = 0;
  private color!: Tx; private type!: Tx; private temp!: Tx; private depth!: Tx; private vx!: Tx; private vy!: Tx; private gas!: Tx; private glow!: Tx;
  private comp!: Tx; private brightA!: Tx; private blurA1!: Tx; private blurA2!: Tx; private qA!: Tx; private qB!: Tx; private lightA!: Tx; private lightB!: Tx; private scene!: Tx;
  private propV: any; private glowRGBA = new Float32Array(0);
  private ww = 0; private wh = 0; private cw = 0; private ch = 0; private gw = 0; private gh = 0; private hazeVer = -1;
  private nightF = 0; private shakeAmp = 0; private lastP = 0; private t0 = performance.now();
  private ud = new DataView(new ArrayBuffer(U_SIZE));

  /** Legt den WebGPU-Kontext an (synchron; Gerät und Pipelines kommen aus initWebGPU) */
  static create(canvas: HTMLCanvasElement, res: GpuResources): GpuGfx | null {
    if (res.lost) return null;
    const cx = canvas.getContext('webgpu') as any;
    if (!cx) return null;
    cx.configure({ device: res.device, format: res.format, alphaMode: 'opaque' });
    return new GpuGfx(cx, res);
  }

  private constructor(cx: any, R: GpuResources) {
    this.cx = cx; this.R = R; this.d = R.device; this.q = R.device.queue;
    this.smp = this.d.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });
    this.propV = R.prop.createView();
  }

  private tex(w: number, h: number, format: string, rt = false): Tx {
    const U = (globalThis as any).GPUTextureUsage;
    const t = this.d.createTexture({ size: [w, h], format, usage: U.TEXTURE_BINDING | U.COPY_DST | (rt ? U.RENDER_ATTACHMENT : 0) });
    return { t, v: t.createView(), w, h };
  }
  private free(...xs: (Tx | undefined)[]) { for (const x of xs) x?.t.destroy(); }

  private ensure(sim: Sim) {
    if (sim.w === this.ww && sim.h === this.wh && sim.cw === this.cw && sim.ch === this.ch && sim.gw === this.gw && sim.gh === this.gh) return;
    this.free(this.color, this.type, this.temp, this.depth, this.vx, this.vy, this.gas, this.glow, this.comp, this.brightA, this.blurA1, this.blurA2, this.qA, this.qB, this.lightA, this.lightB, this.scene);
    const w = sim.w, h = sim.h;
    this.ww = w; this.wh = h; this.cw = sim.cw; this.ch = sim.ch; this.gw = sim.gw; this.gh = sim.gh; this.hazeVer = -1;
    this.color = this.tex(w, h, 'rgba8unorm'); this.type = this.tex(w, h, 'r16uint'); this.temp = this.tex(w, h, 'r32float'); this.depth = this.tex(w, h, 'r8unorm');
    this.vx = this.tex(sim.cw, sim.ch, 'r32float'); this.vy = this.tex(sim.cw, sim.ch, 'r32float');
    this.gas = this.tex(sim.gw, sim.gh, 'rgba32float'); this.glow = this.tex(sim.gw, sim.gh, 'rgba32float');
    this.glowRGBA = new Float32Array(sim.gw * sim.gh * 4);
    this.comp = this.tex(w, h, 'rgba8unorm', true);
    const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2), qw = Math.ceil(w / 4), qh = Math.ceil(h / 4);
    this.brightA = this.tex(hw, hh, 'rgba8unorm', true); this.blurA1 = this.tex(hw, hh, 'rgba8unorm', true); this.blurA2 = this.tex(hw, hh, 'rgba8unorm', true);
    this.qA = this.tex(qw, qh, 'rgba8unorm', true); this.qB = this.tex(qw, qh, 'rgba8unorm', true);
    this.lightA = this.tex(qw, qh, 'rgba16float', true); this.lightB = this.tex(qw, qh, 'rgba16float', true);
    this.scene = this.tex(w, h, 'rgba8unorm', true);
  }

  private up(x: Tx, data: ArrayBufferView, bytesPerPixel: number) {
    this.q.writeTexture({ texture: x.t }, data, { bytesPerRow: x.w * bytesPerPixel }, [x.w, x.h]);
  }

  /** Ein Vollbild-Durchgang; `ents` sind die Ressourcen ab Bindung 1, `set` füllt die Uniforms */
  private pass(enc: any, name: string, to: any, ents: any[], set: (d: DataView) => void) {
    const U = (globalThis as any).GPUBufferUsage;
    if (this.un >= this.ubufs.length) this.ubufs.push(this.d.createBuffer({ size: U_SIZE, usage: U.UNIFORM | U.COPY_DST }));
    const ub = this.ubufs[this.un++];
    set(this.ud); this.q.writeBuffer(ub, 0, this.ud.buffer);
    const pipe = this.R.pipes[name];
    const bg = this.d.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: ub } }, ...ents.map((r, i) => ({ binding: i + 1, resource: r }))] });
    const rp = enc.beginRenderPass({ colorAttachments: [{ view: to, loadOp: 'clear', storeOp: 'store', clearValue: { r: 0, g: 0, b: 0, a: 1 } }] });
    rp.setPipeline(pipe); rp.setBindGroup(0, bg); rp.draw(3); rp.end();
  }

  private shot: any = null;
  /** Nur für Tests: rendert ein Bild in eine Textur und liefert es als RGBA zurück */
  async readFrame(sim: Sim, rgba: Uint8ClampedArray, opt: GfxOptions): Promise<{ w: number; h: number; data: Uint8ClampedArray }> {
    const U = (globalThis as any).GPUTextureUsage, B = (globalThis as any).GPUBufferUsage;
    const fx = opt.fx && (opt.view === 'normal' || opt.view === 'flow'), k = fx ? 2 : 1, w = sim.w * k, h = sim.h * k;
    const t = this.d.createTexture({ size: [w, h], format: this.R.format, usage: U.RENDER_ATTACHMENT | U.COPY_SRC });
    const bpr = Math.ceil((w * 4) / 256) * 256, buf = this.d.createBuffer({ size: bpr * h, usage: B.COPY_DST | B.MAP_READ });
    this.shot = { t, buf, bpr, w, h };
    this.render(sim, rgba, opt);
    await buf.mapAsync((globalThis as any).GPUMapMode.READ);
    const src = new Uint8Array(buf.getMappedRange()), out = new Uint8ClampedArray(w * h * 4), bgra = this.R.format.startsWith('bgra');
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const a = y * bpr + x * 4, b = (y * w + x) * 4;
      out[b] = src[a + (bgra ? 2 : 0)]; out[b + 1] = src[a + 1]; out[b + 2] = src[a + (bgra ? 0 : 2)]; out[b + 3] = 255;
    }
    buf.unmap(); buf.destroy(); t.destroy();
    return { w, h, data: out };
  }

  render(sim: Sim, rgba: Uint8ClampedArray, opt: GfxOptions) {
    if (this.R.lost) throw new Error('WebGPU-Gerät verloren');
    this.ensure(sim);
    this.un = 0;
    const w = sim.w, h = sim.h, time = (performance.now() - this.t0) / 1000, ud = this.ud;
    const fx = opt.fx && (opt.view === 'normal' || opt.view === 'flow');
    this.up(this.color, rgba, 4);
    const haze = sim.gpuHaze && (opt.view === 'normal' || opt.view === 'flow');
    if (haze && sim.hazeVer !== this.hazeVer) {
      this.hazeVer = sim.hazeVer; // Gasschwaden mischt render.ts; die Gas-Textur bleibt leer
      const n = sim.gw * sim.gh, g = sim.glow, o = this.glowRGBA;
      for (let i = 0; i < n; i++) { o[i * 4] = g[i * 3]; o[i * 4 + 1] = g[i * 3 + 1]; o[i * 4 + 2] = g[i * 3 + 2]; }
      this.up(this.glow, o, 16);
    }
    const smooth = (opt.view === 'normal' || opt.view === 'flow') ? (opt.smooth ?? 0) : 0;
    if (fx || haze || smooth) this.up(this.type, sim.type, 2);
    const enc = this.d.createCommandEncoder();
    const base = (d: DataView) => { d.setInt32(0, w, true); d.setInt32(4, h, true); d.setFloat32(16, sim.gw, true); d.setFloat32(20, sim.gh, true); d.setFloat32(60, time, true); d.setInt32(68, fx ? 1 : 0, true); d.setInt32(76, haze ? 1 : 0, true); };
    this.pass(enc, 'compose', this.comp.v, [this.color.v, this.type.v, this.propV, this.gas.v, this.glow.v], base);
    const src = this.comp;
    if (fx) {
      this.up(this.temp, sim.temp, 4);
      if (sim.ldep && sim.ldep.length === w * h) this.up(this.depth, sim.ldep, 1);
      if (opt.view === 'flow') { this.up(this.vx, sim.vx, 4); this.up(this.vy, sim.vy, 4); }
      const A = this.brightA, B1 = this.blurA1, B2 = this.blurA2, Q1 = this.qA, Q2 = this.qB;
      this.pass(enc, 'bright', A.v, [src.v, this.type.v, this.temp.v, this.propV], base);
      const blur = (s: Tx, dst: Tx, dx: number, dy: number) => this.pass(enc, 'blur', dst.v, [s.v, this.smp], (d) => { d.setInt32(8, dst.w, true); d.setInt32(12, dst.h, true); d.setFloat32(24, dx, true); d.setFloat32(28, dy, true); });
      blur(A, B1, 1, 0); blur(B1, B2, 0, 1);
      this.pass(enc, 'down', Q1.v, [B2.v, this.smp], (d) => { d.setInt32(8, Q1.w, true); d.setInt32(12, Q1.h, true); });
      blur(Q1, Q2, 1.4, 0); blur(Q2, Q1, 0, 1.4);
      for (let k = 0; k < 8; k++) {
        const s = k & 1 ? this.lightB : this.lightA, dst = k & 1 ? this.lightA : this.lightB;
        this.pass(enc, 'light', dst.v, [s.v, Q1.v, this.type.v, this.propV], (d) => { d.setInt32(0, w, true); d.setInt32(4, h, true); d.setInt32(8, dst.w, true); d.setInt32(12, dst.h, true); });
      }
    }
    this.nightF += ((opt.night && fx ? 1 : 0) - this.nightF) * 0.08;
    const viewId = opt.view === 'normal' ? 0 : opt.view === 'heat' ? 1 : opt.view === 'pressure' ? 2 : 3;
    this.pass(enc, 'scene', this.scene.v, [src.v, this.type.v, this.propV, this.depth.v, this.temp.v, this.blurA2.v, this.qA.v, this.lightA.v, this.vx.v, this.vy.v, this.smp],
      (d) => { base(d); d.setFloat32(64, this.nightF, true); d.setInt32(72, viewId, true); });
    let sx = 0, sy = 0;
    if (fx && opt.shake) {
      const pr = sim.pres; let mp = 0;
      for (let i = 0; i < pr.length; i++) { const v = pr[i] < 0 ? -pr[i] : pr[i]; if (v > mp) mp = v; }
      const rise = mp - this.lastP; this.lastP = mp;
      if (rise > 10) this.shakeAmp = Math.min(2.5, Math.max(this.shakeAmp, Math.log10(rise / 8) * 1.2));
      this.shakeAmp *= 0.86; if (this.shakeAmp < 0.05) this.shakeAmp = 0;
      sx = (Math.random() * 2 - 1) * this.shakeAmp; sy = (Math.random() * 2 - 1) * this.shakeAmp;
    } else this.shakeAmp = 0;
    const cv = this.cx.canvas as HTMLCanvasElement, k = smooth ? smoothK(w, h) : fx ? 2 : 1;
    if (cv.width !== w * k || cv.height !== h * k) { cv.width = w * k; cv.height = h * k; }
    const scale = (cv.width / w) * Math.max(1, opt.zoom);
    this.pass(enc, 'final', (this.shot ? this.shot.t : this.cx.getCurrentTexture()).createView(), [this.scene.v, this.smp, this.type.v, this.propV], (d) => {
      d.setInt32(0, w, true); d.setInt32(4, h, true); d.setFloat32(64, smooth, true);
      d.setFloat32(32, cv.width, true); d.setFloat32(36, cv.height, true); d.setFloat32(40, w, true); d.setFloat32(44, h, true);
      d.setFloat32(48, sx, true); d.setFloat32(52, sy, true); d.setFloat32(56, scale, true); d.setFloat32(60, time, true); d.setInt32(68, fx ? 1 : 0, true);
    });
    if (this.shot) { const t = this.shot; enc.copyTextureToBuffer({ texture: t.t }, { buffer: t.buf, bytesPerRow: t.bpr }, [t.w, t.h]); this.shot = null; }
    this.q.submit([enc.finish()]);
  }
}
