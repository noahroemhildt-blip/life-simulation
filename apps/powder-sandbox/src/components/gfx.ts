/**
 * Grafik-Nachbearbeitung auf der Grafikkarte (WebGL2).
 *
 * Die CPU zeichnet wie bisher das fertige Farbbild (`Sim.render`). Dieses Bild und ein paar Rohfelder der Simulation
 * (Stoff je Pixel, Temperatur, Flüssigkeitstiefe, Luftgitter) werden als Texturen hochgeladen; alle Effekte laufen im Shader:
 * Bloom, 2D-Licht mit Schatten (Tag/Nacht), Kanten-Schattierung, Stoff-Texturen, Wasser-Glanz und Lichtmuster,
 * Strömungsansicht, Farbabstimmung, Vignette, Bildwackeln und scharfe Pixel-Skalierung.
 * Die Effekte rechnen in Weltauflösung (384 × 240) bzw. darunter; nur der letzte Durchgang läuft in Bildschirmauflösung
 * (fest 2 × Weltgröße) und liest dort ein bis zwei Texel. Die Simulation selbst wird dadurch nicht langsamer.
 */
import { ELEMENTS as E, ID } from '../sim/elements';
import { CELL, STATE, S_ENERGY, S_GAS, S_LIQUID, S_NONE, S_POWDER, S_SOLID } from '../sim/engine';
import type { Sim } from '../sim/engine';

export interface GfxOptions {
  /** alle Effekte an (aus = nur scharfe Skalierung des CPU-Bildes) */
  fx: boolean;
  /** 0 = Tag, 1 = Nacht (weich überblendet) */
  night: boolean;
  /** Bildwackeln bei starken Druckstößen */
  shake: boolean;
  view: 'normal' | 'heat' | 'pressure' | 'flow';
  /** Lupe (CSS-Vergrößerung): bei Vergrößerung wird nächster Nachbar statt weicher Kanten genutzt */
  zoom: number;
}

// Stoffklassen für Texturen
const MAT_NONE = 0, MAT_WOOD = 1, MAT_BRICK = 2, MAT_METAL = 3, MAT_GLASS = 4, MAT_STONE = 5;
const MAT: Record<string, number> = {
  WOOD: MAT_WOOD, TBUD: MAT_WOOD,
  BRCK: MAT_BRICK,
  METL: MAT_METAL, STEL: MAT_METAL, WIRE: MAT_METAL, GOLD: MAT_METAL, TITN: MAT_METAL, BRNZ: MAT_METAL, TIN: MAT_METAL, CADM: MAT_METAL, SODM: MAT_METAL, EMAG: MAT_METAL,
  GLAS: MAT_GLASS, ICE: MAT_GLASS, DRYI: MAT_GLASS,
  STNE: MAT_STONE, GRNT: MAT_STONE, MARB: MAT_STONE, BASL: MAT_STONE, OBSD: MAT_STONE, CNCR: MAT_STONE, ASPH: MAT_STONE,
};
/** Eigenleuchten je Stoff (0–1); zusätzlich leuchtet alles, was heiß ist */
const EMIT: Record<string, number> = {
  FIRE: 1, FLAM: 1, LAVA: 0.85, MELT: 0.55, SPRK: 0.7, NEON: 0.55, LAMP: 0.9, THRM: 0, PHOT: 0.9, NEUT: 0.6, PROT: 0.6, BOLT: 1, LIGH: 1, PLSM: 1,
};

/** Auflösung der Flammen-Textur: Vielfaches der Weltgröße (gleich dem Zeichenpuffer mit Effekten) */
const FLAME_K = 2;

const VS = `#version 300 es
void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

const COMMON = `#version 300 es
precision highp float; precision highp int; precision highp usampler2D;
out vec4 o;
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
`;

/**
 * Zusammensetzen (Weltauflösung): CPU-Farbe + weiche Gasschwaden + Glühen. Die CPU liefert nur die kleinen Puffer
 * (3 × 3 Pixel je Zelle, `Sim.gas` RGBA = Farbsumme und Menge, `Sim.glow` RGB); bilineares Abtasten und Mischen je Pixel
 * passiert hier – gleiche Formeln wie `gasAt`/`glowAt` in render.ts.
 */
const FS_COMPOSE = COMMON + `
uniform sampler2D uColor; uniform usampler2D uType; uniform sampler2D uProp; uniform sampler2D uGas; uniform sampler2D uGlow;
uniform ivec2 uWorld; uniform vec2 uG; uniform int uHaze;
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy); vec3 c = texelFetch(uColor, p, 0).rgb;
  if (uHaze == 1) {
    uint t = texelFetch(uType, p, 0).r; float st = floor(texelFetch(uProp, ivec2(int(t), 0), 0).r * 255.0 + 0.5);
    vec2 g = ((vec2(p) + 0.5) / 3.0) / uG;
    if (t == 0u || st == 3.0) { vec4 gs = texture(uGas, g); if (gs.a > 0.01) c = mix(c, gs.rgb / gs.a / 255.0, min(0.95, gs.a / 9.0 * 1.4)); }
    c += texture(uGlow, g).rgb / 255.0;
  }
  o = vec4(c, 1.0);
}`;

/** Helle, leuchtende Anteile (halbe Auflösung): je Ausgabetexel 2 × 2 Weltpixel */
const FS_BRIGHT = COMMON + `
uniform sampler2D uColor; uniform usampler2D uType; uniform sampler2D uTemp; uniform sampler2D uProp; uniform sampler2D uFlame;
uniform ivec2 uWorld; uniform int uFl;
void main(){
  ivec2 b = ivec2(gl_FragCoord.xy) * 2; vec3 acc = vec3(0.0);
  for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
    ivec2 p = min(b + ivec2(i, j), uWorld - 1);
    vec3 c = texelFetch(uColor, p, 0).rgb; uint t = texelFetch(uType, p, 0).r;
    float em = texelFetch(uProp, ivec2(int(t), 0), 0).g;
    float tt = texelFetch(uTemp, p, 0).r;
    float lum = dot(c, vec3(0.299, 0.587, 0.114));
    float w = max(em * smoothstep(0.25, 0.75, lum), smoothstep(520.0, 1500.0, tt) * (t == 0u ? 0.0 : 1.0));
    acc += c * w;
    if (uFl == 1) acc += texture(uFlame, (vec2(p) + 0.5) / vec2(uWorld)).rgb * 1.1; // Flammen leuchten (Bloom und Licht)
  }
  o = vec4(acc * 0.25, 1.0);
}`;

/** Trennbarer Weichzeichner (9 Taps über 5 lineare Abtastungen) */
const FS_BLUR = COMMON + `
uniform sampler2D uSrc; uniform vec2 uDir; uniform vec2 uSize;
void main(){
  vec2 uv = gl_FragCoord.xy / uSize; vec2 d = uDir / uSize;
  vec3 c = texture(uSrc, uv).rgb * 0.227027;
  c += (texture(uSrc, uv + d * 1.3846).rgb + texture(uSrc, uv - d * 1.3846).rgb) * 0.316216;
  c += (texture(uSrc, uv + d * 3.2308).rgb + texture(uSrc, uv - d * 3.2308).rgb) * 0.070270;
  o = vec4(c, 1.0);
}`;

/** Verkleinern (Viertel-Auflösung), bilinear */
const FS_DOWN = COMMON + `
uniform sampler2D uSrc; uniform vec2 uSize;
void main(){ o = vec4(texture(uSrc, gl_FragCoord.xy / uSize).rgb, 1.0); }`;

/**
 * Lichtausbreitung (Viertel-Auflösung, 4 × 4 Weltpixel je Texel): R = ankommendes Licht, G = durchgelassenes Licht.
 * Feststoffe und Pulver werden beleuchtet, lassen aber nichts durch → Schatten. Mehrere Durchgänge je Bild, mit dem Ergebnis
 * des letzten Bildes als Start (konvergiert über die Zeit).
 */
const FS_LIGHT = COMMON + `
uniform sampler2D uPrev; uniform sampler2D uEmit; uniform usampler2D uType; uniform sampler2D uProp; uniform ivec2 uWorld; uniform ivec2 uSize;
float occAt(ivec2 p){ uint t = texelFetch(uType, clamp(p, ivec2(0), uWorld - 1), 0).r; float s = texelFetch(uProp, ivec2(int(t), 0), 0).r * 255.0;
  return s > 3.5 && s < 4.5 ? 1.0 : (s > 0.5 && s < 1.5 ? 0.9 : (s > 1.5 && s < 2.5 ? 0.35 : 0.0)); }
void main(){
  ivec2 q = ivec2(gl_FragCoord.xy); ivec2 w = q * 4;
  float occ = (occAt(w + ivec2(1, 1)) + occAt(w + ivec2(2, 1)) + occAt(w + ivec2(1, 2)) + occAt(w + ivec2(2, 2))) * 0.25;
  float mx = 0.0, sm = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    if (i == 0 && j == 0) continue;
    float v = texelFetch(uPrev, clamp(q + ivec2(i, j), ivec2(0), uSize - 1), 0).g * ((i != 0 && j != 0) ? 0.93 : 1.0);
    mx = max(mx, v); sm += v;
  }
  vec3 e = texelFetch(uEmit, q, 0).rgb;
  float src = dot(e, vec3(0.4, 0.4, 0.2)) * 3.0;
  float inc = max(src, (mx * 0.6 + sm / 8.0 * 0.4) * 0.955);
  o = vec4(min(inc, 1.5), min(inc, 1.5) * (1.0 - occ), 0.0, 1.0);
}`;

/** Szene in Weltauflösung: CPU-Farbe + Kanten, Texturen, Wasser, Licht, Bloom, Strömung, Farbabstimmung */
const FS_SCENE = COMMON + `
uniform sampler2D uColor; uniform usampler2D uType; uniform sampler2D uProp; uniform sampler2D uDepth; uniform sampler2D uTemp;
uniform sampler2D uBloomA; uniform sampler2D uBloomB; uniform sampler2D uLight; uniform sampler2D uVx; uniform sampler2D uVy;
uniform ivec2 uWorld; uniform float uTime; uniform float uNight; uniform int uFx; uniform int uView;
vec4 prop(ivec2 p){ uint t = texelFetch(uType, clamp(p, ivec2(0), uWorld - 1), 0).r; return texelFetch(uProp, ivec2(int(t), 0), 0); }
float stOf(vec4 pr){ return floor(pr.r * 255.0 + 0.5); }
float openAt(ivec2 p){ if (p.x < 0 || p.y < 0 || p.x >= uWorld.x || p.y >= uWorld.y) return 0.0; float s = stOf(prop(p)); return (s < 0.5 || s == 3.0 || s == 5.0) ? 1.0 : 0.0; }
float liqAt(ivec2 p){ if (p.y < 0) return 0.0; return stOf(prop(p)) == 2.0 ? 1.0 : 0.0; }
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy); vec2 uv = (vec2(p) + 0.5) / vec2(uWorld);
  vec3 c = texelFetch(uColor, p, 0).rgb;
  if (uFx == 0 || uView == 1 || uView == 2) { o = vec4(c, 1.0); return; }
  vec4 pr = prop(p); float st = stOf(pr); float mat = floor(pr.b * 255.0 + 0.5); float em = pr.g;
  float tt = texelFetch(uTemp, p, 0).r; float hot = smoothstep(520.0, 1500.0, tt);
  vec2 fp = vec2(p);
  // Stoff-Texturen (nur kalte Feststoffe; Glut und Risse der CPU bleiben sichtbar)
  if (st == 4.0 && hot < 0.5) {
    if (mat == 1.0) { float g = sin((fp.y + 2.2 * sin(fp.x * 0.17 + hash(vec2(floor(fp.x / 9.0), 3.0)) * 6.0)) * 1.25); c *= 1.0 + 0.07 * g; }
    else if (mat == 2.0) { float row = floor(fp.y / 4.0); float bx = fp.x + mod(row, 2.0) * 4.0; bool mortar = mod(fp.y, 4.0) < 1.0 || mod(bx, 8.0) < 1.0;
      c *= mortar ? 0.72 : 1.0 + (hash(vec2(floor(bx / 8.0), row)) - 0.5) * 0.12; }
    else if (mat == 3.0) { float s = sin((fp.x - fp.y) * 0.06) * 0.5 + 0.5; c *= 0.93 + 0.14 * s; c += pow(s, 12.0) * 0.06; }
    else if (mat == 4.0) { float s = mod(fp.x + fp.y, 29.0) < 1.0 && hash(vec2(floor((fp.x - fp.y) / 7.0), 1.0)) > 0.45 ? 1.0 : 0.0; c = mix(c, vec3(1.0), 0.09 * s + 0.03); }
    else if (mat == 5.0) { c *= 1.0 + (hash(floor(fp / 2.0)) - 0.5) * 0.09; }
  }
  // Kanten: Licht von oben links (Oberkante hell, Unterkante dunkel) → Tiefe; Pulver schwächer
  if (st == 4.0 || st == 1.0) {
    float k = st == 4.0 ? 1.0 : 0.55;
    float up = openAt(p + ivec2(0, -1)), lf = openAt(p + ivec2(-1, 0)), dn = openAt(p + ivec2(0, 1)), rt = openAt(p + ivec2(1, 0));
    float up2 = openAt(p + ivec2(0, -2)) * (1.0 - up);
    c *= 1.0 + k * (0.13 * up + 0.06 * lf + 0.05 * up2 - 0.13 * dn - 0.06 * rt);
  }
  // Wasser & Co.: heller Oberflächenglanz mit Welle, darunter wandernde Lichtmuster (nicht bei Lava)
  if (st == 2.0 && em < 0.1) {
    float d = texelFetch(uDepth, p, 0).r * 255.0;
    if (d < 0.5) {
      float wv = 0.5 + 0.5 * sin(fp.x * 0.35 + uTime * 2.2 + sin(fp.x * 0.11 - uTime * 0.9) * 2.0);
      c = mix(c, vec3(1.0), 0.16 + 0.16 * wv);
    } else if (d < 120.0) {
      vec2 q = fp * 0.16; float t = uTime * 0.7;
      float cs = abs(sin(q.x + sin(q.y * 1.3 + t) + t) + sin(q.y * 0.9 - sin(q.x * 1.1 - t * 1.3) - t * 0.8));
      cs = pow(max(0.0, 1.0 - cs * 0.6), 4.0);
      c += cs * 0.10 * (1.0 - d / 120.0) * vec3(0.7, 0.9, 1.0);
    }
  }
  // Bloom: halbe und viertel Auflösung, weich
  vec3 bl = texture(uBloomA, uv).rgb * 0.75 + texture(uBloomB, uv).rgb * 1.1;
  // Licht (Tag: leichte Aufhellung um Lichtquellen, Nacht: einzige Helligkeit außer Selbstleuchten)
  vec4 L = texture(uLight, uv);
  vec3 bb = texture(uBloomB, uv).rgb; vec3 lc = mix(vec3(1.0, 0.78, 0.52), bb / max(1e-3, max(bb.r, max(bb.g, bb.b))), smoothstep(0.02, 0.15, max(bb.r, max(bb.g, bb.b))) * 0.6);
  float self = max(em * smoothstep(0.2, 0.7, dot(c, vec3(0.3, 0.59, 0.11))), hot);
  float amb = mix(1.0, st == 0.0 ? 0.55 : 0.16, uNight);
  vec3 lit = c * (amb + L.r * lc * mix(0.22, 1.35, uNight));
  c = mix(lit, max(lit, c), self) + bl * mix(0.55, 0.85, uNight);
  // Strömungsansicht: Linien entlang der Luftgeschwindigkeit (animiert), Farbe nach Tempo
  if (uView == 3) {
    vec2 v = vec2(texture(uVx, uv).r, texture(uVy, uv).r); float sp = length(v);
    vec2 dir = sp > 1e-4 ? v / sp : vec2(0.0);
    float acc = 0.0;
    for (int k = 0; k <= 10; k++) { vec2 q = fp - dir * float(k) * 1.2; float h = hash(floor(q / 3.0)); acc += step(0.975, h) * (1.0 - float(k) / 11.0); }
    acc *= 0.6 + 0.4 * sin(uTime * 3.0 - dot(fp, dir) * 0.25);
    float open = (st < 0.5 || st == 3.0 || st == 5.0) ? 1.0 : 0.0;
    float m = smoothstep(0.01, 0.15, sp) * open;
    vec3 col = mix(vec3(0.2, 0.5, 1.0), mix(vec3(0.2, 1.0, 0.9), vec3(1.0, 0.85, 0.2), smoothstep(0.4, 1.5, sp)), smoothstep(0.05, 0.5, sp));
    c = c * 0.55 + col * min(1.0, acc * 0.9) * m + col * 0.06 * m;
  }
  o = vec4(c, 1.0);
}`;

/**
 * Flammen, Quelle (Weltauflösung): Stärke je Flammenpixel aus seiner Temperatur. Die Simulation liefert nur Teilchen
 * (heißes Gas); das Aussehen der Flamme entsteht erst im nächsten Durchgang.
 */
const FS_FIRESRC = COMMON + `
uniform usampler2D uType; uniform usampler2D uCtype; uniform sampler2D uTemp; uniform int uFire;
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy); vec2 v = vec2(0.0);
  if (int(texelFetch(uType, p, 0).r) == uFire) {
    float k = smoothstep(330.0, 850.0, texelFetch(uTemp, p, 0).r); // Powder-Toy-Flammen: 352 °C (verlöschend) … ~700 °C (frisch), Explosionen darüber
    if (texelFetch(uCtype, p, 0).r == 0u) v.x = 0.25 + 0.75 * k; else v.y = 0.3 + 0.7 * k; // frei (ctype 0) = Flamme, sonst brennender Brennstoff = Glutkörper
  }
  o = vec4(v, 0.0, 1.0);
}`;

/**
 * Flammen (doppelte Weltauflösung, vormultipliziertes RGBA): Jeder Bildpunkt sammelt die Flammenstärke von Teilchen UNTER sich
 * (die Flamme steigt auf), mit wachsender Breite und Schwankung nach oben und mit der Luftströmung geneigt. Ein nach oben
 * wanderndes Rauschen zerfranst die Zungen und lässt sie flackern; die Farbe folgt der Hitze wie bei einem Schwarzkörper
 * (Spitze dunkelrot → orange → gelb → heißer Kern fast weiß). Zusätzlich ein schwacher roter Hof.
 */
const FS_FLAME = COMMON + `
uniform sampler2D uSrc; uniform sampler2D uVx; uniform vec2 uWorldF; uniform vec2 uCellW; uniform float uTime; uniform float uK;
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
void main(){
  vec2 p = gl_FragCoord.xy / uK;
  float lean = clamp(texture(uVx, p / uCellW).r, -3.0, 3.0);
  float acc = 0.0;
  for (int k = 0; k < 22; k++) {
    float d = float(k);
    float w = 1.0 - d / 22.0; w = w * sqrt(w);
    float sway = (vn(vec2((p.y + d) * 0.09, uTime * 1.6 + p.x * 0.05)) - 0.5) * (1.5 + d * 0.5);
    float cx = p.x + sway - lean * d * 0.8;
    float r = 1.0 + d * 0.22;
    vec2 q = vec2(cx, p.y + d + 0.5);
    vec2 s = texture(uSrc, vec2(cx - r, q.y) / uWorldF).rg + texture(uSrc, q / uWorldF).rg * 1.4 + texture(uSrc, vec2(cx + r, q.y) / uWorldF).rg;
    acc += (s.x + s.y * 0.3) * w;
  }
  float h = acc * (1.25 / 19.0);
  float n = vn(p * vec2(0.5, 0.32) + vec2(0.0, uTime * 3.2)) * 0.6 + vn(p * vec2(1.1, 0.7) + vec2(3.7, uTime * 5.5)) * 0.4;
  float hh = h * (0.7 + 0.6 * n) + (n - 0.5) * 0.12 * min(1.0, h * 3.0);
  float m = smoothstep(0.10, 0.30, hh);
  float hv = clamp(hh * 1.5, 0.0, 1.0);
  vec3 col = mix(vec3(0.75, 0.12, 0.02), vec3(1.0, 0.45, 0.05), smoothstep(0.15, 0.4, hv));
  col = mix(col, vec3(1.0, 0.8, 0.25), smoothstep(0.4, 0.75, hv));
  col = mix(col, vec3(1.0, 0.95, 0.75), smoothstep(0.85, 1.0, hv));
  float halo = smoothstep(0.02, 0.2, h) * 0.18;
  float a = max(m * (0.6 + 0.4 * smoothstep(0.2, 0.7, hv)), halo);
  vec3 c = mix(vec3(0.9, 0.25, 0.04), col, m);
  // Glutkörper: glimmende Kohle, rot-orange, flackert ruhig (nie weiß)
  float em = texture(uSrc, p / uWorldF).g;
  float flick = 0.65 + 0.7 * vn(p * 0.7 + vec2(uTime * 0.9, -uTime * 1.3));
  vec3 ec = mix(vec3(0.5, 0.07, 0.01), vec3(1.0, 0.42, 0.07), clamp(em * flick, 0.0, 1.0));
  float ea = smoothstep(0.08, 0.25, em) * 0.92;
  o = vec4(c * a * (1.0 - ea) + ec * ea, a * (1.0 - ea) + ea);
}`;

/** Bildschirm: scharfe Pixel-Skalierung, Farbabstimmung, Vignette, Bildwackeln */
const FS_FINAL = COMMON + `
uniform sampler2D uScene; uniform sampler2D uFlame; uniform int uFl; uniform vec2 uCanvas; uniform vec2 uWorldF; uniform float uScale; uniform float uTime; uniform int uFx; uniform vec2 uShake;
void main(){
  vec2 suv = gl_FragCoord.xy / uCanvas; suv.y = 1.0 - suv.y;
  vec2 uv = suv + uShake / uWorldF;
  // scharfe bilineare Skalierung: Pixel bleiben eckig, nur die Kante wird geglättet
  vec2 tx = uv * uWorldF - 0.5; vec2 i = floor(tx); vec2 f = clamp((tx - i - 0.5) * uScale + 0.5, 0.0, 1.0);
  vec3 c = texture(uScene, (i + f + 0.5) / uWorldF).rgb;
  if (uFl == 1) { vec4 fl = texture(uFlame, uv); c = c * (1.0 - fl.a) + fl.rgb * 1.15; } // Flammen über der Szene, vor der Farbabstimmung
  if (uFx == 1) {
    // Farbabstimmung: leichte S-Kurve und etwas mehr Sättigung, Vignette
    float l = dot(c, vec3(0.299, 0.587, 0.114)); c = mix(vec3(l), c, 1.07);
    c = mix(c, c * c * (3.0 - 2.0 * c), 0.18);
    vec2 d = suv - 0.5; c *= 1.0 - 0.32 * dot(d, d) * 1.6;
    c += (hash(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) / 255.0; // Entstreifen (Dithering) gegen Banding
  }
  o = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

interface Tex { t: WebGLTexture; w: number; h: number }
interface Target extends Tex { fb: WebGLFramebuffer }

export class Gfx {
  private gl: WebGL2RenderingContext;
  private progs: Record<string, { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> }> = {};
  private gas!: Tex; private glow!: Tex; private comp!: Target; private hazeVer = -1; private gw = 0; private gh = 0;
  private color!: Tex; private type!: Tex; private ctype!: Tex; private temp!: Tex; private depth!: Tex; private vx!: Tex; private vy!: Tex;
  private prop: Tex;
  private brightA!: Target; private blurA1!: Target; private blurA2!: Target; private qA!: Target; private qB!: Target;
  private lightA!: Target; private lightB!: Target; private scene!: Target; private fireSrc!: Target; private flame!: Target;
  private ww = 0; private wh = 0; private cw = 0; private ch = 0;
  private half: boolean; private lightFmt: { i: number; f: number; t: number };
  private nightF = 0; private shakeAmp = 0; private lastP = 0; private t0 = performance.now();

  static create(canvas: HTMLCanvasElement): Gfx | null {
    try {
      const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
      if (!gl) return null;
      return new Gfx(gl);
    } catch (e) { console.warn('WebGL2 nicht verfügbar', e); return null; }
  }

  private constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    this.half = !!gl.getExtension('EXT_color_buffer_float');
    this.lightFmt = this.half ? { i: gl.RGBA16F, f: gl.RGBA, t: gl.HALF_FLOAT } : { i: gl.RGBA8, f: gl.RGBA, t: gl.UNSIGNED_BYTE };
    const mk = (name: string, fs: string, us: string[]) => {
      const p = gl.createProgram()!;
      for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]] as const) {
        const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`Shader ${name}: ${gl.getShaderInfoLog(s)}`);
        gl.attachShader(p, s);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`Programm ${name}: ${gl.getProgramInfoLog(p)}`);
      this.progs[name] = { p, u: Object.fromEntries(us.map((u) => [u, gl.getUniformLocation(p, u)])) };
    };
    mk('compose', FS_COMPOSE, ['uColor', 'uType', 'uProp', 'uGas', 'uGlow', 'uWorld', 'uG', 'uHaze']);
    mk('bright', FS_BRIGHT, ['uColor', 'uType', 'uTemp', 'uProp', 'uFlame', 'uWorld', 'uFl']);
    mk('firesrc', FS_FIRESRC, ['uType', 'uCtype', 'uTemp', 'uFire']);
    mk('flame', FS_FLAME, ['uSrc', 'uVx', 'uWorldF', 'uCellW', 'uTime', 'uK']);
    mk('blur', FS_BLUR, ['uSrc', 'uDir', 'uSize']);
    mk('down', FS_DOWN, ['uSrc', 'uSize']);
    mk('light', FS_LIGHT, ['uPrev', 'uEmit', 'uType', 'uProp', 'uWorld', 'uSize']);
    mk('scene', FS_SCENE, ['uColor', 'uType', 'uProp', 'uDepth', 'uTemp', 'uBloomA', 'uBloomB', 'uLight', 'uVx', 'uVy', 'uWorld', 'uTime', 'uNight', 'uFx', 'uView']);
    mk('final', FS_FINAL, ['uScene', 'uFlame', 'uFl', 'uCanvas', 'uWorldF', 'uScale', 'uTime', 'uFx', 'uShake']);
    // Stofftabelle: R = Zustand, G = Eigenleuchten, B = Texturklasse
    const pd = new Uint8Array(256 * 4);
    E.forEach((e, i) => {
      if (i >= 256) return;
      pd[i * 4] = STATE[i] ?? S_NONE;
      pd[i * 4 + 1] = Math.round((EMIT[e.key] ?? (STATE[i] === S_ENERGY ? 0.6 : 0)) * 255);
      pd[i * 4 + 2] = MAT[e.key] ?? MAT_NONE;
      pd[i * 4 + 3] = 255;
    });
    this.prop = this.tex(256, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.NEAREST, pd);
    gl.createVertexArray && gl.bindVertexArray(gl.createVertexArray());
    void S_GAS; void S_LIQUID; void S_POWDER; void S_SOLID; void ID;
  }

  private tex(w: number, h: number, internal: number, format: number, type: number, filter: number, data: ArrayBufferView | null = null): Tex {
    const gl = this.gl, t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return { t, w, h };
  }
  private target(w: number, h: number, fmt: { i: number; f: number; t: number } = { i: this.gl.RGBA8, f: this.gl.RGBA, t: this.gl.UNSIGNED_BYTE }, filter: number = this.gl.LINEAR): Target {
    const gl = this.gl, x = this.tex(w, h, fmt.i, fmt.f, fmt.t, filter), fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, x.t, 0);
    return { ...x, fb };
  }
  private free(...xs: (Tex | Target | undefined)[]) {
    for (const x of xs) { if (!x) continue; this.gl.deleteTexture(x.t); if ('fb' in x) this.gl.deleteFramebuffer(x.fb); }
  }

  private ensure(sim: Sim) {
    if (sim.w === this.ww && sim.h === this.wh && sim.cw === this.cw && sim.ch === this.ch && sim.gw === this.gw && sim.gh === this.gh) return;
    const gl = this.gl, w = sim.w, h = sim.h;
    this.free(this.gas, this.glow, this.comp, this.color, this.type, this.ctype, this.temp, this.depth, this.vx, this.vy, this.brightA, this.blurA1, this.blurA2, this.qA, this.qB, this.lightA, this.lightB, this.scene, this.fireSrc, this.flame);
    this.ww = w; this.wh = h; this.cw = sim.cw; this.ch = sim.ch; this.gw = sim.gw; this.gh = sim.gh; this.hazeVer = -1;
    this.gas = this.tex(sim.gw, sim.gh, gl.RGBA16F, gl.RGBA, gl.FLOAT, gl.LINEAR);
    this.glow = this.tex(sim.gw, sim.gh, gl.RGB16F, gl.RGB, gl.FLOAT, gl.LINEAR);
    this.comp = this.target(w, h, undefined, gl.NEAREST);
    this.color = this.tex(w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.NEAREST);
    this.type = this.tex(w, h, gl.R16UI, gl.RED_INTEGER, gl.UNSIGNED_SHORT, gl.NEAREST);
    this.ctype = this.tex(w, h, gl.R16UI, gl.RED_INTEGER, gl.UNSIGNED_SHORT, gl.NEAREST);
    this.temp = this.tex(w, h, gl.R32F, gl.RED, gl.FLOAT, gl.NEAREST);
    this.depth = this.tex(w, h, gl.R8, gl.RED, gl.UNSIGNED_BYTE, gl.NEAREST);
    this.vx = this.tex(sim.cw, sim.ch, gl.R16F, gl.RED, gl.FLOAT, gl.LINEAR);
    this.vy = this.tex(sim.cw, sim.ch, gl.R16F, gl.RED, gl.FLOAT, gl.LINEAR);
    const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2), qw = Math.ceil(w / 4), qh = Math.ceil(h / 4);
    this.brightA = this.target(hw, hh); this.blurA1 = this.target(hw, hh); this.blurA2 = this.target(hw, hh);
    this.qA = this.target(qw, qh); this.qB = this.target(qw, qh);
    this.lightA = this.target(qw, qh, this.lightFmt); this.lightB = this.target(qw, qh, this.lightFmt);
    this.scene = this.target(w, h, undefined, gl.LINEAR);
    this.fireSrc = this.target(w, h, undefined, gl.LINEAR);
    this.flame = this.target(w * FLAME_K, h * FLAME_K, undefined, gl.LINEAR);
    for (const l of [this.lightA, this.lightB]) { gl.bindFramebuffer(gl.FRAMEBUFFER, l.fb); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
  }

  private bind(unit: number, x: Tex, loc: WebGLUniformLocation | null) {
    const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, x.t); gl.uniform1i(loc, unit);
  }
  private draw(prog: string, to: Target | null, w: number, h: number, set: (u: Record<string, WebGLUniformLocation | null>) => void) {
    const gl = this.gl, pr = this.progs[prog];
    gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.fb : null); gl.viewport(0, 0, w, h);
    gl.useProgram(pr.p); set(pr.u); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  private upload(x: Tex, format: number, type: number, data: ArrayBufferView) {
    const gl = this.gl; gl.bindTexture(gl.TEXTURE_2D, x.t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, x.w, x.h, format, type, data);
  }

  /**
   * Zeichenpuffer in fester Vielfacher der Weltgröße (Effekte an: 2×, aus: 1× wie früher); die Vergrößerung auf den Bildschirm
   * übernimmt der Browser (pixelgenau). So kostet die Grafik auf großen und hochauflösenden Bildschirmen nicht mehr.
   */
  private fit(canvas: HTMLCanvasElement, w: number, h: number, fx: boolean) {
    const k = fx ? 2 : 1;
    if (canvas.width !== w * k || canvas.height !== h * k) { canvas.width = w * k; canvas.height = h * k; }
  }

  render(sim: Sim, rgba: Uint8ClampedArray, opt: GfxOptions) {
    const gl = this.gl;
    if (gl.isContextLost()) return;
    this.ensure(sim);
    const w = sim.w, h = sim.h, time = (performance.now() - this.t0) / 1000;
    const fx = opt.fx && (opt.view === 'normal' || opt.view === 'flow');
    const fireOn = fx && sim.gpuFlames && sim.fireN > 0;
    this.upload(this.color, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
    // Gasschwaden und Glühen: kleine Puffer nur hochladen, wenn render() sie neu berechnet hat
    const haze = sim.gpuHaze && (opt.view === 'normal' || opt.view === 'flow');
    if (haze && sim.hazeVer !== this.hazeVer) { this.hazeVer = sim.hazeVer; this.upload(this.gas, gl.RGBA, gl.FLOAT, sim.gas); this.upload(this.glow, gl.RGB, gl.FLOAT, sim.glow); }
    if (fx || haze) this.upload(this.type, gl.RED_INTEGER, gl.UNSIGNED_SHORT, sim.type);
    this.draw('compose', this.comp, w, h, (u) => {
      this.bind(0, this.color, u.uColor); this.bind(1, this.type, u.uType); this.bind(2, this.prop, u.uProp); this.bind(3, this.gas, u.uGas); this.bind(4, this.glow, u.uGlow);
      gl.uniform2i(u.uWorld, w, h); gl.uniform2f(u.uG, sim.gw, sim.gh); gl.uniform1i(u.uHaze, haze ? 1 : 0);
    });
    const src = this.comp;
    if (fx) {
      this.upload(this.temp, gl.RED, gl.FLOAT, sim.temp);
      if (sim.ldep && sim.ldep.length === w * h) this.upload(this.depth, gl.RED, gl.UNSIGNED_BYTE, sim.ldep);
      if (opt.view === 'flow') { this.upload(this.vx, gl.RED, gl.FLOAT, sim.vx); this.upload(this.vy, gl.RED, gl.FLOAT, sim.vy); }
      // Flammen: nur wenn welche brennen; Stärke je Teilchen → zerfranste, geneigte Zungen (Strömung wird dafür hochgeladen)
      if (fireOn) {
        if (opt.view !== 'flow') this.upload(this.vx, gl.RED, gl.FLOAT, sim.vx);
        this.upload(this.ctype, gl.RED_INTEGER, gl.UNSIGNED_SHORT, sim.ctype);
        this.draw('firesrc', this.fireSrc, w, h, (u) => { this.bind(0, this.type, u.uType); this.bind(1, this.ctype, u.uCtype); this.bind(2, this.temp, u.uTemp); gl.uniform1i(u.uFire, ID.FIRE); });
        this.draw('flame', this.flame, this.flame.w, this.flame.h, (u) => {
          this.bind(0, this.fireSrc, u.uSrc); this.bind(1, this.vx, u.uVx);
          gl.uniform2f(u.uWorldF, w, h); gl.uniform2f(u.uCellW, sim.cw * CELL, sim.ch * CELL); gl.uniform1f(u.uTime, time); gl.uniform1f(u.uK, FLAME_K);
        });
      }
      // Bloom
      const A = this.brightA, B1 = this.blurA1, B2 = this.blurA2, Q1 = this.qA, Q2 = this.qB;
      this.draw('bright', A, A.w, A.h, (u) => { this.bind(0, src, u.uColor); this.bind(1, this.type, u.uType); this.bind(2, this.temp, u.uTemp); this.bind(3, this.prop, u.uProp); this.bind(4, this.flame, u.uFlame); gl.uniform2i(u.uWorld, w, h); gl.uniform1i(u.uFl, fireOn ? 1 : 0); });
      const blur = (src: Target, dst: Target, dx: number, dy: number) => this.draw('blur', dst, dst.w, dst.h, (u) => { this.bind(0, src, u.uSrc); gl.uniform2f(u.uDir, dx, dy); gl.uniform2f(u.uSize, dst.w, dst.h); });
      blur(A, B1, 1, 0); blur(B1, B2, 0, 1);
      this.draw('down', Q1, Q1.w, Q1.h, (u) => { this.bind(0, B2, u.uSrc); gl.uniform2f(u.uSize, Q1.w, Q1.h); });
      blur(Q1, Q2, 1.4, 0); blur(Q2, Q1, 0, 1.4);
      // Licht: 8 Ausbreitungsschritte je Bild (Viertel-Auflösung, sehr billig)
      for (let k = 0; k < 8; k++) {
        const src = k & 1 ? this.lightB : this.lightA, dst = k & 1 ? this.lightA : this.lightB;
        this.draw('light', dst, dst.w, dst.h, (u) => { this.bind(0, src, u.uPrev); this.bind(1, Q1, u.uEmit); this.bind(2, this.type, u.uType); this.bind(3, this.prop, u.uProp); gl.uniform2i(u.uWorld, w, h); gl.uniform2i(u.uSize, dst.w, dst.h); });
      }
    }
    this.nightF += ((opt.night && fx ? 1 : 0) - this.nightF) * 0.08;
    const viewId = opt.view === 'normal' ? 0 : opt.view === 'heat' ? 1 : opt.view === 'pressure' ? 2 : 3;
    this.draw('scene', this.scene, w, h, (u) => {
      this.bind(0, src, u.uColor); this.bind(1, this.type, u.uType); this.bind(2, this.prop, u.uProp); this.bind(3, this.depth, u.uDepth); this.bind(4, this.temp, u.uTemp);
      this.bind(5, this.blurA2, u.uBloomA); this.bind(6, this.qA, u.uBloomB); this.bind(7, this.lightA, u.uLight); this.bind(8, this.vx, u.uVx); this.bind(9, this.vy, u.uVy);
      gl.uniform2i(u.uWorld, w, h); gl.uniform1f(u.uTime, time); gl.uniform1f(u.uNight, this.nightF); gl.uniform1i(u.uFx, fx ? 1 : 0); gl.uniform1i(u.uView, viewId);
    });
    // Bildwackeln: starke Druckstöße (Explosionen) lassen das Bild kurz zittern
    let sx = 0, sy = 0;
    if (fx && opt.shake) {
      const pr = sim.pres; let mp = 0;
      for (let i = 0; i < pr.length; i++) { const v = pr[i] < 0 ? -pr[i] : pr[i]; if (v > mp) mp = v; }
      const rise = mp - this.lastP; this.lastP = mp;
      // gemessen: Schießpulver ≈ 12, Nitroglyzerin ≈ 100, C-4 ≈ 1000 Druckanstieg in einem Bild
      if (rise > 10) this.shakeAmp = Math.min(2.5, Math.max(this.shakeAmp, Math.log10(rise / 8) * 1.2));
      this.shakeAmp *= 0.86; if (this.shakeAmp < 0.05) this.shakeAmp = 0;
      sx = (Math.random() * 2 - 1) * this.shakeAmp; sy = (Math.random() * 2 - 1) * this.shakeAmp;
    } else this.shakeAmp = 0;
    const cv = gl.canvas as HTMLCanvasElement;
    this.fit(cv, w, h, fx);
    const scale = (cv.width / w) * Math.max(1, opt.zoom);
    this.draw('final', null, cv.width, cv.height, (u) => {
      this.bind(0, this.scene, u.uScene); this.bind(1, this.flame, u.uFlame); gl.uniform1i(u.uFl, fireOn ? 1 : 0);
      gl.uniform2f(u.uCanvas, cv.width, cv.height); gl.uniform2f(u.uWorldF, w, h); gl.uniform1f(u.uScale, scale); gl.uniform1f(u.uTime, time);
      gl.uniform1i(u.uFx, fx ? 1 : 0); gl.uniform2f(u.uShake, sx, sy);
    });
  }
}

void CELL;
