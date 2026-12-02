import { ELEMENTS as E, ID } from './elements';
import { GasField, GAS_OF, GAS_SPECIES, GAS_FLAM } from './gasfield';
import { Rule, defaultRule, MAX_RULES, Cond, isBool, describe } from './logic';
import { PERIODIC } from './periodic';
import { ELEMENT_KEY } from './periodicelements';
import { pairClass, reaction } from './valence';
import { knownReaction } from './knownreactions';
import { AIR_RX, AirRx, WATER_RX, WaterRx } from './reactivity';
import { COHESION, CV_REF, FUEL, GAS_CV_FLOOR, cpOf, fusionK, reposeOf, toppleParams } from './thermo';

// Luftsimulation nach dem Vorbild von The Powder Toy (src/simulation/Air.cpp):
// grobes 4x4-Zellraster mit Druck (pv), Geschwindigkeit (vx/vy) und Lufttemperatur (hv).
export const CELL = 8;
const AMBIENT = 22;
const AIR_RHO = 1.204; // kg/m³ bei 20 °C
const AIR_TSTEPP = 0.3;
const AIR_TSTEPV = 0.4;
const AIR_VADV = 0.3;
const AIR_VLOSS = 0.996;
const AIR_PLOSS = 0.985; // Druck gleicht sich schnell aus – kein langes Nachlaufen
const MIN_P = -1;
const MAX_P = 4096; // hoch skaliert: Kernreaktionen ≫ Chemie ≫ bewegte Materie
const CHUNK = 16;
/** Luftzellen unterhalb dieser Druck-/Strömungsstärke klingen nur ab und tauschen nichts mit Nachbarn aus (dünne Ausläufer von Wellen) */
const SPARSE_Q = 0.02;
/** Luftzellen pro Chunk-Kante (CELL muss CHUNK teilen) und Verschiebung Pixel -> Luftzelle */
const CPC = CHUNK / CELL, CSH = Math.log2(CELL);
if (CHUNK % CELL !== 0 || (1 << CSH) !== CELL) throw new Error('CELL muss eine Zweierpotenz sein, die CHUNK teilt');
const EMAX = 12000; // max. Strahlungsteilchen (mehr kostet pro Schritt und im Bild überproportional, ohne dass man es sieht)
const ADV_DIST = 0.9;
const VORTICITY = 0.25;
const GLOW = 3; // Auflösung des Gas-Leuchtpuffers (Pixel pro Zelle)
/** Der Leuchtpuffer wird nur jeden 2. Frame aktualisiert: Abklingen = 0,93² und Quellen ×(1+0,93) halten das Gleichgewicht (und die Helligkeit) wie bei jedem Frame */
const GLOW_DECAY = 0.93 * 0.93, GLOW_GAIN = 1.93;
const rnd = Math.random;

const S_NONE = 0, S_POWDER = 1, S_LIQUID = 2, S_GAS = 3, S_SOLID = 4, S_ENERGY = 5;
const STATE = E.map((e) => ({ none: S_NONE, powder: S_POWDER, liquid: S_LIQUID, gas: S_GAS, solid: S_SOLID, energy: S_ENERGY })[e.state]);
const PH = E.map((e) => (e.state === 'gas' ? 2 : e.state === 'liquid' ? 1 : 0));
const SUBID = E.map((e) => ID[e.sub ?? e.key]);
/** Typ-ID → Elementsymbol (Reinstoffe des Periodensystems; sonst leer) für das Valenzmodell */
const SYM_OF: string[] = E.map(() => '');
for (const p of PERIODIC) { const k = ELEMENT_KEY[p.sym]; const id = k ? ID[k] : E.findIndex((e) => e.cat === 'element' && e.name === p.name); if (id > 0) SYM_OF[id] = p.sym; }
/** Wasser- und Luftreaktivität je Typ-ID (Alkali- und Erdalkalimetalle) */
const WRX: (WaterRx | undefined)[] = SYM_OF.map((s) => WATER_RX[s]);
const ARX: (AirRx | undefined)[] = SYM_OF.map((s) => AIR_RX[s]);
/** Bekannte Verbindungen behalten ihren abgestimmten Stoff, alle übrigen Paare werden Verbindungsklassen (OXID … MOLG) mit dem Kation im ctype */
const KNOWN_PRODUCT: Record<string, string> = { 'Na+Cl': 'SALT', 'H+O': 'WATR', 'C+O': 'CO2', 'Fe+O': 'RUST', 'H+N': 'AMMO', 'Si+O': 'SAND' };
const CLASS_ID: Record<string, number> = { oxide: ID.OXID, halide: ID.HALD, sulfide: ID.SLFD, nitride: ID.NTRD, hydride: ID.HYDD, carbide: ID.CRBD, molecular: ID.MOLG };
/** Feldgase, die mit Festkörpern reagieren können (Gase sind keine Pixel, sondern liegen im GasField) */
const FIELD_REACTIVE = [ID.OXYG, ID.CHLR, ID.HYDR];
interface VRec { prod: number; cat: number; tact: number; dT: number; rate: number; minP: number }
const VREACT_CACHE = new Map<number, VRec | null>();
/** Wärme: ein Zehntel der Reaktionsenthalpie bleibt im Pixel (Rest strahlt und leitet ab); endotherme Reaktionen kühlen (min. −300 K) */
const heatOf = (dH: number, mass: number) => Math.max(-300, Math.min(1200, (0.12 * -dH * 1e6) / (mass * 900)));
/** Reaktion zweier Stoff-IDs: erst die Tabelle bekannter Reaktionen (knownreactions.ts), sonst das Valenzmodell (zwischengespeichert; null: keine) */
function vreact(t: number, tn: number): VRec | null {
  const k = (t << 8) | tn; let r = VREACT_CACHE.get(k);
  if (r !== undefined) return r;
  r = null;
  const a = SYM_OF[t], b = SYM_OF[tn];
  if (a && b) {
    const solid = STATE[t] === S_SOLID || STATE[t] === S_POWDER || STATE[tn] === S_SOLID || STATE[tn] === S_POWDER;
    const kn = knownReaction(a, b);
    if (kn?.none) { VREACT_CACHE.set(k, null); return null; }
    const x = reaction(a, b, solid);
    if (kn) {
      const pc = pairClass(a, b);
      const catId = pc && SYM_OF[t] === pc.cation.sym ? t : tn;
      r = { prod: kn.product ? ID[kn.product] : CLASS_ID[pc?.cls ?? 'molecular'], cat: kn.product ? 0 : catId, tact: kn.tact, dT: heatOf(kn.dH, kn.mass), rate: kn.rate ?? 1, minP: kn.minP ?? 0 };
    } else if (x) {
      const known = KNOWN_PRODUCT[x.cation.sym + '+' + x.anion.sym];
      const catId = SYM_OF[t] === x.cation.sym ? t : tn;
      r = { prod: known ? ID[known] : CLASS_ID[x.cls], cat: known ? 0 : catId, tact: x.tact, dT: heatOf(x.dH, x.molMass), rate: 1, minP: 0 };
    }
  }
  VREACT_CACHE.set(k, r);
  return r;
}

const FRZN = ID.FRZN, MELT = ID.MELT, VAPR = ID.VAPR, SPRK = ID.SPRK, PWDR = ID.PWDR, DSTG = ID.DSTG;
const GENERIC = [FRZN, MELT, VAPR];
/** Marker (ctype) für Ziegel, die als Rohrhülle um ein Rohr wachsen */
const SHELL = 250;
const PIPE_DIRS = [[0, -1], [1, 0], [-1, 0], [0, 1], [1, -1], [-1, -1], [1, 1], [-1, 1]];
const CLNE = ID.CLNE, PIPE = ID.PIPE, SWCH = ID.SWCH, PSCN = ID.PSCN, NSCN = ID.NSCN, INST = ID.INST, TSNS = ID.TSNS, PSNS = ID.PSNS, LSNS = ID.LSNS;
const V_BAT = 100; // Batteriespannung
/** Haltezeit: ein Leiter bleibt nach dem letzten Strom noch so viele Schritte an (verhindert Flackern des Signals) */
const HOLD = 4;
const LAMP = ID.LAMP, FAN = ID.FAN, LASR = ID.LASR, SOLR = ID.SOLR, TCPL = ID.TCPL, PELT = ID.PELT, EMAG = ID.EMAG, IRNP = ID.IRNP;
/** Strom-Bauteile: Verbraucher (werden durch Funken eingeschaltet) und Erzeuger */
const DEVICE = new Uint8Array(E.length);
for (const k of [LAMP, FAN, LASR, SOLR, TCPL, PELT, EMAG]) DEVICE[k] = 1;
const POWERED = new Uint8Array(E.length);
for (const k of [LAMP, FAN, LASR, PELT, EMAG]) POWERED[k] = 1;
/** Logik-Bauteile: lesen benachbarte Netze und speisen bei wahrer Bedingung eigene Signale ein */
const LOGIC = new Uint8Array(E.length);
/** Stoffe, die im Stromnetz eine Quelle sein können (Batterie, Funke, Logik, WiFi): ohne sie entfällt der Pixelscan in netStep */
const NETSRC = new Uint8Array(E.length);
for (const k of ['IF', 'TIMR', 'DLAY', 'NOT', 'WIFI']) LOGIC[ID[k]] = 1;
for (const k of ['IF', 'TIMR', 'DLAY', 'NOT', 'WIFI', 'BTRY', 'SPRK']) NETSRC[ID[k]] = 1;
/** Spezifischer Widerstand relativ zu Silber (≈ ρ / 1,6·10⁻⁸ Ω·m) */
const RES_KEY: Record<string, number> = {
  SLVR: 1, WIRE: 1.06, GOLD: 1.5, ALUM: 1.7, MGNS: 2.8, SODM: 3, ZINC: 3.7, TUNG: 3.4, CADM: 4.6, LITH: 5.8, METL: 6.1, TIN: 7, BRNZ: 9,
  STEL: 10, LEAD: 13, TITN: 26, MERC: 60, NICR: 69, GRPH: 300, SILI: 40, PSCN: 20, NSCN: 20, SWCH: 4,
};
const RES = new Float32Array(E.length).fill(8);
E.forEach((e, i) => { if (RES_KEY[e.key] !== undefined) RES[i] = RES_KEY[e.key]; });
const NEUT = ID.NEUT, PROT = ID.PROT, ELEC = ID.ELEC, PHOT = ID.PHOT;
/** Gas-Konzentrationsfeld: diese Stoffe sperren Zellen; Rauch und CO₂ leben als Menge je Zelle statt als Pixel (s. gasfield.ts) */
const GBLOCK = new Uint8Array(E.length);
E.forEach((e, i) => { const st = STATE[i]; GBLOCK[i] = st === S_SOLID || st === S_POWDER || st === S_LIQUID ? 1 : 0; });
const GAS_SMKE = 0, GAS_CO2 = 1;
const TRANSPARENT = new Set([ID.GLAS, ID.WATR, ID.ICE, ID.SLTW, ID.HEVW]);
/** Energieskalierung: Kernspaltung setzt ~1,7·10⁷-mal mehr Energie pro kg frei als TNT (≈80 TJ/kg vs. 4,6 MJ/kg).
 *  Wirkung wird mit der vierten Wurzel komprimiert (≈64×), damit beides sichtbar bleibt, ohne alles zu sprengen. */
/** Biogas-Portionen (je 0,45 Einheiten Methan + CO₂), die ein Gärsubstrat-Pixel abgeben muss, bevor es zu Gärrest wird */
const FERM_GAS_NEEDED = 80;
const CHEM_P = 4; // bar je MJ/kg und Pixel
const FISSION_SCALE = Math.pow(80e6 / 4.6, 0.25); // ≈ 64
const FISSION_P = 4.6 * CHEM_P * FISSION_SCALE; // ≈ 150 bar je Spaltung
const FISSION_T = 8000;
/** Verbrennendes Gas: Expansion der heißen Reaktionsprodukte → Druckpuls je verbranntem Pixel = Explosivwert × CHEM_P × GAS_BURN_P (die Gaswolke brennt schnell ab, die Pulse addieren sich zur Druckwelle) */
export const gasBurn = { p: 0.12 };

// Stoffdaten vorberechnen: Dichte & Wärmeleitwert je (Stoff, Zustand)
const RHO = new Float32Array(E.length * 3);
const KF = new Float32Array(E.length * 3);
E.forEach((e, i) => {
  for (let p = 0; p < 3; p++) {
    const r = e.rho?.[p], k = e.k?.[p];
    RHO[i * 3 + p] = r ?? (p === 2 ? 1.2 : 1000);
    // W/(m·K) → Simulationsfaktor 0..1 (Luft ≈ 0,01, Wasser ≈ 0,23, Eisen ≈ 0,98)
    KF[i * 3 + p] = k === undefined ? 0.1 : k / (k + 2);
  }
});
/** Wärmekapazität pro Pixel (Volumen) relativ zu CV_REF: Dichte × spezifische Wärmekapazität je (Stoff, Zustand). Typischer Feststoff ≈ 1, Gase ≈ 0,001 */
const CV = new Float32Array(E.length * 3);
E.forEach((e, i) => { for (let p = 0; p < 3; p++) { const c = (RHO[i * 3 + p] * cpOf(e.key, p)) / CV_REF; CV[i * 3 + p] = Math.max(1e-4, p === 2 ? Math.max(c, GAS_CV_FLOOR) : c); } });
/** Feste Brennstoffe (Zündtemperatur unter dem Schmelzpunkt) verbrennen, statt zu schmelzen oder zu sieden */
const PYRO = E.map((e) => !!e.flammable && e.burnTemp !== undefined && e.melt !== undefined && e.burnTemp < e.melt && (e.state === 'solid' || e.state === 'powder'));
/** Schüttwinkel → Kipp-Parameter (k, D) je Stoff, siehe toppleParams */
const TOPPLE = E.map((e) => toppleParams(reposeOf(e.key)));
const FUEL_BY_ID = E.map((e) => FUEL[e.key]);
/** Schmelzenthalpie als Temperaturäquivalent (K): Schmelzen (fester Zustand) bzw. Erstarren (flüssiger Zustand) */
const FUS_MELT = E.map((e) => fusionK(e.key, 0));
const FUS_FREEZE = E.map((e) => fusionK(e.key, 1));
/** Haftung feuchter Pulver je Stoff (0..1) */
const COH = E.map((e) => COHESION[e.key] ?? 0);
/** Wach-Chunks: Stoffe, die sich auch ohne Bewegung ständig verändern oder mit Nachbarn reagieren, lassen ihren Chunk nie einschlafen.
 *  Ruhende Feststoffe und Pulver (Haufen, Gestein) schlafen ein und kosten dann nichts, bis etwas sie weckt. */
const ALIVE = new Uint8Array(E.length);
E.forEach((e, i) => { const st = STATE[i]; if (st === S_GAS || st === S_ENERGY || e.decay || e.selfHeat || e.heater) ALIVE[i] = 1; });
for (const k of ['FIRE', 'SPRK', 'CLNE', 'PIPE', 'INST', 'TSNS', 'PSNS', 'LSNS', 'BTRY', 'SALT', 'ACID', 'PLNT', 'LAVA', 'MELT', 'SODM', 'LITH', 'DEUT', 'CAUS', 'CMNT', 'PSCN', 'NSCN', 'SWCH', 'VAPR', 'DSTG', 'ALGA', 'DPLT', 'TREE', 'TBUD', 'LAMP', 'FAN', 'LASR', 'SOLR', 'TCPL', 'PELT', 'EMAG', 'IRNP', 'SILA', 'SLRY', 'HYDL', 'ACDS', 'FERM', 'DIGE'] as const) if (ID[k] !== undefined) ALIVE[ID[k]] = 1;
for (let i = 0; i < E.length; i++) if (WRX[i] || ARX[i]) ALIVE[i] = 1; // reaktive Metalle bleiben wach, damit Wasser- und Luftkontakt laufend geprüft wird
/** Lebewesen (Pflanze, Alge, Totpflanze, Baumsamen, Baumknospe): eigene Wachstums-/Zerfallsregeln in lifeStep() */
const LIFEK = new Uint8Array(E.length);
for (const k of ['PLNT', 'ALGA', 'DPLT', 'TREE', 'TBUD', 'SILA', 'SLRY', 'HYDL', 'ACDS', 'FERM']) LIFEK[ID[k]] = 1;
/** 8 Richtungen im Uhrzeigersinn ab oben (0 = oben, 2 = rechts, 4 = unten, 6 = links) */
const BDX = [0, 1, 1, 1, 0, -1, -1, -1], BDY = [-1, -1, 0, 1, 1, 1, 0, -1];
const RN_DX = new Int8Array([-1, 0, 1, -1, 1, -1, 0, 1]), RN_DY = new Int8Array([-1, -1, -1, 0, 0, 1, 1, 1]);
const QUIET = 20; // Schritte ohne Veränderung, bevor ein Chunk einschläft (Hysterese gegen zufällig ausbleibende Bewegung)

/** Luftwiderstand (Stellschrauben): gain = Rückwirkung der Teilchen auf die Luft (Schleppkraft), pull = Untergrenze/Obergrenze der Mitnahme
 *  der Teilchen durch den Wind. Die Schleppkraft wirkt relativ zur Luft und je Teilchen nacheinander → bleibt für jede Dichte stabil. */
export const airCfg = { /** Wärmeausdehnung der Luft: Druckänderung = thermal · ΔT / T (ideales Gas, isochor; 1 = voll, 0 = aus). Erwärmte Luft in geschlossenen Räumen baut Druck auf, Abkühlung saugt */ thermal: 1, /** Luftschritte pro Simulationsschritt (2 = bisheriges Verhalten; 1 halbiert die Wellengeschwindigkeit, spart aber nur ~0,4 ms) */ substeps: 2, gain: 1, gasGain: 1, pullMin: 0.2, pullMax: 0.9, /** false = ursprüngliche Schleppkraft mit absoluter Geschwindigkeit (starkes Verwirbeln, Haufen können weggeblasen werden); true = relative Geschwindigkeit (stabile Haufen) */ relative: false,
  /** Windschwelle für aufliegende Körner (Bagnold): darunter bleibt ein Haufen liegen; darüber werden Körner abgehoben (Saltation). entrain=false schaltet es ab */
  entrain: true, aboveWind: false, entrainThr: 0.2, lift: 0.15, stick: 0.6,
  /** Durchlässigkeit aufliegender Pulver/Flüssigkeiten für die Luftströmung (Bremsung je vollem Anteil) – schwebende Körner bremsen die Luft nicht */
  porous: 0.05, porousLiq: 0.03,
  /** Strahlbildung: Druckkräfte quer zur Strömungsrichtung werden bei schneller Strömung abgeschwächt (Impulserhaltung: ein Strahl behält seine Richtung,
   *  breitet sich nicht rund aus). jet = Stärke der Abschwächung (0 = aus), jetRef = Geschwindigkeit, ab der sie voll wirkt */
  jet: 0.9, jetRef: 0.8,
  /** Wirbelverstärkung (Vorticity Confinement): Vielfaches des bisherigen Werts – Scherschichten am Strahlrand rollen zu Wirbeln auf */
  swirl: 2,
  /** Wandkontakt: Luft, die schräg auf eine Wand trifft, prallt mit der Normalkomponente zurück (wallRest = Rückprall 0…1), die Komponente entlang der Wand bleibt erhalten (wallSlip = Anteil) */
  wallRest: 0, wallSlip: 0.98 };
interface Phys { adv: number; drag: number; airLoss: number; loss: number; grav: number; hotAir: number }
/**
 * Luftkopplung je Stoff nach The Powder Toy (src/simulation/elements/*.cpp): adv = Advection (Luft → Teilchen), drag = AirDrag (Teilchen → Luft),
 * airLoss = AirLoss, loss = Loss, hotAir = HotAir. TPT skaliert AirDrag und HotAir mit CFDS = 4 / CELL, damit die Rückwirkung je Fläche
 * unabhängig von der Zellgröße bleibt (unser CELL = 8 → 0,5). Die Fallbeschleunigung (grav) und die Dämpfung der Gaspixel bleiben unsere eigenen.
 */
const CFDS = 4 / CELL;
const BASE: Record<number, Phys> = {
  [S_POWDER]: { adv: 0.4, drag: 0.04 * CFDS, airLoss: 0.94, loss: 0.95, grav: 0.1, hotAir: 0 }, // SAND, STNE, SALT …
  [S_LIQUID]: { adv: 0.6, drag: 0.01 * CFDS, airLoss: 0.98, loss: 0.98, grav: 0.1, hotAir: 0 }, // WATR, OIL, ACID …
  [S_GAS]: { adv: 1.0, drag: 0.01 * CFDS, airLoss: 0.99, loss: 0.99, grav: 0, hotAir: 0 }, // NBLE/GAS
  [S_SOLID]: { adv: 0, drag: 0, airLoss: 0.9, loss: 0, grav: 0, hotAir: 0 },
  [S_ENERGY]: { adv: 0, drag: 0, airLoss: 1, loss: 1, grav: 0, hotAir: 0 },
  [S_NONE]: { adv: 0, drag: 0, airLoss: 1, loss: 0, grav: 0, hotAir: 0 },
};
const OVERRIDE: Record<string, Partial<Phys>> = {
  // Pulver
  DUST: { adv: 0.7, drag: 0.02 * CFDS, airLoss: 0.96, loss: 0.8 }, SAWD: { adv: 0.7, drag: 0.02 * CFDS, airLoss: 0.96, loss: 0.8 },
  SNOW: { adv: 0.7, drag: 0.01 * CFDS, airLoss: 0.96, loss: 0.9, hotAir: -0.00005 * CFDS }, ASH: { adv: 0.7, drag: 0.02 * CFDS, airLoss: 0.96, loss: 0.8 },
  CLAY: { adv: 0.7, drag: 0.02 * CFDS, airLoss: 0.94, loss: 0.95 }, URAN: { adv: 0.4, drag: 0.01 * CFDS, airLoss: 0.99, loss: 0.95 }, PLUT: { adv: 0.4, drag: 0.01 * CFDS, airLoss: 0.99, loss: 0.95 },
  // Flüssigkeiten
  LAVA: { adv: 0.3, drag: 0.02 * CFDS, airLoss: 0.95, loss: 0.8, grav: 0.15, hotAir: 0.0003 * CFDS }, MELT: { adv: 0.3, drag: 0.02 * CFDS, airLoss: 0.95, loss: 0.8, hotAir: 0.0003 * CFDS },
  OIL: { adv: 0.6 }, MERC: { adv: 0.4, drag: 0.04 * CFDS, airLoss: 0.94, loss: 0.8 }, NITR: { adv: 0.5, drag: 0.02 * CFDS, airLoss: 0.92, loss: 0.97 },
  // Gase und Flammen
  FIRE: { adv: 0.9, drag: 0.04 * CFDS, airLoss: 0.97, hotAir: 0.001 * CFDS, loss: 0.9 },
  GAS: { hotAir: 0.001 * CFDS }, STEM: { hotAir: 0.0003 * CFDS }, HYDR: { adv: 2 }, OXYG: { adv: 2 }, CO2: { adv: 2 },
};
/** Luftwiderstand je Stoff: Verstärkungsfaktoren auf die Kopplung. Früher standen hier Werte von 0,4 bis 4 (Staub, Asche, Schnee ×3,5–4, Wasser ×1,3 …),
 *  die fallendes Material stark verwirbelten; TPT kennt sie nicht. Leer lassen = alle Stoffe nach TPT-Werten (Faktor 1). */
const AIRDRAG: Record<string, number> = {};
/** Luftwiderstand je Element-ID (Standard 1) und die daraus abgeleiteten Wurzeln – ohne String-Suche pro Teilchen */
const AD = new Float64Array(E.length), AD_SQRT = new Float64Array(E.length);
E.forEach((e, i) => { AD[i] = AIRDRAG[e.key] ?? 1; AD_SQRT[i] = Math.sqrt(AD[i]); });
const PHYS: Phys[] = E.map((e, i) => ({ ...BASE[STATE[i]], ...OVERRIDE[e.key] }));

const KERNEL = (() => {
  const k: number[] = []; let s = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const v = Math.exp(-2 * (i * i + j * j)); k.push(v); s += v; }
  return k.map((v) => v / s);
})();

export type View = 'normal' | 'heat' | 'pressure';
const PHASE_LABEL = ['solid', 'liquid', 'gas'];

// Thermodynamik: Dampfdruckkurven (Clausius-Clapeyron), kritischer Punkt, Volumenfaktor flüssig→gas
const R_GAS = 8.314e-3; // kJ/(mol·K)
/** Kleinste Materialfestigkeit aller Stoffe (Druckeinheiten) – darunter bricht nichts */
const MIN_STRENGTH = 1.9;
/** Bruchverhalten je Stoff: 0 spröde, 1 zäh (Metalle), 2 faserig (Holz, Pflanzen) – Schadensrate relativ zur Überlast */
const DUCTILE = ['METL', 'ALUM', 'TITN', 'STEL', 'BRNZ', 'GOLD', 'SLVR', 'TUNG', 'NICR', 'LEAD', 'CADM', 'ZINC', 'TIN', 'WIRE', 'LITH', 'SODM', 'URAN', 'PLUT', 'THOR'];
const FIBROUS = ['WOOD', 'PLNT', 'ALGA', 'TBUD', 'TREE'];
const BREAK_CLS = new Uint8Array(E.length);
E.forEach((e, k) => { const m = e.breaks?.mode; BREAK_CLS[k] = m === 'ductile' ? 1 : m === 'fibrous' ? 2 : m === 'brittle' ? 0 : DUCTILE.includes(e.key) ? 1 : FIBROUS.includes(e.key) ? 2 : 0; });
const DMG_RATE = [255, 40, 150];
const PIPE_SPEED = 3; // Rohrpixel pro Bild
const STRIPE = [[190, 70, 70], [70, 170, 90], [80, 110, 210]];
/** Festigkeit je Stoff (Druckeinheiten), vorberechnet – gleicht strength() */
const STR_T = new Float32Array(E.length);
E.forEach((e, k) => { STR_T[k] = e.breaks ? e.breaks.p * (e.explosive ? 1 : 2.5) : 12 + RHO[k * 3] / 500; }); // Schaden je Schritt bei r − 0,6 = 1
const P_ATM = 1; // 1 Druckeinheit ≈ 1 atm Überdruck
const EXPAND = 0.003; // Druckanstieg je Volumenfaktor eines verdampfenden Pixels
const TB = new Float32Array(E.length).fill(373), HVAP = new Float32Array(E.length).fill(40);
const TCRIT = new Float32Array(E.length).fill(647), VF = new Float32Array(E.length).fill(1), EXTRA = new Uint8Array(E.length);
E.forEach((e, i) => {
  if (e.boil === undefined) return;
  const tb = e.boil + 273.15;
  TB[i] = tb;
  HVAP[i] = e.hvap ?? 0.088 * tb; // Trouton-Regel
  TCRIT[i] = e.crit !== undefined ? e.crit + 273.15 : tb * 1.5; // Guldberg-Regel
  const liq = e.rho?.[1], gas = e.rho?.[2];
  VF[i] = liq && gas ? Math.max(1, liq / gas) : 1000;
  EXTRA[i] = Math.min(3, Math.floor(Math.log10(VF[i])));
});

/**
 * Volumenverhältnis Flüssigkeit → Gas: 1 Flüssigkeitspixel wird zu ρ_fl/ρ_gas Gasvolumen (Wasser → Dampf ≈ 1:1700, N₂ 1:700 …).
 * Im Gasfeld entspricht eine Menge von 1 einem Gaspixel bei Normaldichte; die echten Verhältnisse (hunderte bis über tausend)
 * würden die Welt sprengen, darum wird mit `exponent` gestaucht (0,5 = Wurzel: Wasser ≈ 41, N₂ ≈ 26) und bei `cap` gedeckelt.
 * Der Überdruck beim Verdampfen nutzt weiterhin das echte Verhältnis; Kondensation erzeugt keinen Unterdruck.
 */
export const volCfg = { exponent: 0.5, cap: 80 };
const volGas = (sid: number) => Math.min(volCfg.cap, Math.max(1, Math.pow(VF[sid], volCfg.exponent)));
/** Gasart im Feld, in die ein Stoff beim Verdampfen übergeht (−1: bleibt Teilchen) */
const FIELDG = new Int8Array(E.length).fill(-1);
E.forEach((e, i) => { const s = i === ID.SLTW ? ID.WATR : i, f = E[s].forms?.[2]; const g = f ? ID[f] : STATE[s] === S_GAS ? s : -1; if (g >= 0) FIELDG[i] = GAS_OF[g]; });

export class Sim {
  w: number; h: number;
  type: Uint8Array; ctype: Uint8Array; shade: Uint8Array;
  temp: Float32Array; life: Int16Array; moved: Uint32Array;
  pvx: Float32Array; pvy: Float32Array;
  /** Latente Energie (K): bisher aufgenommene/abgegebene Schmelzwärme; Feuchte (0..255) feuchter Pulver */
  lat: Float32Array; wet: Uint8Array;
  cw: number; ch: number;
  pres: Float32Array; vx: Float32Array; vy: Float32Array; hv: Float32Array;
  opv: Float32Array; ovx: Float32Array; ovy: Float32Array; ohv: Float32Array;
  block: Uint8Array; blockNext: Uint8Array;
  /** Pulver-/Flüssigkeitspixel je Luftzelle (0..16): Wind und Druck laufen teildurchlässig hindurch und verdichten sie */
  powCnt: Uint8Array; liqCnt: Uint8Array;
  /** Luftzellen-Zusammenhang: Komponenten-Nr. je Zelle (−1 = gesperrt) und ob die Komponente offen ist (Rand) – geschlossene Räume erhalten ihren Druck */
  airLab: Int32Array = new Int32Array(0); airOpen: Uint8Array = new Uint8Array(0); airN = 0; airLabFrame = -1; airSum: Float64Array = new Float64Array(0); airCnt: Int32Array = new Int32Array(0);
  gw: number; gh: number; glow: Float32Array; glowTmp: Float32Array;
  /** Geglätteter Gas-Puffer (r,g,b,Anzahl) in niedriger Auflösung → weiche Schwaden */
  gas: Float32Array; gasTmp: Float32Array;
  /** Render-Beschleunigung: Glow/Gas-Blur nur jeden 2. Frame; gedehnte Flags je Puffer-Zelle zeigen, wo überhaupt etwas zu sehen ist */
  private renderN = 0; private ldep: Uint8Array = new Uint8Array(0); private glowD: Uint8Array = new Uint8Array(0); private gasD: Uint8Array = new Uint8Array(0); private out32: Uint32Array | null = null; private out32Buf: ArrayBufferLike | null = null;
  frame = 0;
  /** Aktive 16×16-Blöcke (leere Blöcke werden nicht simuliert) */
  kw = 0; kh = 0; act: Uint8Array = new Uint8Array(0); actNext: Uint8Array = new Uint8Array(0);
  /** Chunk-Verwaltung: chg = in diesem Schritt verändert/lebendig, quiet = ruhige Schritte in Folge, ccnt = Teilchen je Chunk */
  chg: Uint8Array = new Uint8Array(0); quiet: Uint8Array = new Uint8Array(0); ccnt: Uint16Array = new Uint16Array(0);
  solidCnt: Uint16Array = new Uint16Array(0);
  fissions = 0;
  en = 0; et = new Uint8Array(EMAX); ex = new Float32Array(EMAX); ey = new Float32Array(EMAX);
  evx = new Float32Array(EMAX); evy = new Float32Array(EMAX); elife = new Int16Array(EMAX);
  count = 0;
  /** Elektronik: Spannung des Funkens, Sensor-Schwellwert, Rohrinhalt/-verbindung, E-Wand-Overlay */
  volt: Float32Array; thr: Float32Array; pc: Uint8Array; pcc: Uint8Array; pct: Float32Array; ptr: Uint8Array; dmg: Uint8Array; statQ: number[] = []; statMark: Int32Array = new Int32Array(0); statStamp = 0;
  wifiOn = new Uint8Array(100);
  pnext: Int32Array; pprev: Uint8Array; pdist: Uint16Array; pvis: Uint8Array; pstamp: Int32Array; pstampN = 0; pgrow: { q: number[]; idx: number; ring: number }[] = []; pdirDirty = false; pdQ: number[] = []; ew: Uint8Array; ewOpen: Int16Array; ewList: number[] = [];
  devDx = 1; devDy = 0; lastBolt = -100;
  /** Rohr-Spuren (eine je Bahn der Pinselbreite), Zeichenrichtung */
  ewStamp: Int32Array = new Int32Array(0); ewStack: number[] = [];
  /** Stromnetz: pwr = Bauteil/Leiter führt gerade Strom (Zustand entsteht jeden Schritt neu → ohne Quelle sofort aus) */
  pwr: Uint8Array = new Uint8Array(0); drv: Int32Array = new Int32Array(0); lreg: Uint32Array = new Uint32Array(0); rules: Rule[] = [defaultRule('IF')]; ruleIdx = new Map<string, number>(); pwrList: number[] = []; netStamp: Int32Array = new Int32Array(0); netStack: number[] = [];
  /** Gas als Konzentrationsfeld (Rauch, CO₂) */
  gf: GasField;

  constructor(w: number, h: number) {
    this.w = w; this.h = h;
    const n = w * h;
    this.type = new Uint8Array(n); this.ctype = new Uint8Array(n); this.shade = new Uint8Array(n);
    this.temp = new Float32Array(n).fill(AMBIENT); this.life = new Int16Array(n); this.moved = new Uint32Array(n);
    this.pvx = new Float32Array(n); this.pvy = new Float32Array(n);
    this.lat = new Float32Array(n); this.wet = new Uint8Array(n);
    this.volt = new Float32Array(n); this.thr = new Float32Array(n); this.pc = new Uint8Array(n); this.pcc = new Uint8Array(n); this.pct = new Float32Array(n); this.ptr = new Uint8Array(n); this.dmg = new Uint8Array(n); this.statMark = new Int32Array(n);
    this.pnext = new Int32Array(n).fill(-1); this.pdist = new Uint16Array(n); this.pvis = new Uint8Array(n); this.pstamp = new Int32Array(n); this.pprev = new Uint8Array(n); this.ew = new Uint8Array(n); this.ewOpen = new Int16Array(n); this.ewStamp = new Int32Array(n); this.pwr = new Uint8Array(n); this.drv = new Int32Array(n); this.lreg = new Uint32Array(n); this.netStamp = new Int32Array(n);
    this.cw = Math.ceil(w / CELL); this.ch = Math.ceil(h / CELL);
    const cn = this.cw * this.ch;
    this.pres = new Float32Array(cn); this.vx = new Float32Array(cn); this.vy = new Float32Array(cn);
    this.hv = new Float32Array(cn).fill(AMBIENT);
    this.opv = new Float32Array(cn); this.ovx = new Float32Array(cn); this.ovy = new Float32Array(cn);
    this.ohv = new Float32Array(cn);
    this.block = new Uint8Array(cn); this.blockNext = new Uint8Array(cn); this.powCnt = new Uint8Array(cn); this.liqCnt = new Uint8Array(cn);
    this.solidCnt = new Uint16Array(cn);
    this.kw = Math.ceil(w / CHUNK); this.kh = Math.ceil(h / CHUNK);
    this.act = new Uint8Array(this.kw * this.kh); this.actNext = new Uint8Array(this.act.length);
    this.chg = new Uint8Array(this.act.length); this.quiet = new Uint8Array(this.act.length); this.ccnt = new Uint16Array(this.act.length);
    this.act.fill(1); this.actNext.fill(1);
    this.gf = new GasField(w, h, GBLOCK);
    this.gw = Math.ceil(w / GLOW); this.gh = Math.ceil(h / GLOW);
    this.glow = new Float32Array(this.gw * this.gh * 3); this.glowTmp = new Float32Array(this.gw * this.gh * 3);
    this.gas = new Float32Array(this.gw * this.gh * 4); this.gasTmp = new Float32Array(this.gw * this.gh * 4);
  }

  clearAll() {
    this.lat.fill(0); this.wet.fill(0);
    this.type.fill(0); this.life.fill(0); this.temp.fill(AMBIENT); this.pvx.fill(0); this.pvy.fill(0);
    this.en = 0; this.pres.fill(0); this.vx.fill(0); this.vy.fill(0); this.hv.fill(AMBIENT); this.block.fill(0); this.glow.fill(0);
    this.dmg.fill(0); this.statQ = []; this.ptr.fill(0); this.pc.fill(0); this.pnext.fill(-1); this.pdist.fill(0); this.pvis.fill(0); this.pstamp.fill(0); this.pgrow = []; this.pprev.fill(0); this.ew.fill(0); this.ewOpen.fill(0); this.ewList = []; this.pwr.fill(0); this.drv.fill(0); this.lreg.fill(0); this.pwrList.length = 0;
    this.ccnt.fill(0); this.wakeAll(); this.gf.clear();
  }

  /** Bilinear interpolierter Wert eines Luftfelds an Pixelposition – weiche statt blockiger Übergänge */
  /** Zwei Felder (vx, vy) mit denselben Gewichten abtasten: Ergebnis in sax/say */
  sax = 0; say = 0;
  sample2(f: Float32Array, g: Float32Array, x: number, y: number) {
    const fx = Math.min(this.cw - 1.001, Math.max(0, (x + 0.5) / CELL - 0.5));
    const fy = Math.min(this.ch - 1.001, Math.max(0, (y + 0.5) / CELL - 0.5));
    const ix = fx | 0, iy = fy | 0, tx = fx - ix, ty = fy - iy;
    const a = iy * this.cw + ix;
    const b = ix + 1 < this.cw ? a + 1 : a, d = iy + 1 < this.ch ? a + this.cw : a, e = d + (b - a);
    const ux = 1 - tx, uy = 1 - ty;
    this.sax = (f[a] * ux + f[b] * tx) * uy + (f[d] * ux + f[e] * tx) * ty;
    this.say = (g[a] * ux + g[b] * tx) * uy + (g[d] * ux + g[e] * tx) * ty;
  }

  sample(f: Float32Array, x: number, y: number) {
    const fx = Math.min(this.cw - 1.001, Math.max(0, (x + 0.5) / CELL - 0.5));
    const fy = Math.min(this.ch - 1.001, Math.max(0, (y + 0.5) / CELL - 0.5));
    const ix = fx | 0, iy = fy | 0, tx = fx - ix, ty = fy - iy;
    const a = iy * this.cw + ix;
    const b = ix + 1 < this.cw ? a + 1 : a, d = iy + 1 < this.ch ? a + this.cw : a, e = d + (b - a);
    return (f[a] * (1 - tx) + f[b] * tx) * (1 - ty) + (f[d] * (1 - tx) + f[e] * tx) * ty;
  }

  cell(x: number, y: number) { return ((y / CELL) | 0) * this.cw + ((x / CELL) | 0); }

  /** Stoff-ID eines Teilchens (bei generischen Zustandsformen und Funken steht er im ctype) */
  sub(i: number) {
    const t = this.type[i];
    return t === FRZN || t === MELT || t === VAPR || t === SPRK || t === PWDR || t === DSTG ? this.ctype[i] : SUBID[t];
  }

  airDens(b: number) {
    const hv = this.hv[this.cell(b % this.w, (b / this.w) | 0)];
    return AIR_RHO * 293 / (Math.max(hv, -270) + 273);
  }

  /** Echte Dichte in kg/m³ – Gase nach idealem Gasgesetz temperaturabhängig */
  dens(i: number) {
    const t = this.type[i];
    if (!t) return this.airDens(i);
    const p = PH[t];
    let r = RHO[this.sub(i) * 3 + p];
    if (p === 2) r *= 293 / (Math.max(this.temp[i], -270) + 273);
    return r;
  }

  kf(i: number) { return KF[this.sub(i) * 3 + PH[this.type[i]]]; }
  /** Relative Wärmekapazität des Teilchens (Pixelvolumen) */
  cv(i: number) { return CV[this.sub(i) * 3 + PH[this.type[i]]]; }

  place(i: number, t: number, temp?: number) {
    const e = E[t];
    if (STATE[t] === S_ENERGY) { const a = rnd() * Math.PI * 2, v = t === PHOT ? 6 : t === NEUT ? 3.5 : t === ELEC ? 2 : 3; this.spawnE(t, i % this.w, (i / this.w) | 0, Math.cos(a) * v, Math.sin(a) * v); return; }
    const fresh = !this.type[i] || STATE[this.type[i]] === S_GAS || STATE[t] === S_GAS;
    this.type[i] = t;
    if (NETSRC[t]) this.netHot = true;
    this.chg[this.chk(i)] = 1;
    this.temp[i] = temp ?? e.temp;
    this.life[i] = e.life ? Math.round(e.life * (0.6 + rnd() * 0.8)) : 0;
    this.ctype[i] = 0;
    this.pvx[i] = 0; this.pvy[i] = 0;
    this.lat[i] = 0; this.wet[i] = 0; this.dmg[i] = 0;
    this.thr[i] = t === TSNS ? 100 : t === PSNS ? 2 : 0;
    if (t === PIPE) { this.pdist[i] = 0; this.pvis[i] = 0; } else { if (this.pdist[i]) this.pipeRemoved(i); this.pnext[i] = -1; this.pprev[i] = 0; this.pc[i] = 0; this.ptr[i] = 0; this.pdist[i] = 0; this.pvis[i] = 0; }
    // Neue Teilchen erhalten eine feste Musterung; bei Umwandlung (Bruch, Schmelzen) bleibt die Farbvariation erhalten
    if (fresh) this.shade[i] = pattern(e.key, i % this.w, (i / this.w) | 0);
  }

  change(i: number, key: string) {
    const t = this.temp[i], vx = this.pvx[i], vy = this.pvy[i];
    this.place(i, ID[key], t);
    this.pvx[i] = vx; this.pvy[i] = vy;
    this.moved[i] = this.frame;
  }

  /** Setzt Stoff `sid` in Zustand `p` – nutzt eigenes Element (Eis, Lava …) oder generische Form */
  setPhase(i: number, sid: number, p: number, temp = this.temp[i]) {
    const S = E[sid];
    const formKey = S.forms?.[p as 0 | 1 | 2];
    let t: number, ct = 0;
    if (formKey) t = ID[formKey];
    else if (p === 0 && PH[this.type[i]] > 0 && STATE[sid] === S_SOLID) { t = PWDR; ct = sid; } // erstarrte Schmelze → Pulver
    else if (PH[sid] === p) t = sid;
    else { t = GENERIC[p]; ct = sid; }
    const vx = this.pvx[i], vy = this.pvy[i];
    this.place(i, t, temp);
    this.ctype[i] = ct;
    this.pvx[i] = vx; this.pvy[i] = vy;
    this.moved[i] = this.frame;
  }

  swap(a: number, b: number) {
    const { type, ctype, shade, temp, life, pvx, pvy } = this;
    let s = type[a]; type[a] = type[b]; type[b] = s;
    s = ctype[a]; ctype[a] = ctype[b]; ctype[b] = s;
    s = shade[a]; shade[a] = shade[b]; shade[b] = s;
    s = life[a]; life[a] = life[b]; life[b] = s;
    let f = temp[a]; temp[a] = temp[b]; temp[b] = f;
    f = pvx[a]; pvx[a] = pvx[b]; pvx[b] = f;
    f = pvy[a]; pvy[a] = pvy[b]; pvy[b] = f;
    f = this.lat[a]; this.lat[a] = this.lat[b]; this.lat[b] = f;
    s = this.wet[a]; this.wet[a] = this.wet[b]; this.wet[b] = s;
    s = this.dmg[a]; this.dmg[a] = this.dmg[b]; this.dmg[b] = s;
    // Leere Zelle: keine Reste (latente Energie/Feuchte) des vorherigen Teilchens behalten
    if (!type[a]) { this.lat[a] = 0; this.wet[a] = 0; }
    if (!type[b]) { this.lat[b] = 0; this.wet[b] = 0; }
    this.moved[b] = this.frame;
    this.chg[this.chk(b)] = 1;
  }

  /** Chunk-Index eines Pixels */
  chk(i: number) { return (((i / this.w) | 0) >> 4) * this.kw + ((i % this.w) >> 4); }

  /** Weckt alle Chunks (nach Import, Löschen, Größenänderung) */
  wakeAll() { this.act.fill(1); this.actNext.fill(1); this.quiet.fill(0); }

  /** Weckt die Chunks im Rechteck samt Nachbarn (Zeichnen, Werkzeuge) */
  wakeRect(x0: number, y0: number, x1: number, y1: number) {
    const kx0 = Math.max(0, (x0 >> 4) - 1), kx1 = Math.min(this.kw - 1, (x1 >> 4) + 1), ky0 = Math.max(0, (y0 >> 4) - 1), ky1 = Math.min(this.kh - 1, (y1 >> 4) + 1);
    for (let ky = ky0; ky <= ky1; ky++) for (let kx = kx0; kx <= kx1; kx++) { this.actNext[ky * this.kw + kx] = 1; this.quiet[ky * this.kw + kx] = 0; }
  }

  /** Schlafende Chunks mit bewegter/erhitzter Luft (Wind, Druck, Wärme) aufwecken */
  wakeByAir() {
    const { act, kw, kh, cw, ch, pres, vx, vy, hv, quiet } = this;
    for (let ky = 0; ky < kh; ky++) for (let kx = 0; kx < kw; kx++) {
      const k = ky * kw + kx;
      if (act[k]) continue;
      const cy1 = Math.min(ch, ky * CPC + CPC), cx1 = Math.min(cw, kx * CPC + CPC);
      wake: for (let cy = ky * CPC; cy < cy1; cy++) for (let cx = kx * CPC; cx < cx1; cx++) {
        const c = cy * cw + cx;
        if (Math.abs(pres[c]) > 0.05 || Math.abs(vx[c]) > 0.05 || Math.abs(vy[c]) > 0.05 || Math.abs(hv[c] - AMBIENT) > 1.5) { act[k] = 1; quiet[k] = 0; break wake; }
      }
    }
  }

  addPressure(x: number, y: number, amount: number) {
    const cx = (x / CELL) | 0, cy = (y / CELL) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= this.cw || ny >= this.ch) continue;
      const c = ny * this.cw + nx;
      this.pres[c] = Math.min(MAX_P, this.pres[c] + amount * (dx || dy ? 0.5 : 1));
    }
  }

  /** Schockwelle: Energie wird schlagartig in Druck UND nach außen gerichtete Luftgeschwindigkeit umgesetzt.
   *  Die Welle verteilt sich danach auf immer größeres Volumen → Druck fällt schnell ab. */
  blast(x: number, y: number, p: number) {
    const cx = (x / CELL) | 0, cy = (y / CELL) | 0;
    const R = p > 60 ? 2 : 1;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 1 || ny < 1 || nx >= this.cw - 1 || ny >= this.ch - 1) continue;
      const c = ny * this.cw + nx, d = Math.hypot(dx, dy);
      if (this.block[c]) continue;
      const f = 1 / (1 + d * d);
      this.pres[c] = Math.min(MAX_P, this.pres[c] + p * f);
      if (d > 0) { const v = Math.sqrt(p) * 0.25 * f; this.vx[c] += (dx / d) * v; this.vy[c] += (dy / d) * v; }
    }
  }

  /** Verbrennung von Feldgas: verbrannte Menge `mass` (Pixel-Einheiten) mit Sprengwert `ex` → Druckpuls und Lufterwärmung */
  burnBlast(x: number, y: number, mass: number, ex: number) {
    this.blast(x, y, mass * (ex || 1) * CHEM_P * gasBurn.p);
    this.hv[this.cell(x, y)] += mass * (ex || 1) * 3;
  }

  /** Bruch als Ganzes: der zusammenhängende Körper zerfällt auf einmal zu Schutt/Pulver, dabei entsteht Staub als Gas */
  shatter(i0: number, x0: number, y0: number, pulverize: boolean) {
    const t0 = this.type[i0], sid0 = this.sub(i0), S = E[sid0], br = E[t0].breaks;
    const stack = [i0], seen = new Set<number>([i0]);
    const c0 = this.cell(x0, y0);
    const gx = this.sample(this.pres, x0 - CELL, y0) - this.sample(this.pres, x0 + CELL, y0);
    const gy = this.sample(this.pres, x0, y0 - CELL) - this.sample(this.pres, x0, y0 + CELL);
    let n = 0;
    while (stack.length && n < 60000) {
      const j = stack.pop()!; n++;
      const T = this.temp[j];
      if (br && !pulverize) this.change(j, br.to);
      else { this.place(j, PWDR, T); this.ctype[j] = sid0; }
      // Staubentwicklung: ein Teil wird als Staubwolke (Gas) frei, behält die Farbe des Materials
      if (rnd() < (S.porous ? 0.1 : 0.04)) { const tt = this.temp[j]; this.place(j, DSTG, tt); this.ctype[j] = sid0; }
      const k = 900 / Math.max(300, RHO[sid0 * 3]);
      this.pvx[j] = gx * k + (rnd() - 0.5) * 0.6; this.pvy[j] = gy * k + (rnd() - 0.5) * 0.6;
      this.moved[j] = this.frame;
      const x = j % this.w, y = (j / this.w) | 0;
      if (x > 0 && !seen.has(j - 1) && this.type[j - 1] === t0 && this.sub(j - 1) === sid0) { seen.add(j - 1); stack.push(j - 1); }
      if (x < this.w - 1 && !seen.has(j + 1) && this.type[j + 1] === t0 && this.sub(j + 1) === sid0) { seen.add(j + 1); stack.push(j + 1); }
      if (y > 0 && !seen.has(j - this.w) && this.type[j - this.w] === t0 && this.sub(j - this.w) === sid0) { seen.add(j - this.w); stack.push(j - this.w); }
      if (y < this.h - 1 && !seen.has(j + this.w) && this.type[j + this.w] === t0 && this.sub(j + this.w) === sid0) { seen.add(j + this.w); stack.push(j + this.w); }
    }
    // eingeschlossene Luft in Poren entweicht → zusätzlicher Druck
    if (S.porous) this.pres[c0] = Math.min(MAX_P, this.pres[c0] + Math.min(5, n * 0.01));
  }


  /** Pixel bricht: Bruchstück nach Überlast r (bis 3 Brocken/Bruchprodukt, darüber Pulver), Staub steigt mit r, Bruchenergie wird dem Druck entzogen,
   *  Nachbarn bekommen Spannungsspitzen (Rissfront, senkrecht zur Last stärker), Reststrukturen werden auf Halt geprüft */
  breakPixel(i: number, x: number, y: number, r: number) {
    const t0 = this.type[i], sid0 = this.sub(i), S = E[sid0], br = E[t0].breaks, c0 = this.cell(x, y), w = this.w;
    const gx = this.sample(this.pres, x - CELL, y) - this.sample(this.pres, x + CELL, y);
    const gy = this.sample(this.pres, x, y - CELL) - this.sample(this.pres, x, y + CELL);
    const T = this.temp[i], cls = BREAK_CLS[sid0];
    if (br && r <= 3) this.change(i, br.to); else { this.place(i, PWDR, T); this.ctype[i] = sid0; }
    // faserig (Holz): Splitter bleiben grob; spröde (Glas, Stein): mit Überlast mehr Staub
    if (rnd() < Math.min(0.5, (S.porous ? 0.1 : 0.04) * Math.max(1, r) * (cls === 2 ? 0.4 : 1))) { const tt = this.temp[i]; this.place(i, DSTG, tt); this.ctype[i] = sid0; }
    const k = 900 / Math.max(300, RHO[sid0 * 3]);
    this.pvx[i] = gx * k + (rnd() - 0.5) * 0.6; this.pvy[i] = gy * k + (rnd() - 0.5) * 0.6;
    this.temp[i] += 2 * r; this.moved[i] = this.frame; this.chg[this.chk(i)] = 1;
    // Bruchenergie dämpft den Druckpuls (Bruch ist Arbeit): bis 0,02 · Festigkeit je Pixel
    const pc0 = this.pres[c0], take = Math.min(Math.abs(pc0), 0.02 * this.strength(i));
    this.pres[c0] = pc0 > 0 ? pc0 - take : pc0 + take;
    // Rissfront: Spannungsspitze an den vier Nachbarn desselben Materials, senkrecht zur Lastrichtung am stärksten
    const gl = Math.hypot(gx, gy);
    const nbs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (const [dx, dy] of nbs) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= this.h) continue;
      const j = ny * w + nx;
      if (STATE[this.type[j]] !== S_SOLID || E[this.type[j]].tool) continue;
      const align = gl > 1e-3 ? Math.abs((dx * gx + dy * gy) / gl) : 0.5; // 1 = in Lastrichtung, 0 = senkrecht dazu
      const add = 30 + 100 * (1 - align);
      this.dmg[j] = Math.min(255, this.dmg[j] + add * (BREAK_CLS[this.sub(j)] === 1 ? 0.4 : 1));
      this.chg[this.chk(j)] = 1;
      if (this.statQ.length < 800) this.statQ.push(j);
    }
  }

  /** Statik: freie Reststücke (nicht mit Wand/Welt-Boden/Pulver darunter verbunden) fallen als Bruchstücke. Je Bild begrenzt (Budget), nur an Bruchstellen. */
  statics() {
    if (!this.statQ.length) return;
    const { w, h, type } = this;
    let budget = 4000;
    const stamp = ++this.statStamp, mark = this.statMark;
    const isStruct = (j: number) => STATE[type[j]] === S_SOLID && type[j] !== PIPE;
    while (this.statQ.length && budget > 0) {
      const s0 = this.statQ.shift()!;
      if (mark[s0] === stamp || !isStruct(s0)) continue;
      const comp: number[] = [s0], stack = [s0]; mark[s0] = stamp;
      let anchored = false;
      while (stack.length) {
        const j = stack.pop()!, x = j % w, y = (j / w) | 0;
        if (type[j] === ID.WALL || y >= h - 1 || x === 0 || x === w - 1) anchored = true;
        else if (y + 1 < h) { const b = type[j + w]; if (b && (STATE[b] === S_POWDER || b === ID.WALL)) anchored = true; } // ruht auf Schutt/Boden
        for (let k = 0; k < 4; k++) {
          const nx = x + (k === 0 ? 1 : k === 1 ? -1 : 0), ny = y + (k === 2 ? 1 : k === 3 ? -1 : 0);
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const n = ny * w + nx;
          if (mark[n] === stamp) continue;
          if (type[n] === ID.WALL) { anchored = true; continue; }
          if (!isStruct(n)) continue;
          mark[n] = stamp; comp.push(n); stack.push(n);
        }
        if (comp.length > 3000) { anchored = true; break; } // sehr großer Körper: gilt als verankert
      }
      budget -= comp.length;
      if (!anchored) for (const j of comp) { // frei: stürzt als Bruchstücke
        const t0 = type[j], sid = this.sub(j), br = E[t0].breaks, T = this.temp[j];
        if (br) this.change(j, br.to); else { this.place(j, PWDR, T); this.ctype[j] = sid; }
        this.moved[j] = this.frame; this.chg[this.chk(j)] = 1;
      }
    }
  }

  /** Materialfestigkeit (Druckeinheiten): Belastung, ab der ein Feststoff bricht */
  strength(i: number) {
    const e = E[this.type[i]], sid = this.sub(i);
    return e.breaks ? e.breaks.p * (E[sid].explosive ? 1 : 2.5) : 12 + RHO[sid * 3] / 500;
  }

  /** Höchster Luftdruck in den Nachbarzellen – Belastung auf eine Feststoffoberfläche */
  load(x: number, y: number) {
    const cx = (x / CELL) | 0, cy = (y / CELL) | 0;
    const { cw, ch, pres, block } = this, c0 = cy * cw + cx;
    let m = Math.abs(pres[c0]);
    // Nachbarzellen (rechts, links, unten, oben) zählen nur, wenn sie nicht gesperrt sind
    if (cx + 1 < cw && !block[c0 + 1]) { const v = Math.abs(pres[c0 + 1]); if (v > m) m = v; }
    if (cx - 1 >= 0 && !block[c0 - 1]) { const v = Math.abs(pres[c0 - 1]); if (v > m) m = v; }
    if (cy + 1 < ch && !block[c0 + cw]) { const v = Math.abs(pres[c0 + cw]); if (v > m) m = v; }
    if (cy - 1 >= 0 && !block[c0 - cw]) { const v = Math.abs(pres[c0 - cw]); if (v > m) m = v; }
    return m;
  }

  /** Detonation eines einzelnen Pixels: gespeicherte chemische Energie (MJ/kg) → Wärme + Impuls.
   *  Druckwelle, Feuer, Staub und Brüche entstehen daraus von selbst. */
  detonate(i: number, x: number, y: number, energy: number) {
    // Reaktionsprodukte: heißes Gas (CO₂/Wasserdampf)
    // Reaktionsprodukte: glühend heißes Gas (Flamme), nur ein kleiner Teil bleibt als CO₂ zurück
    this.place(i, rnd() < 0.05 ? ID.CO2 : ID.FIRE, 2200 + rnd() * 400);
    if (this.type[i] === ID.FIRE) this.life[i] = 80 + ((rnd() * 80) | 0);
    const c = this.cell(x, y);
    // Gasexpansion: Druckpuls ∝ freigesetzter Energie (1 Einheit ≈ 1 bar)
    this.blast(x, y, energy * CHEM_P);
    this.hv[c] += energy * 4;
    // Feuerball: freie Nachbarzellen füllen sich mit heißem Reaktionsgas, das nach außen strömt
    for (let k = 0; k < 6; k++) {
      const j = this.randNeighbor(x, y);
      if (j < 0 || (this.type[j] && STATE[this.type[j]] !== S_GAS)) continue;
      this.place(j, ID.FIRE, Math.min(2500, 2000 + energy * 60 + rnd() * 200)); this.life[j] = 70 + ((rnd() * 90) | 0);
      const jx = j % this.w - x, jy = ((j / this.w) | 0) - y;
      this.pvx[j] = jx * energy * 0.5; this.pvy[j] = jy * energy * 0.5;
    }
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) continue;
      const j = ny * this.w + nx, tj = this.type[j];
      if (!tj || tj === ID.WALL) continue;
      this.temp[j] += energy * 80; // Wärmeübertrag an direkte Nachbarn
      if (STATE[tj] !== S_SOLID) { const d = Math.hypot(dx, dy); this.pvx[j] += (dx / d) * energy * 0.6; this.pvy[j] += (dy / d) * energy * 0.6; }
    }
  }

  /** Flamme erlischt: je nach Brennstoff bleiben Asche oder Rauch zurück, sonst verschwindet sie */
  burnOut(i: number) {
    const f = FUEL_BY_ID[this.ctype[i]];
    const r = rnd();
    const ash = f?.ash ?? 0, smoke = f ? f.smoke : 0.06;
    if (r < ash) { this.change(i, 'ASH'); this.temp[i] = Math.min(this.temp[i], 700); }
    else if (r < ash + smoke) this.change(i, 'SMKE');
    else this.type[i] = 0;
  }

  /** Wasser, nasses Pulver oder Holz im Umkreis r? (Wasser-/Nährstoffversorgung von Pflanzen) */
  private suppliedNear(x: number, y: number, r: number) {
    const { w, h, type, wet } = this;
    for (let dy = -r; dy <= r; dy++) {
      const yy = y + dy; if (yy < 0 || yy >= h) continue;
      for (let dx = -r; dx <= r; dx++) {
        const xx = x + dx; if (xx < 0 || xx >= w) continue;
        const j = yy * w + xx, tj = type[j];
        if (tj === ID.WATR || tj === ID.SLTW || tj === ID.WOOD || tj === ID.TBUD || wet[j] > 20) return true;
      }
    }
    return false;
  }

  /** Erdboden, auf dem Pflanzen wurzeln und Samen keimen: Pulver (außer Samen) und Stein */
  private isGround(j: number) { const tj = this.type[j]; return tj !== 0 && ((STATE[tj] === S_POWDER && tj !== ID.TREE) || tj === ID.STNE); }

  /** Wurzeln: erreicht die Pflanze durch bis zu 14 Pixel Erde nach unten Grundwasser oder feuchten Boden? */
  private rootsReach(x: number, y: number) {
    const { w, h, type, wet } = this;
    for (let k = 1; k <= 14; k++) {
      const yy = y + k; if (yy >= h) return false;
      const j = yy * w + x, tj = type[j];
      if (tj === ID.WATR || tj === ID.SLTW || wet[j] > 20) return true;
      if (!(tj && (STATE[tj] === S_POWDER || tj === ID.STNE || tj === ID.PLNT))) return false;
    }
    return false;
  }

  /** Darf in der Wasserzelle n eine Alge wachsen? Nur unter Wasser (keine Luft in der 4er-Nachbarschaft), an einer Oberfläche, als dünner Film */
  private algaSpot(n: number) {
    const { w, h, type } = this, x = n % w, y = (n / w) | 0;
    let surf = 0, water = 0;
    for (let d = 0; d < 8; d += 2) {
      const xx = x + BDX[d], yy = y + BDY[d];
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) return false;
      const tj = type[yy * w + xx];
      if (!tj || STATE[tj] === S_GAS) return false;
      if (tj === ID.WATR || tj === ID.SLTW) water++;
      else if (tj !== ID.ALGA && (STATE[tj] === S_SOLID || STATE[tj] === S_POWDER)) surf++;
    }
    if (!surf || water < 2) return false;
    let a = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < w && yy < h && type[yy * w + xx] === ID.ALGA) a++; }
    return a <= 3;
  }

  /** Blätterkrone: Pflanzenpixel in einer unregelmäßigen Kugel um (x, y) */
  private leaves(x: number, y: number, r: number) {
    const { w, h, type } = this;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || type[ny * w + nx]) continue;
      if (Math.hypot(dx, dy) > r + (rnd() - 0.5) || rnd() > 0.82) continue;
      const j = ny * w + nx; this.place(j, ID.PLNT, this.temp[x + y * w]); this.moved[j] = this.frame;
    }
  }

  /** Leben: Gras breitet sich auf feuchtem Boden aus und stirbt ohne Wasser; Algen wachsen nur unter Wasser an Oberflächen;
   *  Totpflanzen zerfallen zu Sand (oder zu etwas Öl); Samen keimen auf festem Grund; Knospen bauen den Baum Stück für Stück. */
  private lifeStep(i: number, x: number, y: number, t: number) {
    const { type, w, h } = this;
    if (t === ID.PLNT) {
      if (rnd() > 0.008) return;
      if (!(this.suppliedNear(x, y, 4) || this.rootsReach(x, y))) { if (rnd() < 0.05) this.change(i, 'DPLT'); return; } // Dürre
      const dx = ((rnd() * 3) | 0) - 1, dy = rnd() < 0.3 ? -1 : 0, nx = x + dx, ny = y + dy;
      if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= w || ny + 1 >= h) return;
      const j = ny * w + nx;
      if (type[j]) return;
      // nur auf Boden (Gras-Teppich) bzw. eine zweite Lage darüber
      if (this.isGround(j + w) || (dy === -1 && type[j + w] === ID.PLNT && ny + 2 < h && this.isGround(j + 2 * w) && rnd() < 0.3)) { this.place(j, ID.PLNT, this.temp[i]); this.moved[j] = this.frame; }
      return;
    }
    if (t === ID.ALGA) {
      if (rnd() > 0.04) return;
      let wn = 0;
      for (let d = 0; d < 8; d++) {
        const xx = x + BDX[d], yy = y + BDY[d];
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const tj = type[yy * w + xx]; if (tj === ID.WATR || tj === ID.SLTW) wn++;
      }
      if (!wn) { if (rnd() < 0.3) this.change(i, 'DPLT'); return; } // trocken gefallen
      if (rnd() < 0.5) { const n = this.randNeighbor(x, y); if (n >= 0 && type[n] === ID.WATR && this.algaSpot(n)) { this.change(n, 'ALGA'); this.moved[n] = this.frame; } }
      return;
    }
    if (t === ID.DPLT || t === ID.SILA || t === ID.SLRY || t === ID.HYDL || t === ID.ACDS || t === ID.FERM) { this.ferment(i, x, y, t); return; }
    if (t === ID.TREE) {
      if (rnd() > 0.02 || y < 4 || y + 1 >= h || !this.isGround(i + w)) return;
      for (let k = 1; k <= 3; k++) if (type[i - k * w]) return; // Platz nach oben
      const moist = this.suppliedNear(x, y, 5), temp = this.temp[i];
      this.place(i, ID.TBUD, temp);
      this.life[i] = (moist ? 30 : 20) + ((rnd() * 14) | 0); this.ctype[i] = 0; // verbleibende Länge, Richtung 0 (oben), Tiefe 0
      return;
    }
    if (t === ID.TBUD) {
      if (rnd() > 0.15) return;
      const L = this.life[i], c = this.ctype[i], dir = c & 7, depth = c >> 3, temp = this.temp[i];
      this.place(i, ID.WOOD, temp); this.moved[i] = this.frame;
      if (depth === 0 && L > 10 && x + 1 < w && !type[i + 1]) { this.place(i + 1, ID.WOOD, temp); this.moved[i + 1] = this.frame; } // dicker Stamm unten
      if (L <= 1) { this.leaves(x, y, depth === 0 ? 4 : 2); return; }
      // Wuchsrichtung: nach oben (Phototropismus) mit leichtem Wackeln; erlaubt sind 6, 7, 0, 1, 2
      const up = (d: number) => (d === 6 ? 7 : d === 7 ? 0 : d === 2 ? 1 : d === 1 ? 0 : d);
      const r = rnd();
      let d = dir;
      if (depth === 0) d = r < 0.14 ? ((dir + 1) & 7) : r < 0.28 ? ((dir + 7) & 7) : r < 0.6 ? up(dir) : dir;
      else d = r < 0.25 ? up(dir) : r < 0.4 ? ((dir + (rnd() < 0.5 ? 1 : 7)) & 7) : dir;
      if (d === 3 || d === 4 || d === 5) d = 0;
      let nx = x + BDX[d], ny = y + BDY[d];
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || type[ny * w + nx]) { d = 0; nx = x; ny = y - 1; if (ny < 0 || type[ny * w + nx]) { this.leaves(x, y, depth === 0 ? 4 : 2); return; } }
      // Seitenast
      if (depth < 2 && L > 5 && rnd() < 0.09) {
        const side = rnd() < 0.5 ? -1 : 1;
        let d2 = (d + side * (rnd() < 0.75 ? 2 : 1) + 8) & 7; // Äste gehen überwiegend waagrecht ab und biegen dann nach oben
        if (d2 === 3 || d2 === 4 || d2 === 5) d2 = side < 0 ? 6 : 2;
        const bx = x + BDX[d2], by = y + BDY[d2];
        if (bx >= 0 && by >= 0 && bx < w && by < h && !type[by * w + bx] && (bx !== nx || by !== ny)) {
          const bj = by * w + bx; this.place(bj, ID.TBUD, temp); this.life[bj] = Math.max(3, (L * 0.6) | 0); this.ctype[bj] = d2 | ((depth + 1) << 3); this.moved[bj] = this.frame;
        }
      }
      const nj = ny * w + nx; this.place(nj, ID.TBUD, temp); this.life[nj] = L - 1; this.ctype[nj] = d | (depth << 3); this.moved[nj] = this.frame;
    }
  }

  /** Anaerobe Vergärung (vereinfacht): Aktivität folgt einer Glockenkurve um 38 °C (mesophil), unter ~10 °C und über ~62 °C ruht der Prozess.
   *  Tote Pflanze und Gülle werden sofort zu Silage; danach wechselt jedes Pixel zufällig und einzeln: Silage → Hydrolysat → Säuremaische → Gärsubstrat → Gärrest.
   *  Das Gärsubstrat gast Biogas aus: ca. 60 % Methan + 40 % CO₂ als Gasfeld-Mischung. */
  ferment(i: number, x: number, y: number, t: number) {
    if (t === ID.DPLT || t === ID.SLRY) { this.change(i, 'SILA'); return; } // Eingangsstoffe werden sofort zu Silage
    const T = this.temp[i];
    if (T < 10 || T > 62) return;
    const d = (T - 38) / 20, act = Math.exp(-d * d); // 1 bei 38 °C, ≈0,53 bei 22 °C
    const wet = this.wet[i] > 20 ? 2 : 1;
    if (t === ID.ACDS) { // Versäuerung setzt etwas CO₂ frei
      if (rnd() < 0.002 * act) { const co2 = GAS_OF[ID.CO2]; if (co2 >= 0) this.gf.add(x, y - 1, co2, 0.18, T); }
      if (rnd() < 0.003 * act) this.change(i, 'FERM');
      return;
    }
    if (t === ID.FERM) {
      // life = Zähler der bisher abgegebenen Biogas-Portionen; erst nach FERM_GAS_NEEDED Portionen kann das Pixel zu Gärrest werden
      if (rnd() < 0.03 * act) { // Biogas: Methan und CO₂ im Verhältnis 3 : 2 – an der Oberfläche direkt, vergraben als Blasen durch die Abdeckung nach oben
        let sc = this.surfaceCell(x, y);
        if (sc < 0) sc = this.bubbleCell(x, y);
        if (sc >= 0) {
          const sx = sc % this.w, sy = (sc / this.w) | 0, ch4 = GAS_OF[ID.GAS], co2 = GAS_OF[ID.CO2];
          if (ch4 >= 0) this.gf.add(sx, sy, ch4, 0.4, T);
          if (co2 >= 0) this.gf.add(sx, sy, co2, 0.27, T);
          if (this.life[i] < 255) this.life[i]++;
        }
      }
      if (this.life[i] >= FERM_GAS_NEEDED && rnd() < 0.01 * act) this.change(i, 'DIGE');
      return;
    }
    if (t === ID.HYDL) { if (rnd() < 0.003 * act) this.change(i, 'ACDS'); return; }
    if (rnd() < 0.002 * act * wet) this.change(i, 'HYDL'); // Silage
  }

  ignite(i: number, x: number, y: number) {
    const t = this.type[i];
    const S = E[this.sub(i)];
    if (t === ID.THRM) { this.setPhase(i, ID.METL, 1, 2700); return; }
    if (STATE[t] === S_GAS && S.flammable) {
      // Brennendes Gas: Flamme + heißes Reaktionsgas (CO₂ bzw. Wasserdampf); die Expansion erzeugt einen Druckpuls und erwärmt die Luft
      const old = this.temp[i];
      this.blast(x, y, (S.explosive || 1) * CHEM_P * gasBurn.p);
      this.hv[this.cell(x, y)] += (S.explosive || 1) * 3;
      this.place(i, ID.FIRE, Math.max(old, S.key === 'HYDR' ? 1300 : 1000));
      this.life[i] = 28 + ((rnd() * 40) | 0); // Gasflammen sind kurz und zucken
      this.ctype[i] = 0;
      // Kettenreaktion: brennbare Gas-Nachbarn im Umkreis 2 werden sofort über ihre Zündtemperatur gehoben → Flammenfront rast durch die Wolke
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const nx = x + dx, ny = y + dy;
        if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) continue;
        const nj = ny * this.w + nx, tn = this.type[nj];
        if (tn && STATE[tn] === S_GAS && E[this.sub(nj)].flammable) this.temp[nj] = Math.max(this.temp[nj], (E[this.sub(nj)].burnTemp ?? 540) + 150);
      }
      const j = this.randNeighbor(x, y);
      if (j >= 0 && !this.type[j] && rnd() < 0.5) this.place(j, S.key === 'HYDR' ? ID.STEM : ID.CO2, 600);
      return;
    }
    if (S.explosive) { this.detonate(i, x, y, S.explosive); return; }
    if (S.key === 'HYDR') { this.setPhase(i, ID.WATR, 2, 1200); this.addPressure(x, y, 0.6); return; }
    const fuel = FUEL_BY_ID[t];
    if (fuel?.char && rnd() < fuel.charP!) {
      // Pyrolyse: Holzkohle bleibt zurück, flüchtige Bestandteile entweichen als Rauch
      const j = this.randNeighbor(x, y);
      this.change(i, fuel.char);
      if (j >= 0 && !this.type[j]) this.place(j, ID.SMKE, Math.max(this.temp[i], 300));
      return;
    }
    const old = this.temp[i];
    this.place(i, ID.FIRE, Math.max(old, 900));
    if (fuel) this.ctype[i] = t; // Flamme merkt sich ihren Brennstoff → Rückstände beim Erlöschen
    if (t === ID.COAL) { this.life[i] = 260; this.temp[i] = 1300; }
    if (t === ID.NAPM) { this.life[i] = 320; this.temp[i] = 1250; }
    if (t === ID.FUSE) { this.life[i] = 25; this.temp[i] = 700; }
    if (S.key === 'MGNS') { this.life[i] = 150; this.temp[i] = 3000; }
    if (t === ID.DUST) this.pres[this.cell(x, y)] += 0.3;
    if (rnd() < 0.1) { /* Verbrennung erzeugt CO2 */ const j = this.randNeighbor(x, y); if (j >= 0 && !this.type[j]) this.place(j, ID.CO2, 600); }
  }

  /** Darf Teilchen a in Zelle b? Konsistente Dichte-Regel: schwer sinkt, leicht steigt. */
  canMove(a: number, b: number, dir: number) {
    if (this.ew[b] && !this.ewOpen[b]) return false;
    const tb = this.type[b];
    const sa = STATE[this.type[a]];
    let sb = S_GAS;
    if (tb && STATE[tb] === S_ENERGY) return sa !== S_ENERGY;
    if (tb) {
      sb = STATE[tb];
      if (sb === S_SOLID || sb === S_NONE || sb === S_POWDER) return false;
    }
    if (dir !== 0) {
      const da = this.dens(a), db = this.dens(b);
      // Druckbewegung darf die normale Auftriebs-/Dichtelogik nicht völlig aushebeln,
      // aber ein starker Druckimpuls muss auch durch Gas oder Flüssigkeit nach oben wirken.
      // Das verhindert, dass unter Druck stehendes Material aus dem Blickfeld „einfriert“.
      const pressurePush = dir < 0 ? this.pvy[a] < -0.08 : this.pvy[a] > 0.08;
      if (tb && tb === this.type[a]) return false; // gleicher Stoff: Tausch ist sinnlos (gleiche Dichte) und erzeugt nur Flimmern, Rechenlast und wache Chunks
      if (pressurePush && (!tb || sb === S_GAS || sb === S_LIQUID)) {
        if (sb === S_LIQUID) return (dir > 0 ? da > db : da < db) && rnd() < 0.75; // Druck schiebt nur in Dichte-Richtung: schwerer sinkt, leichter steigt (sonst mischt er Schichten durch)
        return true;
      }
      if (dir > 0 ? da <= db : da >= db) return false;
      // In Flüssigkeiten: Sink-/Steiggeschwindigkeit ∝ relativem Dichteunterschied
      if (sb === S_LIQUID) return rnd() < Math.min(1, 0.04 + Math.abs(da - db) / db * 2);
      return true;
    }
    if (!tb) return true; // seitlich in Luft
    if (sa === S_GAS && sb === S_GAS) return rnd() < 0.3; // Diffusion zwischen Gasen
    // Schwere Flüssigkeit schiebt sich seitlich unter leichtere (Schichtbildung)
    if (sa === S_LIQUID && sb === S_LIQUID) return this.dens(a) > this.dens(b) * 1.01 && rnd() < 0.6;
    return sb === S_GAS && sa !== S_GAS;
  }


  /**
   * Feuchte feuchteaufnehmender Pulver (Sand, Ton …): Berührt das Korn Wasser, wird es nass (und nimmt gelegentlich das
   * Wasserteilchen auf). Kapillarwirkung gleicht die Feuchte zwischen Nachbarkörnern aus, nach oben nur langsam;
   * ab 70 °C trocknet es. Nasse Körner haften aneinander (siehe move).
   */
  wetStep(i: number, n: number) {
    const { type, wet } = this;
    if (this.temp[i] > 70) { if (wet[i]) wet[i] = Math.max(0, wet[i] - 10); return; }
    if (n < 0) return;
    const tn = type[n];
    if (tn === ID.WATR || tn === ID.SLTW) {
      // Ein Wasserteilchen kann etwa fünf Körner vollständig durchfeuchten: es wird mit der Wahrscheinlichkeit aufgebraucht,
      // die der aufgenommenen Feuchtemenge entspricht (Wasser wird nicht aus dem Nichts verbraucht oder erzeugt)
      if (wet[i] < 255) { if (rnd() < (255 - wet[i]) / 1275) type[n] = 0; wet[i] = 255; }
      return;
    }
    if (!tn || STATE[tn] !== S_POWDER || COH[this.sub(n)] <= 0) return;
    const d = wet[n] - wet[i];
    if (d === 0) return;
    const up = d > 0 ? n - i > 1 : i - n > 1; // Feuchte wandert von unten nach oben
    if (up && rnd() > 0.1) return;
    const t = (Math.abs(d) / 2) | 0;
    if (!t) return;
    const sg = d > 0 ? 1 : -1;
    wet[i] += sg * t; wet[n] -= sg * t;
  }

  /** Frei für ein rollendes Korn: Luft, Gas, Flüssigkeit oder Strahlung (kein Pulver/Feststoff, keine geschlossene E-Wand) */
  rollFree(j: number) {
    if (this.ew[j] && !this.ewOpen[j]) return false;
    const tj = this.type[j];
    if (!tj) return true;
    const s = STATE[tj];
    return s === S_GAS || s === S_LIQUID || s === S_ENERGY;
  }

  /**
   * Schüttwinkel: das oberste Korn einer Säule kippt zur Nachbarsäule, wenn die Oberfläche in dieser Richtung über k Zellen
   * um mehr als D Zellen abfällt (Säule bei x + k·d liegt ≥ D + 1 Zellen tiefer). Danach gilt die Böschung D/k ≈ tan(Winkel);
   * das gekippte Korn prüft sich im nächsten Bild erneut und rollt so die Böschung hinunter.
   */
  topple(i: number, x: number, y: number, d: number, k: number, D: number) {
    const w = this.w;
    if (y < 1 || y + D + 1 >= this.h || x + d < 0 || x + d >= w) return false;
    if (!this.rollFree(i - w)) return false; // nur das oberste Korn einer Säule
    const cx = x + d * k;
    if (cx < 0 || cx >= w) return false;
    for (let r = 1; r <= D; r++) if (!this.rollFree((y + r) * w + cx)) return false;
    return this.tryMove(i, x, y, d, 0) >= 0;
  }

  tryMove(i: number, x: number, y: number, dx: number, dy: number) {
    const nx = x + dx, ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) { this.type[i] = 0; return i; } // offener Rand: Teilchen verlässt die Welt
    const j = ny * this.w + nx;
    if (!this.canMove(i, j, dy)) return -1;
    this.swap(i, j);
    return j;
  }

  vort(c: number) {
    const { vx, vy, block, cw } = this;
    const dvydx = block[c] || block[c + 1] || block[c - 1] ? 0 : vy[c + 1] - vy[c - 1];
    const dvxdy = block[c] || block[c + cw] || block[c - cw] ? 0 : vx[c + cw] - vx[c - cw];
    return (dvydx - dvxdy) * 0.5;
  }

  /** Zusammenhängende Luftzellen bestimmen (4er-Nachbarschaft); Komponenten am Weltrand sind offen, alle anderen geschlossen */
  labelAir() {
    const { cw, ch, block } = this, n = cw * ch;
    if (this.airLab.length !== n) this.airLab = new Int32Array(n);
    const lab = this.airLab; lab.fill(-1);
    const open: number[] = [], stack: number[] = [];
    let id = 0;
    for (let c0 = 0; c0 < n; c0++) {
      if (block[c0] || lab[c0] >= 0) continue;
      let isOpen = 0;
      lab[c0] = id; stack.push(c0);
      while (stack.length) {
        const c = stack.pop()!, x = c % cw, y = (c / cw) | 0;
        if (x <= 2 || y <= 2 || x >= cw - 3 || y >= ch - 3) isOpen = 1;
        if (x > 0 && !block[c - 1] && lab[c - 1] < 0) { lab[c - 1] = id; stack.push(c - 1); }
        if (x < cw - 1 && !block[c + 1] && lab[c + 1] < 0) { lab[c + 1] = id; stack.push(c + 1); }
        if (y > 0 && !block[c - cw] && lab[c - cw] < 0) { lab[c - cw] = id; stack.push(c - cw); }
        if (y < ch - 1 && !block[c + cw] && lab[c + cw] < 0) { lab[c + cw] = id; stack.push(c + cw); }
      }
      open.push(isOpen); id++;
    }
    this.airN = id; this.airOpen = Uint8Array.from(open); this.airClosed = open.some((o) => !o);
    if (this.airSum.length < id) { this.airSum = new Float64Array(id); this.airCnt = new Int32Array(id); }
    this.airCnt.fill(0);
    for (let c = 0; c < n; c++) if (lab[c] >= 0) this.airCnt[lab[c]]++;
    if (this.airBlk.length !== n) this.airBlk = new Uint8Array(n);
    this.airBlk.set(block);
    // Wandzellen im 5×5-Umfeld jeder Zelle (für den Strahl: nur freier Raum bündelt) – ändert sich nur mit der Wandkarte
    if (this.airNb.length !== n) this.airNb = new Uint8Array(n);
    const nbA = this.airNb; nbA.fill(255);
    for (let y = 3; y < ch - 3; y++) for (let x = 3; x < cw - 3; x++) {
      let nb = 0; const c = y * cw + x;
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) nb += block[c + j * cw + i];
      nbA[c] = nb;
    }
    this.airLabFrame = this.frame;
  }
  private airNb: Uint8Array = new Uint8Array(0);
  private airClosed = false;

  updateAir() {
    // Geschlossene Räume: Gesamtdruck bleibt erhalten (Wellen und Ausgleich ja, Verlust nein) – Summe vor dem Schritt merken
    if (this.airLabFrame !== this.frame) {
      // Zusammenhang nur neu bestimmen, wenn sich die Wandkarte wirklich geändert hat
      if (this.airBlk.length !== this.block.length || this.airN === 0 || !this.sameBlock()) this.labelAir(); else this.airLabFrame = this.frame;
    }
    if (this.airQuiet()) return; // völlig ruhige Luft: nichts zu rechnen (Druck, Strömung und Temperatur liegen unter der Wahrnehmungsgrenze)
    this.thermalPressure();
    const { airLab: lab, airOpen, airN, airSum, airCnt } = this;
    if (!this.airClosed) { this.airStep(); return; } // keine geschlossenen Räume: nichts zu erhalten
    airSum.fill(0, 0, airN);
    { const pv0 = this.pres; for (let c = 0; c < lab.length; c++) { const l = lab[c]; if (l >= 0 && !airOpen[l]) airSum[l] += pv0[c]; } }
    this.airStep();
    { const pv1 = this.pres, S1 = this.airTmp(airN);
      for (let c = 0; c < lab.length; c++) { const l = lab[c]; if (l >= 0 && !airOpen[l]) S1[l] += pv1[c]; }
      for (let l = 0; l < airN; l++) if (!airOpen[l] && airCnt[l] > 0) S1[l] = (airSum[l] - S1[l]) / airCnt[l];
      for (let c = 0; c < lab.length; c++) { const l = lab[c]; if (l >= 0 && !airOpen[l]) pv1[c] += S1[l]; }
    }
  }
  private hvPrev = new Float32Array(0);
  /** Wärmeausdehnung: steigt die Lufttemperatur einer Zelle, steigt ihr Druck (ideales Gas bei festem Volumen: ΔP/P = ΔT/T); sinkt sie, sinkt der Druck.
   *  Vor der Druckbilanz geschlossener Räume, damit der Druckaufbau dort erhalten bleibt; in offenen Räumen gleicht er sich über die Strömung aus. */
  private thermalPressure() {
    const { hv, pres, block } = this, k = airCfg.thermal / (AMBIENT + 273.15);
    let hp = this.hvPrev;
    if (hp.length !== hv.length) { this.hvPrev = hp = Float32Array.from(hv); return; }
    for (let c = 0; c < hv.length; c++) {
      const h = hv[c], d = h - hp[c]; hp[c] = h;
      if (d !== 0 && !block[c]) { const p = pres[c] + k * d; pres[c] = p > MAX_P ? MAX_P : p < MIN_P ? MIN_P : p; }
    }
  }
  private airBlk: Uint8Array = new Uint8Array(0);
  private vortArr: Float64Array = new Float64Array(0);
  /** Wandkarte mit der beim letzten Beschriften gemerkten vergleichen (und bei Abweichung sofort übernehmen) */
  private sameBlock() {
    const b = this.block, k = this.airBlk;
    for (let c = 0; c < b.length; c++) if (b[c] !== k[c]) { k.set(b); return false; }
    return true;
  }
  /** Alle Zellen praktisch in Ruhe? Dann kann der Luftschritt komplett entfallen */
  private airQuiet() {
    const { pres, vx, vy, hv } = this, n = pres.length;
    for (let c = 0; c < n; c++) {
      const p = pres[c], u = vx[c], v = vy[c], h = hv[c] - AMBIENT;
      if (p > 0.004 || p < -0.004 || u > 0.004 || u < -0.004 || v > 0.004 || v < -0.004 || h > 0.2 || h < -0.2) return false;
    }
    return true;
  }
  /** Zeilenspannen der unruhigen Luftzellen, je Stufe des Luftschritts erweitert (Druck/Geschwindigkeit/Wirbel/Ausgabe) */
  private spanBuf = (() => { const mk = () => ({ lo: new Int32Array(0), hi: new Int32Array(0) }); return { f: mk(), vort: mk(), vel: mk(), pres: mk(), rmin: new Int32Array(0), rmax: new Int32Array(0) }; })();
  private airSpans() {
    const { cw, ch, pres, vx, vy, hv } = this, B = this.spanBuf;
    if (B.rmin.length !== ch) { B.rmin = new Int32Array(ch); B.rmax = new Int32Array(ch); for (const k of [B.f, B.vort, B.vel, B.pres]) { k.lo = new Int32Array(ch); k.hi = new Int32Array(ch); } }
    const { rmin, rmax } = B;
    for (let y = 0; y < ch; y++) {
      let a = cw, b = -1; const r = y * cw;
      for (let x = 0; x < cw; x++) {
        const c = r + x, p = pres[c], u = vx[c], v = vy[c], h = hv[c] - AMBIENT;
        if (p > SPARSE_Q || p < -SPARSE_Q || u > SPARSE_Q || u < -SPARSE_Q || v > SPARSE_Q || v < -SPARSE_Q || h > 0.3 || h < -0.3) { if (a === cw) a = x; b = x; }
      }
      rmin[y] = a; rmax[y] = b;
    }
    const grow = (k: { lo: Int32Array; hi: Int32Array }, e: number) => {
      for (let y = 0; y < ch; y++) {
        let a = cw, b = -1;
        for (let j = Math.max(0, y - e); j <= Math.min(ch - 1, y + e); j++) if (rmax[j] >= 0) { if (rmin[j] < a) a = rmin[j]; if (rmax[j] > b) b = rmax[j]; }
        if (b < 0) { k.lo[y] = 1; k.hi[y] = 0; } else { k.lo[y] = Math.max(0, a - e); k.hi[y] = Math.min(cw - 1, b + e); }
      }
    };
    grow(B.f, 2); grow(B.vort, 3); grow(B.vel, 4); grow(B.pres, 5);
    return B;
  }
  private airScratch: Float64Array = new Float64Array(0);
  private airTmp(n: number) { if (this.airScratch.length < n) this.airScratch = new Float64Array(n); this.airScratch.fill(0, 0, n); return this.airScratch; }

  airStep() {
    const { cw, ch, pres: pv, vx, vy, hv, block } = this;
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      if (x > 1 && x < cw - 2 && y > 1 && y < ch - 2) continue;
      const c = y * cw + x;
      // Offener Rand: Druck entweicht, Strömung fließt ungehindert hinaus (keine Reflexion)
      const ix = Math.min(cw - 3, Math.max(2, x)), iy = Math.min(ch - 3, Math.max(2, y));
      const inner = iy * cw + ix;
      // nicht-reflektierender Rand: Werte von innen übernehmen (Welle läuft hinaus), leicht gedämpft
      pv[c] = pv[inner] * 0.85; vx[c] = vx[inner]; vy[c] = vy[inner]; hv[c] = hv[inner] * 0.5 + AMBIENT * 0.5;
    }
    for (let y = 1; y < ch - 1; y++) for (let x = 1; x < cw - 1; x++) {
      const c = y * cw + x;
      if (block[c]) { vx[c] = vx[c - 1] = vx[c + 1] = 0; vy[c] = vy[c - cw] = vy[c + cw] = 0; }
    }
    // Nur Bereiche rechnen, in denen sich etwas tut: Zeilenweise Spannen um die unruhigen Zellen (Rand je Stufe um die Reichweite der Stufe
    // erweitert: Druck 5 → Geschwindigkeit 4 → Wirbel 3 → Ausgabe 2 Zellen); der Rest klingt nur ab
    const sp = this.airSpans(), F = sp.f, Vt = sp.vort, Ve = sp.vel, Pr = sp.pres;
    for (let y = 1; y < ch - 1; y++) for (let x = Math.max(1, Pr.lo[y]), xe = Math.min(cw - 2, Pr.hi[y]); x <= xe; x++) {
      const c = y * cw + x;
      const dp = vx[c - 1] - vx[c + 1] + vy[c - cw] - vy[c + cw];
      pv[c] = pv[c] * AIR_PLOSS + dp * AIR_TSTEPP * 0.5;
    }
    for (let y = 1; y < ch - 1; y++) for (let x = Math.max(1, Ve.lo[y]), xe = Math.min(cw - 2, Ve.hi[y]); x <= xe; x++) {
      const c = y * cw + x;
      let ax = (pv[c - 1] - pv[c + 1]) * AIR_TSTEPV * 0.5, ay = (pv[c - cw] - pv[c + cw]) * AIR_TSTEPV * 0.5;
      const u0 = vx[c], v0 = vy[c];
      // Strahlbildung: bei schneller Strömung wirkt die Druckkraft vor allem entlang der Strömung; der Anteil quer dazu wird abgeschwächt
      if (airCfg.jet > 0) {
        const sp = Math.sqrt(u0 * u0 + v0 * v0);
        if (sp > 0.05) {
          // nur im freien Raum: in der Nähe von Wänden (Rohre, Kanäle) müssen die Querkräfte die Strömung um Kurven lenken
          const free = 1 - Math.min(1, this.airNb[c] / 4); // Wandzellen im 5×5-Umfeld (airNb, beim Beschriften der Luft berechnet; Rand = 255)
          const g = Math.min(1, sp / airCfg.jetRef) * free, ex = u0 / sp, ey = v0 / sp, par = ax * ex + ay * ey, kp = 1 - airCfg.jet * g;
          ax = par * ex + (ax - par * ex) * kp; ay = par * ey + (ay - par * ey) * kp;
        }
      }
      vx[c] = u0 * AIR_VLOSS + ax;
      vy[c] = v0 * AIR_VLOSS + ay;
      // Durchlässigkeit: Luft strömt in einem festen Verhältnis durch Pulver (stark gebremst) und Flüssigkeiten (nur leicht) – so überträgt sich der Druck
      // auf die Körner (Druckgradient → Kraft auf das Korn) und verdichtet bzw. schiebt sie
      const pf = this.powCnt[c], lf = this.liqCnt[c];
      if (pf | lf) { const k = 1 - airCfg.porous * (pf / (CELL * CELL)) - airCfg.porousLiq * (lf / (CELL * CELL)); vx[c] *= k; vy[c] *= k; }
      // Wandkontakt: in der Wand selbst keine Strömung; vor einer Wand prallt die Normalkomponente zurück (Einfallswinkel = Ausfallswinkel),
      // die Komponente entlang der Wand bleibt (schräge Stöße lenken ab, statt die Strömung zu stoppen)
      if (airCfg.wallRest <= 0) {
        // klassische Randbedingung: in und unmittelbar neben der Wand keine Strömung quer zur Wand (der Rückprall entsteht durch den Druckaufbau)
        if (block[c - 1] || block[c] || block[c + 1]) vx[c] = 0;
        if (block[c - cw] || block[c] || block[c + cw]) vy[c] = 0;
      } else if (block[c]) { vx[c] = 0; vy[c] = 0; }
      else {
        const bl = block[c - 1], br = block[c + 1], bu = block[c - cw], bd = block[c + cw];
        if ((bl && vx[c] < 0) || (br && vx[c] > 0)) { vx[c] = -vx[c] * airCfg.wallRest; if (bu || bd) vy[c] *= airCfg.wallSlip; }
        if ((bu && vy[c] < 0) || (bd && vy[c] > 0)) { vy[c] = -vy[c] * airCfg.wallRest; if (bl || br) vx[c] *= airCfg.wallSlip; }
      }
    }
    const { opv, ovx, ovy, ohv } = this;
    // Wirbelstärke aller Zellen einmal vorberechnen (statt fünfmal je Zelle)
    if (this.vortArr.length !== cw * ch) this.vortArr = new Float64Array(cw * ch);
    const vortArr = this.vortArr;
    for (let y = 1; y < ch - 1; y++) for (let x = Math.max(1, Vt.lo[y]), xe = Math.min(cw - 2, Vt.hi[y]); x <= xe; x++) vortArr[y * cw + x] = this.vort(y * cw + x);
    for (let y = 0; y < ch; y++) {
      const lo = Math.max(0, F.lo[y]), hi = Math.min(cw - 1, F.hi[y]);
      // ruhige Zellen außerhalb: nur abklingen (Druck, Strömung) bzw. langsam zur Umgebungstemperatur
      for (let x = 0; x < cw; x++) {
        if (x === lo) x = Math.max(lo, hi + 1);
        if (x >= cw) break;
        const c = y * cw + x;
        this.ovx[c] = vx[c] * AIR_VLOSS; this.ovy[c] = vy[c] * AIR_VLOSS; this.opv[c] = pv[c] * AIR_PLOSS; this.ohv[c] = hv[c] + (AMBIENT - hv[c]) * 0.0005;
      }
      if (lo > hi) continue;
      for (let x = lo; x <= hi; x++) {
      const c = y * cw + x;
      let dx = 0, dy = 0, dp = 0, dh = 0, k = 0;
      if (y > 1 && y < ch - 2 && x > 1 && x < cw - 2) {
        // Randzellen ausgenommen: das 3×3-Gewicht ausgerollt (gesperrte Nachbarn zählen als die Mitte)
        let n: number;
        n = block[c - cw - 1] ? c : c - cw - 1; dx += vx[n] * KERNEL[0]; dy += vy[n] * KERNEL[0]; dp += pv[n] * KERNEL[0]; dh += hv[n] * KERNEL[0];
        n = block[c - cw] ? c : c - cw; dx += vx[n] * KERNEL[1]; dy += vy[n] * KERNEL[1]; dp += pv[n] * KERNEL[1]; dh += hv[n] * KERNEL[1];
        n = block[c - cw + 1] ? c : c - cw + 1; dx += vx[n] * KERNEL[2]; dy += vy[n] * KERNEL[2]; dp += pv[n] * KERNEL[2]; dh += hv[n] * KERNEL[2];
        n = block[c - 1] ? c : c - 1; dx += vx[n] * KERNEL[3]; dy += vy[n] * KERNEL[3]; dp += pv[n] * KERNEL[3]; dh += hv[n] * KERNEL[3];
        n = block[c] ? c : c; dx += vx[n] * KERNEL[4]; dy += vy[n] * KERNEL[4]; dp += pv[n] * KERNEL[4]; dh += hv[n] * KERNEL[4];
        n = block[c + 1] ? c : c + 1; dx += vx[n] * KERNEL[5]; dy += vy[n] * KERNEL[5]; dp += pv[n] * KERNEL[5]; dh += hv[n] * KERNEL[5];
        n = block[c + cw - 1] ? c : c + cw - 1; dx += vx[n] * KERNEL[6]; dy += vy[n] * KERNEL[6]; dp += pv[n] * KERNEL[6]; dh += hv[n] * KERNEL[6];
        n = block[c + cw] ? c : c + cw; dx += vx[n] * KERNEL[7]; dy += vy[n] * KERNEL[7]; dp += pv[n] * KERNEL[7]; dh += hv[n] * KERNEL[7];
        n = block[c + cw + 1] ? c : c + cw + 1; dx += vx[n] * KERNEL[8]; dy += vy[n] * KERNEL[8]; dp += pv[n] * KERNEL[8]; dh += hv[n] * KERNEL[8];
      } else for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++, k++) {
        const f = KERNEL[k];
        const yy = y + j, xx = x + i;
        const n = yy > 0 && yy < ch - 1 && xx > 0 && xx < cw - 1 && !block[yy * cw + xx] ? yy * cw + xx : c;
        dx += vx[n] * f; dy += vy[n] * f; dp += pv[n] * f; dh += hv[n] * f;
      }
      let tx = x - dx * ADV_DIST, ty = y - dy * ADV_DIST;
      const ii = Math.floor(tx), jj = Math.floor(ty);
      if (!block[c] && ii >= 2 && ii < cw - 3 && jj >= 2 && jj < ch - 3) {
        tx -= ii; ty -= jj;
        const a = jj * cw + ii, b = a + 1, d = a + cw, e = d + 1;
        const wa = (1 - tx) * (1 - ty), wb = tx * (1 - ty), wd = (1 - tx) * ty, we = tx * ty;
        dx = dx * (1 - AIR_VADV) + AIR_VADV * (wa * vx[a] + wb * vx[b] + wd * vx[d] + we * vx[e]);
        dy = dy * (1 - AIR_VADV) + AIR_VADV * (wa * vy[a] + wb * vy[b] + wd * vy[d] + we * vy[e]);
        dh = dh * (1 - AIR_VADV) + AIR_VADV * (wa * hv[a] + wb * hv[b] + wd * hv[d] + we * hv[e]);
        // Druck wird mit der Strömung mitgetragen: starke Wellen laufen schneller (amplitudenabhängig)
        // (nicht über Wände hinweg: gesperrte Zellen tragen Mischwerte beider Seiten und würden Druck durch dünne Wände lecken)
        if (!(block[a] || block[b] || block[d] || block[e])) dp = dp * (1 - AIR_VADV * 0.4) + AIR_VADV * 0.4 * (wa * pv[a] + wb * pv[b] + wd * pv[d] + we * pv[e]);
      }
      if (x > 1 && x < cw - 2 && y > 1 && y < ch - 2) {
        const dwx = (Math.abs(vortArr[c + 1]) - Math.abs(vortArr[c - 1])) * 0.5;
        const dwy = (Math.abs(vortArr[c + cw]) - Math.abs(vortArr[c - cw])) * 0.5;
        const norm = Math.sqrt(dwx * dwx + dwy * dwy) + 0.001;
        const wv = vortArr[c];
        dx += (VORTICITY / 5) * airCfg.swirl * (dwy / norm) * wv;
        dy += (VORTICITY / 5) * airCfg.swirl * (-dwx / norm) * wv;
        dy -= Math.min(0.01, (hv[c] - AMBIENT) / 10000); // Boussinesq-Konvektion
      }
      if (block[c]) dh = hv[c];
      ovx[c] = Math.max(-MAX_P, Math.min(MAX_P, dx));
      ovy[c] = Math.max(-MAX_P, Math.min(MAX_P, dy));
      opv[c] = Math.max(MIN_P, Math.min(MAX_P, dp < 0 ? dp * 0.9 : dp)); // Unterdruck schwächer, absolutes Vakuum = −1 bar
      ohv[c] = dh + (AMBIENT - dh) * 0.0005;
      }
    }
    this.vx = ovx; this.ovx = vx; this.vy = ovy; this.ovy = vy;
    this.pres = opv; this.opv = pv; this.hv = ohv; this.ohv = hv;
  }

  step() {
    this.frame++;
    this.fissions = 0;
    const b = this.block; this.block = this.blockNext; this.blockNext = b; b.fill(0);
    const a = this.act; this.act = this.actNext; this.actNext = a; a.fill(0);
    this.solidCnt.fill(0);
    this.netStep();
    for (let k = 0; k < airCfg.substeps; k++) this.updateAir();
    this.gf.step(this);
    this.growStripes();
    this.statics();
    const { w, h, type } = this;
    const l2r = this.frame % 2 === 0;
    let count = 0;
    this.wakeByAir();
    const { act, actNext, kw, kh, solidCnt, chg, quiet, ccnt, life, wet, lat, temp, hv, ctype, cw, ch, powCnt, liqCnt } = this;
    for (let k = 0; k < act.length; k++) if (act[k]) {
      ccnt[k] = 0;
      // Pulver-/Flüssigkeitsanteil der Luftzellen dieses Chunks neu zählen (schlafende Chunks behalten ihre Werte)
      const kx = k % kw, ky = (k / kw) | 0, cy1 = Math.min(ch, ky * CPC + CPC), cx1 = Math.min(cw, kx * CPC + CPC);
      for (let cy = ky * CPC; cy < cy1; cy++) for (let cx = kx * CPC; cx < cx1; cx++) { powCnt[cy * cw + cx] = 0; liqCnt[cy * cw + cx] = 0; }
    }
    for (let y = h - 1; y >= 0; y--) {
      const krow = (y >> 4) * kw, crow = (y >> CSH) * cw;
      for (let xi = 0; xi < w; xi++) {
        const x = l2r ? xi : w - 1 - xi;
        const k = krow + (x >> 4);
        if (!act[k]) { // leerer Block: überspringen
          if (l2r) xi = Math.min(w, ((x >> 4) + 1) << 4) - 1; else xi = w - 1 - ((x >> 4) << 4);
          continue;
        }
        const i = y * w + x;
        const t = type[i];
        if (!t) continue;
        ccnt[k]++;
        const ci = crow + (x >> CSH);
        if (STATE[t] === S_SOLID) solidCnt[ci]++;
        else if (STATE[t] === S_POWDER || STATE[t] === S_LIQUID) {
          // nur aufliegende Körner/Tropfen zählen (fallende und schwebende Körner bremsen die Luft nicht → Verwirbelung bleibt stark)
          const bl = y + 1 < h ? type[i + w] : ID.WALL;
          if (bl && STATE[bl] !== S_GAS && STATE[bl] !== S_ENERGY) { if (STATE[t] === S_POWDER) powCnt[ci]++; else liqCnt[ci]++; }
        }
        // lebendig = verändert sich auch ohne Bewegung (Gas, Flüssigkeit, Reaktionen, Zähler, Temperaturgefälle) → Chunk bleibt wach
        if (!chg[k]) {
          let alive = ALIVE[t] === 1 || life[i] > 0 || wet[i] > 0 || lat[i] > 0;
          if (!alive && (t === PWDR || t === FRZN)) alive = ALIVE[ctype[i]] === 1;
          if (!alive) { const dT = temp[i] - hv[ci]; alive = dT > 1.5 || dT < -1.5; }
          if (!alive && STATE[t] === S_LIQUID) alive = this.liquidUnsettled(i, x, y, t); // noch nicht abgesunken/ausgeflossen → Chunk bleibt wach
          if (alive) chg[k] = 1;
        }
        if (t === ID.WALL) { this.blockNext[ci] = 1; continue; }
        if (t === CLNE || t === PIPE) { this.blockNext[ci] = 1; if (t === CLNE) this.cloneStep(i, x, y); else this.pipeStep(i, x, y); continue; }
        if (this.moved[i] === this.frame) continue;
        this.update(i, x, y, t);
        if (type[i] !== t) chg[k] = 1;
      }
    }
    this.updateEnergy();
    this.ewStep();
    // Chunk-Aktivität auswerten: veränderte Chunks wecken ihre Nachbarn, ruhige schlafen nach QUIET Schritten ein
    for (let ky = 0; ky < kh; ky++) for (let kx = 0; kx < kw; kx++) {
      const k = ky * kw + kx;
      if (chg[k]) {
        quiet[k] = 0;
        for (let yy = Math.max(0, ky - 1); yy <= Math.min(kh - 1, ky + 1); yy++) for (let xx = Math.max(0, kx - 1); xx <= Math.min(kw - 1, kx + 1); xx++) { actNext[yy * kw + xx] = 1; quiet[yy * kw + xx] = 0; }
      } else if (act[k]) { if (++quiet[k] < QUIET) actNext[k] = 1; }
      count += ccnt[k];
      if (!act[k]) { // schlafender Chunk: Luft-Sperrkarte der letzten Berechnung übernehmen
        const { block, blockNext, ch } = this;
        const cy1 = Math.min(ch, ky * CPC + CPC), cx1 = Math.min(cw, kx * CPC + CPC);
        for (let cy = ky * CPC; cy < cy1; cy++) for (let cx = kx * CPC; cx < cx1; cx++) blockNext[cy * cw + cx] = block[cy * cw + cx];
      }
    }
    chg.fill(0);
    this.count = count + this.en;
    // Feststoffe sind für Luft/Druck undurchlässig: überwiegend feste Luftzellen werden gesperrt
    const half = (CELL * CELL) >> 1;
    for (let c = 0; c < solidCnt.length; c++) if (solidCnt[c] >= half) this.blockNext[c] = 1;
  }

  /**
   * Hat eine Flüssigkeit noch etwas zu tun? Ja, wenn darunter Luft/Gas oder eine leichtere Flüssigkeit liegt (fällt/sinkt)
   * oder seitlich eine Zelle frei ist, unter der ebenfalls Platz ist (fließt ab). Gescheiterte Zufallsversuche (zähe
   * Flüssigkeit, Dichteunterschied) lösen sonst keine Änderung aus und der Chunk würde zu früh einschlafen.
   */
  liquidUnsettled(i: number, x: number, y: number, t: number) {
    const { w, h, type } = this;
    if (y + 1 >= h) return false;
    const b = type[i + w];
    if (!b || STATE[b] === S_GAS) return true;
    if (STATE[b] === S_LIQUID && b !== t && this.dens(i) > this.dens(i + w)) return true;
    for (let d = -1; d <= 1; d += 2) {
      const nx = x + d; if (nx < 0 || nx >= w) continue;
      const n = type[i + d], nb = type[i + d + w];
      if ((!n || STATE[n] === S_GAS) && (!nb || STATE[nb] === S_GAS)) return true;
    }
    return false;
  }

  randNeighbor(x: number, y: number) {
    const d = (rnd() * 8) | 0;
    const nx = x + RN_DX[d], ny = y + RN_DY[d];
    if (nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) return -1;
    return ny * this.w + nx;
  }

  /** Siedetemperatur (°C) beim lokalen Druck P (atm) – Clausius-Clapeyron, begrenzt durch den kritischen Punkt */
  /** Untere Schranke der Siedetemperatur von Stoff sid beim kleinsten Druck dieses Schritts (je Schritt zwischengespeichert) */
  private tbFloor(sid: number) {
    if (this.tbStamp[sid] !== this.frame) {
      let mn = 0; const pr = this.pres; for (let c = 0; c < pr.length; c++) if (pr[c] < mn) mn = pr[c];
      this.tbFloorP = Math.max(0.01, 1 + mn * P_ATM);
      this.tbStamp[sid] = this.frame; this.tbF[sid] = this.boilAt(sid, this.tbFloorP);
    }
    return this.tbF[sid];
  }
  private tbStamp = new Int32Array(E.length).fill(-1); private tbF = new Float64Array(E.length); private tbFloorP = 1;

  boilAt(sid: number, P: number) {
    const inv = 1 / TB[sid] - (R_GAS * Math.log(P)) / HVAP[sid];
    return (inv <= 1 / TCRIT[sid] ? TCRIT[sid] : 1 / inv) - 273.15;
  }

  /** Freie Nachbarzellen (leer oder Gas) – Platz für entstehenden Dampf */
  /** Freie Nachbarzelle (leer oder Gas, nicht hinter geschlossener E-Wand) für Gasabgabe, bevorzugt oben; −1 = vergraben */
  surfaceCell(x: number, y: number) {
    const w = this.w;
    const ok = (nx: number, ny: number) => {
      if (nx < 0 || ny < 0 || nx >= w || ny >= this.h) return false;
      const j = ny * w + nx, t = this.type[j];
      return (!t || STATE[t] === S_GAS) && !(this.ew[j] && !this.ewOpen[j]);
    };
    if (ok(x, y - 1)) return (y - 1) * w + x;
    const d = [[1, 0], [-1, 0], [0, 1], [1, -1], [-1, -1], [1, 1], [-1, 1]], o = (rnd() * 7) | 0;
    for (let k = 0; k < 7; k++) { const [dx, dy] = d[(k + o) % 7]; if (ok(x + dx, y + dy)) return (y + dy) * w + x + dx; }
    return -1;
  }

  /** Vergrabenes Gas steigt als Blasen durch Pulver/Flüssigkeit nach oben und tritt an der ersten freien Zelle darüber aus (feste Decke/E-Wand/Wand sperrt); −1 = eingeschlossen */
  bubbleCell(x: number, y: number) {
    const w = this.w;
    for (let ny = y - 1, n = 0; ny >= 0 && n < 80; ny--, n++) {
      const j = ny * w + x, t = this.type[j];
      if (this.ew[j] && !this.ewOpen[j]) return -1;
      if (!t || STATE[t] === S_GAS) return j;
      if (STATE[t] !== S_POWDER && STATE[t] !== S_LIQUID) return -1;
    }
    return -1;
  }

  freeAround(x: number, y: number) {
    let n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) { n++; continue; }
      const t = this.type[ny * this.w + nx];
      if (!t || STATE[t] === S_GAS) n++;
    }
    return n;
  }

  /** Setzt den Zustand inkl. Sonderfälle (Salzwasser, Stoffe ohne eigene Schmelze); liefert Zielstoff */
  finishPhase(i: number, sid: number, np: number, T: number) {
    const S = E[sid];
    if (sid === ID.SLTW && np === 2 && rnd() < 0.3) { this.setPhase(i, ID.SALT, 0, T); return -1; }
    if (sid === ID.SLTW && np === 2) sid = ID.WATR;
    const target = np >= 1 && S.meltsInto ? ID[S.meltsInto] : sid;
    if (target !== sid && np === 2 && E[target].boil !== undefined && T < E[target].boil!) np = 1;
    this.setPhase(i, target, np, T);
    return target;
  }

  /** Schmelzen/Erstarren nach Schmelzpunkt; Verdampfen/Kondensieren nach Dampfdruckkurve und verfügbarem Raum */
  phaseChange(i: number, t: number): boolean {
    const sid = this.sub(i);
    const S = E[sid];
    if (S.melt === undefined && S.boil === undefined) return false;
    const T = this.temp[i], p = PH[t];
    if (PYRO[sid] && p === 0) return false; // feste Brennstoffe verbrennen statt zu schmelzen oder zu sieden
    const x = i % this.w, y = (i / this.w) | 0, c = this.cell(x, y);
    if (S.boil !== undefined && (p === 2 || T > this.tbFloor(sid))) {
      const P = Math.max(0.01, 1 + this.pres[c] * P_ATM);
      const tb = this.boilAt(sid, P);
      if (p < 2 && T > tb) return this.evaporate(i, x, y, c, sid, T, tb);
      if (p === 2) return T < tb && T < TCRIT[sid] - 273.15 ? this.condense(i, c, sid, T, tb) : false;
    }
    if (S.melt !== undefined) {
      // Schmelzwärme: am Schmelzpunkt bleibt die Temperatur stehen, bis die Schmelzenthalpie aufgenommen (Schmelzen) bzw.
      // abgegeben (Erstarren) ist; erst dann wechselt der Zustand. `lat` zählt die bereits umgesetzte Energie (in K des Teilchens).
      const lat = this.lat;
      if (p === 0) {
        if (T > S.melt || lat[i] > 0) {
          const L = lat[i] + (T - S.melt);
          // Überschuss über die Schmelzenthalpie hinaus bleibt als Temperatur erhalten (Energieerhaltung)
          if (L >= FUS_MELT[sid]) { this.finishPhase(i, sid, 1, S.melt + Math.max(0.5, L - FUS_MELT[sid])); return true; }
          if (L > 0) { lat[i] = L; this.temp[i] = S.melt; } else { lat[i] = 0; this.temp[i] = S.melt + L; }
        }
      } else if (p === 1) {
        if (T < S.melt || lat[i] > 0) {
          const L = lat[i] + (S.melt - T);
          if (L >= FUS_FREEZE[sid]) { this.finishPhase(i, sid, 0, S.melt - Math.max(0.5, L - FUS_FREEZE[sid])); return true; }
          if (L > 0) { lat[i] = L; this.temp[i] = S.melt; } else { lat[i] = 0; this.temp[i] = S.melt - L; }
        }
      }
    }
    return false;
  }

  evaporate(i: number, x: number, y: number, c: number, sid: number, T: number, tb: number) {
    const vf = VF[sid];
    const fg = FIELDG[sid];
    // Feldgas braucht keinen freien Nachbarpixel (es verdrängt Luft über den Druck); Teilchengas braucht Platz
    const free = fg >= 0 ? 8 : this.freeAround(x, y);
    const need = Math.min(8, Math.max(1, Math.round(Math.log2(vf) / 2)));
    const rate = Math.min(1, (T - tb) / 15 + 0.03) * Math.min(1, free / need);
    if (free === 0 || rnd() > rate) return false;
    // Verdampfungsenthalpie wird der Umgebung entzogen
    const lat = HVAP[sid] * 0.4;
    const n = this.randNeighbor(x, y);
    if (n >= 0 && this.type[n] && this.type[n] !== ID.WALL && STATE[this.type[n]] !== S_GAS) this.temp[n] -= lat * 0.5;
    const Tg = Math.max(tb + 1, T - lat * 0.5);
    const target = this.finishPhase(i, sid, 2, Tg);
    // Volumenzunahme → Druckanstieg (in geschlossenen Räumen bis zur Dampfexplosion)
    this.pres[c] = Math.min(MAX_P, this.pres[c] + vf * EXPAND);
    if (target < 0) return true;
    // Gasfeld: das Flüssigkeitspixel wird zu viel Gasvolumen in der Zelle (Verdrängung über Druck und Ausdehnung des Felds)
    if (fg >= 0 && GAS_OF[this.type[i]] === fg) { this.type[i] = 0; this.gf.add(x, y, fg, volGas(sid), Tg); return true; }
    // zusätzliche Dampfteilchen verdrängen die Umgebung
    const extra = Math.min(free - 1, EXTRA[sid]);
    for (let k = 0; k < extra; k++) {
      const j = this.randNeighbor(x, y);
      if (j < 0 || this.type[j]) continue;
      this.setPhase(j, target, 2, Tg);
      const jx = j % this.w - x, jy = ((j / this.w) | 0) - y;
      this.pvx[j] = jx * 1.5; this.pvy[j] = jy * 1.5;
    }
    return true;
  }

  /**
   * Kondensation von Feldgas: Gasart `eid` (Menge m, Temperatur T) in der Zelle bei Pixel (px, py).
   * Unterhalb des druckabhängigen Siedepunkts entstehen Flüssigkeits- bzw. Feststoffpixel (Wärmeabgabe, Unterdruck);
   * ein Flüssigkeitspixel verbraucht 1 + EXTRA Gaseinheiten (Volumenfaktor wie beim Verdampfen). Liefert die verbrauchte Menge.
   */
  gasPhase(eid: number, px: number, py: number, T: number, m: number): number {
    const sid = SUBID[eid], S = E[sid];
    if (S.boil === undefined) return 0;
    const c = this.cell(px, py), P = Math.max(0.01, 1 + this.pres[c] * P_ATM), tb = this.boilAt(sid, P);
    if (!(T < tb && T < TCRIT[sid] - 273.15)) return 0;
    const per = volGas(sid);
    // Gas wird stetig entnommen; das Flüssigkeitspixel entsteht zufällig mit passender Häufigkeit (im Mittel masseerhaltend)
    const dm = Math.min(m, m * Math.min(1, (tb - T) / 10 + 0.02) * 0.5), nLiq = dm / per;
    let k = Math.floor(nLiq); if (rnd() < nLiq - k) k++;
    const free: number[] = [];
    for (let q = 0; q < 4; q++) {
      const x = px + (q & 1), y = py + (q >> 1);
      if (x >= this.w || y >= this.h) continue;
      const j = y * this.w + x;
      if (!this.type[j] && !(this.ew[j] && !this.ewOpen[j])) free.push(j);
    }
    if (!free.length) return 0;
    const lat = HVAP[sid] * 0.4;
    for (let a = 0; a < k && free.length; a++) {
      const j = free.splice((rnd() * free.length) | 0, 1)[0];
      this.hv[c] += lat * 0.2; // Kondensationswärme geht an die Luft – kein Unterdruck
      this.setPhase(j, sid, S.melt !== undefined && T < S.melt - 1 ? 0 : 1, Math.min(tb - 0.5, T + lat * 0.5));
    }
    return dm;
  }

  condense(i: number, c: number, sid: number, T: number, tb: number) {
    if (rnd() > Math.min(1, (tb - T) / 10 + 0.02) * 0.5) return false;
    const lat = HVAP[sid] * 0.4, ext = EXTRA[sid];
    // Volumenabnahme → Unterdruck; Kondensationswärme geht an die Luft
    this.hv[c] += lat * 0.2; // Kondensationswärme geht an die Luft; Gas erzeugt beim Kondensieren keinen Unterdruck
    if (rnd() < 1 / (1 + ext)) {
      const S = E[sid];
      this.finishPhase(i, sid, S.melt !== undefined && T < S.melt - 1 ? 0 : 1, Math.min(tb - 0.5, T + lat * 0.5));
    } else this.type[i] = 0;
    return true;
  }

  update(i: number, x: number, y: number, t: number) {
    const { type, temp, life } = this;

    // Rauch und CO₂ leben im Konzentrationsfeld: jedes entstehende Gaspixel geht als Menge 1 in seine Zelle über
    // (reaktive Gase bleiben Pixel, solange Flamme, Funke, Lava … daneben ist oder sie selbst zündheiß sind)
    const gsp = GAS_OF[t];
    if (gsp >= 0 && !(GAS_SPECIES[gsp].rx && (temp[i] > GAS_SPECIES[gsp].burn || this.gf.reactorAt(this, x, y)))) { this.gf.add(x, y, gsp, 1, temp[i]); type[i] = 0; return; }

    if (t === SPRK) {
      if (--life[i] <= 0) { type[i] = this.ctype[i] || ID.METL; this.ctype[i] = type[i] === SWCH ? 1 : 0; life[i] = 6; this.volt[i] = 0; }
      else this.spark(i, x, y);
      return;
    }
    if (t === INST || t === TSNS || t === PSNS || t === LSNS) { this.logicStep(i, x, y, t); return; }
    if (DEVICE[t]) { this.deviceStep(i, x, y, t); return; }
    const e = E[t];
    const S = E[this.sub(i)];
    // Radioaktiver Zerfall: spontane Neutronenemission + Zerfallswärme
    if (S.decay) {
      const decayP = S.key === 'PLUT' ? S.decay * Math.max(0, Math.min(20, (this.pres[this.cell(x, y)] - 30) / 15)) : S.decay;
      if (decayP && rnd() < decayP) {
        if (S.key === 'RADN') { this.setPhase(i, ID.POLO, 0); this.emit(x, y, PROT, 3); return; }
        this.emit(x, y, NEUT, 3.5);
        if (S.key === 'POLO' && rnd() < 0.1) { this.change(i, 'LEAD'); return; }
      }
    }
    if (S.selfHeat) temp[i] += S.selfHeat;
    if (t === ID.NEON && life[i] > 0) life[i]--;
    if (e.life) {
      if (--life[i] <= 0) {
        if (t === ID.FIRE) this.burnOut(i);
        else if (t === DSTG && rnd() < 0.35) { const ct = this.ctype[i]; this.place(i, PWDR, temp[i]); this.ctype[i] = ct; }
        else type[i] = 0;
        return;
      }
    } else if ((S.conductor || S.semiconductor !== undefined) && life[i] > 0) life[i]--;

    const c = this.cell(x, y);
    const ph = PHYS[t];
    const st = STATE[t];
    const sid0 = this.sub(i), ki = KF[sid0 * 3 + PH[t]];

    // Wärmeleitung zwischen Teilchen (Fourier, mit echten Leitwerten)
    const n = this.randNeighbor(x, y);
    if (n >= 0 && type[n] && type[n] !== ID.WALL && t !== ID.WALL) {
      // Beide Teilchen nähern sich der Mischtemperatur (Energieerhaltung: Σ C·T bleibt konstant);
      // Stoffe mit großer Wärmekapazität ändern ihre Temperatur langsamer
      const ci = CV[sid0 * 3 + PH[t]], cn = this.cv(n), f = Math.min(ki, this.kf(n));
      const teq = (ci * temp[i] + cn * temp[n]) / (ci + cn);
      temp[i] += (teq - temp[i]) * f; temp[n] += (teq - temp[n]) * f;
    }
    // Wärmeaustausch mit der Umgebungsluft
    // Nur Oberflächenteilchen (Nachbar ist Luft) geben Wärme an die Luft ab – das Innere bleibt lange heiß
    if (st === S_GAS || (n >= 0 && (!type[n] || STATE[type[n]] === S_GAS))) {
      const f = st === S_GAS ? 0.05 : ki * 0.06;
      const d = (temp[i] - this.hv[c]) * f;
      // Große Wärmekapazität = träge Temperaturänderung des Teilchens (Gase und Luftseite unverändert)
      const slow = st === S_GAS ? 1 : 1 / Math.min(4, Math.max(0.25, this.cv(i)));
      temp[i] -= d * 0.5 * slow; this.hv[c] += d * 0.5;
    }

    if (st === S_POWDER && COH[this.sub(i)] > 0) this.wetStep(i, n);

    if (this.phaseChange(i, t)) return;

    if (st === S_SOLID && this.dmg[i]) {
      if (this.dmg[i] >= 255) { this.breakPixel(i, x, y, 1.2); return; } // Rissfront: Nachbar ist gebrochen und hat Schaden hinterlassen
      if (BREAK_CLS[this.sub(i)] && (this.frame & 7) === 0) this.dmg[i]--; // zähes/faseriges Material erholt sich langsam
    }
    const pr = st === S_SOLID ? this.load(x, y) : Math.abs(this.pres[c]);
    if (pr > MIN_STRENGTH) { // kleinste Materialfestigkeit überhaupt: darunter kann nichts brechen → strength() gar nicht erst berechnen
      if (st === S_SOLID && !S.tool) {
        // Schadensmodell: Belastung gegen die (je Pixel streuende) Festigkeit; Schaden sammelt sich, bei 255 bricht das Pixel
        const sid = this.sub(i), S0 = STR_T[sid] * (0.8 + 0.4 * (this.shade[i] / 255));
        const r = pr / S0;
        if (r > 1 && S.explosive) { this.ignite(i, x, y); return; }
        if (r > 0.6) {
          const cls = BREAK_CLS[sid];
          const inc = DMG_RATE[cls] * (r - 0.6);
          if (cls === 1) temp[i] += inc * 0.04; // zähes Metall: Verformungsarbeit wird Wärme
          this.dmg[i] = Math.min(255, this.dmg[i] + inc + (r > 0.6 && this.dmg[i] === 0 ? 1 : 0));
          this.chg[this.chk(i)] = 1;
          if (this.dmg[i] >= 255) { this.breakPixel(i, x, y, r); return; }
        }
      } else if (e.breaks && pr > this.strength(i)) {
        if (S.explosive) { this.ignite(i, x, y); return; }
        this.shatter(i, x, y, pr > this.strength(i) * 3); return;
      }
    }

    if (S.flammable && temp[i] > (S.burnTemp ?? 400)) { this.ignite(i, x, y); return; }
    if (LIFEK[t]) { this.lifeStep(i, x, y, t); if (type[i] !== t) return; }
    if (t === ID.FIRE && this.gf.active && this.gf.at(GAS_CO2, x, y) > 0.4 && rnd() < 0.2) { this.gf.take(GAS_CO2, x, y, 0.1); type[i] = 0; return; } // CO₂ erstickt Flammen
    if (t === ID.PLNT && this.gf.active && rnd() < 0.01 && this.gf.at(GAS_CO2, x, y) > 0.3) { // Photosynthese
      this.gf.take(GAS_CO2, x, y, 0.5);
      const m = this.randNeighbor(x, y);
      if (m >= 0 && !type[m]) this.place(m, ID.OXYG, temp[i]);
    }
    if (t === ID.FIRE) {
      // Flammen breiten sich aus: heißes Feuer erzeugt neue Flammen in freien Nachbarzellen
      // Flamme = heißes, reagierendes Gas: gibt Wärme an Nachbarn ab, Brennstoff entzündet sich erst an seiner Zündtemperatur
      const m = this.randNeighbor(x, y);
      if (m >= 0 && type[m] && type[m] !== ID.WALL) { const d = (temp[i] - temp[m]) * 0.25; temp[m] += d; temp[i] -= d * 0.3; }
      // Flackern: seitliches Zucken, Zungen steigen unregelmäßig auf
      this.pvx[i] += (rnd() - 0.5) * 0.07;
      this.pvy[i] -= rnd() * 0.05;
      // Ruß: Flammen blasen Rauch ins Konzentrationsfeld – Brennstoff-Flammen (Holz, Öl, Kohle …) deutlich mehr als Gasflammen
      // Flammengas ins Feld: die Flamme ist eine heiße, dichte Gaswolke, die sich selbst ausbreitet und umliegendes Material aufheizt
      if (this.gf.gw && rnd() < 0.6 && this.gf.at(GAS_FLAM, x, y) < 5) this.gf.add(x, y - 1, GAS_FLAM, this.ctype[i] ? 0.5 : 0.35, Math.max(700, temp[i]));
      if (this.gf.gw && rnd() < (this.ctype[i] ? 0.16 : 0.07) && this.gf.at(GAS_SMKE, x, y) < 7) this.gf.add(x, y - 1, GAS_SMKE, this.ctype[i] ? 1.1 : 0.7, Math.max(250, temp[i] * 0.5));
    }
    if (n >= 0 && this.react(i, x, y, t, n)) return;
    if (SYM_OF[t] && st !== S_GAS && this.gf.active && this.fieldReact(i, x, y, t)) return;

    if (st === S_SOLID) return;

    if (st === S_GAS) {
      // Auftrieb proportional zum Dichteunterschied (heißes Gas ist leichter, ideales Gasgesetz)
      const air = this.airDens(i);
      const buoy = Math.max(-1, Math.min(1, (air - this.dens(i)) / air));
      this.pvy[i] -= buoy * 0.08; // gilt auch für Flammen: sie steigen nur durch Auftrieb
      if (t === ID.FIRE) temp[i] -= (temp[i] - this.hv[c]) * 0.035; // Strahlungsabkühlung – Flammenspitzen glühen dunkelrot aus
      // Verdünnung: vereinzelter Rauch löst sich in der Luft auf
      if (t === ID.SMKE && rnd() < 0.02 && this.conc(x, y) < 0.15) { type[i] = 0; return; }
    }

    // Aufliegende Körner (darunter etwas Festes) liegen im Windschatten des Haufens: Wind wird knapp darüber gemessen,
    // und sie lösen sich erst über der Windschwelle (Bagnold: u_t ∝ √(ρ_Korn), feuchte Körner haften) – dann hüpfen sie (Saltation)
    let supported = false;
    if (airCfg.entrain && st === S_POWDER) { const bl = y + 1 < this.h ? type[i + this.w] : ID.WALL; supported = !!bl && STATE[bl] !== S_GAS && STATE[bl] !== S_ENERGY; }
    const wy = supported && airCfg.aboveWind ? y - CELL : y;
    this.sample2(this.vx, this.vy, x, wy);
    const ax = this.sax, ay = this.say;
    // Luftwiderstand: jedes Teilchen wird zur Windrichtung seiner Luftzelle gezogen – leichte Stoffe stark, schwere kaum
    const dn = this.dens(i);
    const couple = st === S_GAS ? 0.6 : Math.max(airCfg.pullMin, Math.min(airCfg.pullMax, (ph.adv * 60 / Math.sqrt(dn)) * AD[t]));
    let cpl = couple, lift = 0;
    if (supported) {
      const wsp = Math.hypot(ax, ay) * 3, thr = airCfg.entrainThr * Math.sqrt(dn / 1600) / AD_SQRT[t] * (1 + 3 * COH[this.sub(i)] * Math.min(1, this.wet[i] / 100));
      // unter der Schwelle haftet das Korn (nur schwache Mitnahme), darüber nimmt der Wind es voll mit und hebt es ab
      if (wsp < thr) cpl = couple * airCfg.stick;
      else { const ex = Math.min(1, (wsp - thr) / thr); cpl = couple * (airCfg.stick + (1 - airCfg.stick) * Math.min(1, ex * 1.5)); lift = airCfg.lift * ex * rnd(); }
    }
    let pvx = this.pvx[i] * ph.loss + (ax * 3 - this.pvx[i]) * cpl;
    let pvy = this.pvy[i] * ph.loss + (ay * 3 - this.pvy[i]) * cpl + ph.grav - lift;
    if (st === S_POWDER || st === S_LIQUID) {
      // Druckgefälle schiebt Materie (F = −∇p / ρ): leichter Druck bewegt sanft, starker reißt mit
      const gx = this.sample(this.pres, x - CELL, y) - this.sample(this.pres, x + CELL, y);
      const gy = this.sample(this.pres, x, y - CELL) - this.sample(this.pres, x, y + CELL);
      const k = 900 / dn;
      pvx += gx * k; pvy += gy * k;
    }
    // Höchstgeschwindigkeit (Endgeschwindigkeit) je Zustand
    const vmax = st === S_GAS ? 6 : 9, vm = Math.hypot(pvx, pvy);
    if (vm > vmax) { pvx *= vmax / vm; pvy *= vmax / vm; }
    this.pvx[i] = pvx; this.pvy[i] = pvy;
    // Ein aufliegendes Teilchen (darunter Pulver, Flüssigkeit oder Feststoff) fällt nicht: seine Gewichtsbeschleunigung
    // darf die Luft nicht dauerhaft nach unten schieben – sonst entsteht unter jedem Haufen ein seitlicher Wind,
    // der ihn auseinanderbläst (Schüttwinkel wäre unerreichbar).
    const rel = airCfg.relative && st !== S_GAS;
    const below = st !== S_GAS && i + this.w < type.length ? type[i + this.w] : 0;
    const rest = below !== 0 && STATE[below] !== S_GAS && STATE[below] !== S_ENERGY;
    // Schleppkraft auf die Luft hängt von der RELATIVEN Geschwindigkeit ab (Korn gegen Wind): ein Korn, das mit dem Wind
    // treibt, schiebt ihn nicht weiter an. Mit der absoluten Geschwindigkeit (früher) addierten bis zu 16 Körner pro
    // Luftzelle mehr, als der Wind abbaut → Rückkopplung, aus Rauschen wird ein Sturm. Gase bleiben wie bisher.
    const relx = rel ? pvx - ax * 3 : pvx;
    const rely = (rest ? Math.min(pvy, 0) : pvy) - (rel ? ay * 3 : 0);
    const dg = ph.drag * (st === S_GAS ? airCfg.gasGain : airCfg.gain);
    this.vx[c] = this.vx[c] * ph.airLoss + dg * relx;
    this.vy[c] = this.vy[c] * ph.airLoss + dg * rely;

    if (this.moveVel(i, x, y)) return;
    this.move(i, x, y, st, t);
  }

  private wnx = 0; private wny = 0;
  /** Oberflächennormale um die Zelle (cx, cy): zeigt von den Feststoff-Nachbarn (Radius 2, näher = stärker) weg ins Freie; Weltrand zählt als Wand. false, wenn keine Richtung erkennbar ist */
  private wallNormal(cx: number, cy: number): boolean {
    const { w, h, type } = this;
    let gx = 0, gy = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      if (!dx && !dy) continue;
      const x = cx + dx, y = cy + dy;
      if (x < 0 || y < 0 || x >= w || y >= h || STATE[type[y * w + x]] === S_SOLID) { const k = 1 / (dx * dx + dy * dy); gx -= dx * k; gy -= dy * k; }
    }
    const m = Math.hypot(gx, gy);
    if (m < 0.2) return false;
    this.wnx = gx / m; this.wny = gy / m; return true;
  }

  /** Schräger Stoß auf eine feste Fläche (Rückprall nach Einfallswinkel = Ausfallswinkel): die Komponente quer zur Fläche wird mit einem Rückprallfaktor
   *  (Gas stark, Pulver mittel, Flüssigkeit kaum) umgekehrt, die Komponente entlang der Fläche bleibt – bei flachem (streifendem) Einfall fast ungebremst,
   *  bei senkrechtem Einfall stärker durch Reibung gebremst. Langsame Berührungen (Teilchen liegt auf) laufen weiter über die einfache Regel.
   *  true = Stoß behandelt */
  private bounceOff(cur: number, cx: number, cy: number, nx: number, ny: number, sc: number): boolean {
    const vx = this.pvx[cur], vy = this.pvy[cur], sp2 = vx * vx + vy * vy;
    if (sp2 < 1.44) return false;
    if (!this.wallNormal(cx, cy)) { this.wnx = -Math.sign(nx - cx); this.wny = -Math.sign(ny - cy); const m = Math.hypot(this.wnx, this.wny); if (!m) return false; this.wnx /= m; this.wny /= m; }
    const nxn = this.wnx, nyn = this.wny, vn = vx * nxn + vy * nyn;
    if (vn >= 0) return false; // bewegt sich schon von der Fläche weg
    const sp = Math.sqrt(sp2), e0 = sc === S_GAS ? 0.55 : sc === S_LIQUID ? 0.12 : 0.28, mu = sc === S_GAS ? 0.03 : sc === S_LIQUID ? 0.1 : 0.3;
    const e = e0 * Math.min(1, -vn / 3), kt = 1 - mu * (-vn / sp);
    this.pvx[cur] = (vx - vn * nxn) * kt - e * vn * nxn;
    this.pvy[cur] = (vy - vn * nyn) * kt - e * vn * nyn;
    return true;
  }

  moveVel(i: number, x: number, y: number): boolean {
    const vx = this.pvx[i], vy = this.pvy[i];
    const len = Math.max(Math.abs(vx), Math.abs(vy));
    if (len < 0.05) return false;
    const steps = Math.max(1, Math.min(10, Math.ceil(len)));
    const sx = vx / steps, sy = vy / steps;
    let fx = x + rnd(), fy = y + rnd(), cx = x, cy = y, cur = i, moved = false;
    for (let s = 0; s < steps; s++) {
      fx += sx; fy += sy;
      const nx = Math.floor(fx), ny = Math.floor(fy);
      if (nx === cx && ny === cy) continue;
      if (nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) { this.type[cur] = 0; return true; }
      const j = ny * this.w + nx;
      if (!this.canMove(cur, j, Math.sign(ny - cy))) {
        const tj = this.type[j], sj = STATE[tj], sc = STATE[this.type[cur]];
        if (sc !== S_GAS && tj && (sj === S_POWDER || sj === S_LIQUID)) {
          // Impulserhaltung: Stoß überträgt Impuls (massengewichtet) auf das getroffene Teilchen → Haufen rutscht gemeinsam
          const ma = this.dens(cur), mb = this.dens(j), f = ma / (ma + mb);
          this.pvx[j] += this.pvx[cur] * f; this.pvy[j] += this.pvy[cur] * f;
          this.pvx[cur] *= 1 - f; this.pvy[cur] *= 1 - f;
        } else if (sc !== S_GAS && sj === S_SOLID && tj !== ID.WALL) {
          // Aufprall: Staudruck ρ·v² gegen Materialfestigkeit
          // Nur echte Geschosse (deutlich schneller als Fallgeschwindigkeit) können Feststoffe brechen
          const v2 = this.pvx[cur] ** 2 + this.pvy[cur] ** 2;
          const impact = v2 > 64 ? this.dens(cur) * v2 / 100000 : 0;
          if (impact > this.strength(j)) { const sid = this.sub(j), T = this.temp[j]; this.place(j, PWDR, T); this.ctype[j] = sid; this.pvx[j] = this.pvx[cur] * 0.5; this.pvy[j] = this.pvy[cur] * 0.5; }
          if (!this.bounceOff(cur, cx, cy, nx, ny, sc)) {
            if (ny !== cy) this.pvy[cur] *= -0.2;
            if (nx !== cx) this.pvx[cur] *= -0.3;
          }
        } else {
          if (!(sj === S_SOLID && this.bounceOff(cur, cx, cy, nx, ny, sc))) {
            if (ny !== cy) this.pvy[cur] *= sc === S_GAS ? -0.5 : 0;
            if (nx !== cx) this.pvx[cur] *= -0.4;
          }
        }
        break;
      }
      this.swap(cur, j); cur = j; cx = nx; cy = ny; moved = true;
    }
    return moved;
  }

  /** Sendet ein Neutron/Proton in eine freie Nachbarzelle (zufällige Richtung) */
  /** Strahlungsteilchen leben in eigener Ebene mit Gleitkomma-Position – sie fliegen sichtbar DURCH Materie */
  spawnE(t: number, x: number, y: number, vx: number, vy: number) {
    if (this.en >= EMAX) return;
    const k = this.en++;
    this.et[k] = t; this.ex[k] = x + 0.5; this.ey[k] = y + 0.5; this.evx[k] = vx; this.evy[k] = vy;
    this.elife[k] = Math.round((E[t].life ?? 300) * (0.6 + rnd() * 0.8));
  }

  emit(x: number, y: number, t: number, speed: number) {
    const a = rnd() * Math.PI * 2;
    this.spawnE(t, x, y, Math.cos(a) * speed, Math.sin(a) * speed);
  }

  /** Neutron durchquert Zelle j: 0 = kein Stoß, -1 = eingefangen/Spaltung, >0 = gestreut mit neuer Geschwindigkeit.
   *  Trefferwahrscheinlichkeit ~ Kerndichte × Wirkungsquerschnitt; langsame (thermische) Neutronen treffen öfter. */
  nCollide(j: number, sp: number): number {
    const S = E[this.sub(j)], temp = this.temp;
    const thermal = sp < 1.5;
    let sigma = S.fissile ? 0.1 : S.absorber && S.absorber > 0.3 ? S.absorber * 0.4 : S.moderator ? 0.2
      : Math.min(0.3, 0.02 * RHO[this.sub(j) * 3 + PH[this.type[j]]] / 1000);
    if (thermal) sigma = Math.min(0.9, sigma * 2);
    // Kompression erhöht die Kerndichte → mehr Reaktionen (Implosionsprinzip)
    if (S.fissile) { const x = j % this.w, y = (j / this.w) | 0; sigma = Math.min(0.95, sigma * (1 + Math.max(0, this.pres[this.cell(x, y)]) / 40)); }
    if (rnd() >= sigma) return 0;
    if (S.fissile && rnd() < (thermal ? S.fissile : S.fissile * 0.35)) { if (this.fissions++ < 400) this.fission(j); return -1; }
    if (S.absorber && rnd() < S.absorber) { temp[j] += 8; return -1; }
    if (S.key === 'THOR' && rnd() < 0.08) { this.change(j, 'URAN'); return -1; } // Brutreaktion Th-232 → U-233
    if (S.key === 'WATR' && rnd() < 0.03) { temp[j] += 5; return -1; }
    if (!S.moderator && rnd() < 0.01) { temp[j] += 3; return -1; } // Strahlungseinfang (n,γ)
    const ns = Math.max(0.6, sp * (1 - (S.moderator ?? 0.04)));
    temp[j] += (sp - ns) * 3;
    return ns;
  }

  /** Kernspaltung: 2–3 schnelle Neutronen, ~200 MeV als Wärme und Druck, Brennstoff wird zu Spaltprodukten */
  fission(j: number) {
    const x = j % this.w, y = (j / this.w) | 0;
    const n = rnd() < 0.45 ? 3 : 2;
    for (let k = 0; k < n; k++) this.emit(x, y, NEUT, 3 + rnd() * 1.5);
    if (rnd() < 0.5) this.emit(x, y, PHOT, 6); // prompte γ-Strahlung
    this.temp[j] += FISSION_T;
    for (let k = 0; k < 4; k++) { const m = this.randNeighbor(x, y); if (m >= 0 && this.type[m] && this.type[m] !== ID.WALL) this.temp[m] += FISSION_T * 0.3; }
    this.hv[this.cell(x, y)] += 200;
    this.blast(x, y, FISSION_P); // ≈ 64× chemische Wirkung je Pixel
    if (rnd() < 0.08) this.change(j, 'NWAS');
  }

  updateEnergy() {
    let k = 0;
    while (k < this.en) {
      if (this.stepE(k)) { const ex = this.ex[k] | 0, ey = this.ey[k] | 0; if (ex >= 0 && ey >= 0 && ex < this.w && ey < this.h) this.chg[(ey >> 4) * this.kw + (ex >> 4)] = 1; k++; }
      else { const l = --this.en; this.et[k] = this.et[l]; this.ex[k] = this.ex[l]; this.ey[k] = this.ey[l]; this.evx[k] = this.evx[l]; this.evy[k] = this.evy[l]; this.elife[k] = this.elife[l]; }
    }
  }

  /** Bewegung und Stöße eines Strahlungsteilchens; false = verschwunden */
  stepE(k: number): boolean {
    const { w, h, type, temp } = this;
    if (--this.elife[k] <= 0) return false;
    let t = this.et[k];
    if (t === NEUT && rnd() < 0.0015) { t = this.et[k] = PROT; this.elife[k] = E[PROT].life!; } // β⁻-Zerfall
    let vx = this.evx[k], vy = this.evy[k], fx = this.ex[k], fy = this.ey[k];
    let sp = Math.hypot(vx, vy) || 0.01;
    const steps = Math.max(1, Math.ceil(sp));
    const dl = sp / steps;
    let alive = true;
    for (let s = 0; s < steps && alive; s++) {
      fx += (vx / sp) * dl; fy += (vy / sp) * dl;
      const nx = Math.floor(fx), ny = Math.floor(fy);
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) return false;
      const j = ny * w + nx, tj = type[j];
      if (this.ew[j] && !this.ewOpen[j]) return false;
      if (tj === CLNE) { if (!this.ctype[j]) { this.ctype[j] = t; this.thr[j] = AMBIENT; } return false; }
      if (tj === PIPE) return false;
      if (tj === LSNS && t === PHOT) { this.ctype[j] = 1; return false; }
      if (tj === SOLR && t === PHOT) { this.thr[j] += 1; return false; }
      if ((tj === LASR || tj === LAMP) && t === PHOT && this.elife[k] > E[PHOT].life! - 3) continue;
      if (!tj || STATE[tj] === S_GAS) {
        if (t === NEUT && tj === ID.HYDR && rnd() < 0.03) { this.change(j, 'DEUT'); return false; }
        if (t === PROT && tj) { vx *= 0.97; vy *= 0.97; temp[j] += 3; }
        continue;
      }
      if (tj === ID.WALL) return false;
      if (t === ELEC) {
        const ej = E[this.sub(j)];
        const semi = ej.semiconductor !== undefined && temp[j] > ej.semiconductor;
        if (ej.conductor || semi) { if (tj !== SPRK && this.life[j] === 0 && rnd() < 0.3) this.sparkAt(j, 40); continue; }
        temp[j] += sp * 10; return false; // Isolator stoppt Elektron
      }
      if (t === PHOT) {
        if (TRANSPARENT.has(tj)) { if (rnd() < 0.01) { temp[j] += 5; return false; } continue; }
        temp[j] += 40;
        if (E[this.sub(j)].flammable && rnd() < 0.05) this.ignite(j, nx, ny);
        return false;
      }
      if (t === NEUT) {
        const res = this.nCollide(j, sp);
        if (res < 0) return false;
        if (res > 0) { const ang = rnd() * Math.PI * 2; sp = res; vx = Math.cos(ang) * sp; vy = Math.sin(ang) * sp; alive = s < steps; break; }
        continue;
      }
      // Proton: ionisiert, wird stark abgebremst (Bragg-Peak)
      temp[j] += sp * 25; vx *= 0.4; vy *= 0.4;
      if (Math.hypot(vx, vy) < 0.4) return false;
      sp = Math.hypot(vx, vy);
    }
    this.ex[k] = fx; this.ey[k] = fy; this.evx[k] = vx; this.evy[k] = vy;
    return true;
  }

  react(i: number, x: number, y: number, t: number, n: number): boolean {
    const { type, temp } = this;
    const tn = type[n];
    if (!tn) return false;
    const nx = n % this.w, ny = (n / this.w) | 0;
    const wr = WRX[t];
    if (wr && (tn === ID.WATR || tn === ID.SLTW) && this.waterReact(i, x, y, t, n, nx, ny, wr)) return true;
    switch (t) {
      case ID.FIRE: {
        const Sn = E[this.sub(n)];
        if (tn === ID.OXYG || tn === ID.LOXY) { this.place(n, ID.FIRE, 1100); this.life[i] += 10; this.temp[i] += 100; return false; }
        if (tn === ID.CO2 && rnd() < 0.3) { type[i] = 0; return true; }
        if (Sn.flammable && rnd() < Math.min(1, Sn.flammable * 2.5) && !(Sn.explosive && Sn.burnTemp! > 800)) { this.ignite(n, nx, ny); return false; }
        if ((tn === ID.WATR || tn === ID.SLTW) && rnd() < 0.5) { type[i] = 0; return true; }
        return false;
      }
      case ID.WATR: case ID.SLTW:
        if (tn === ID.LAVA) { this.setPhase(i, ID.WATR, 2, 150); this.place(n, PWDR, 600); this.ctype[n] = ID.BASL; this.addPressure(x, y, 0.3); return true; } // Lava erstarrt am Wasser zu Basaltschutt (Pulver), nicht zu einem festen Block
        return false;
      case ID.SALT:
        if (tn === ID.WATR && rnd() < 0.05) { this.change(n, 'SLTW'); type[i] = 0; return true; }
        return false;
      case ID.ACID:
        if (tn !== ID.ACID && tn !== ID.WALL && tn !== ID.GLAS && tn !== CLNE && tn !== PIPE && STATE[tn] !== S_GAS && rnd() < 0.08) {
          type[n] = 0; temp[i] += 15;
          if (rnd() < 0.3) { type[i] = 0; return true; }
        }
        return false;
      case ID.PLNT:
        if (tn === ID.CO2 && rnd() < 0.01) this.change(n, 'OXYG'); // Photosynthese
        return false;
      case ID.LAVA: case MELT:
        if (E[this.sub(n)].flammable && rnd() < 0.2) this.ignite(n, nx, ny);
        return false;
      case ID.SODM: case ID.LITH:
        if (t === ID.SODM && tn === ID.CHLR && rnd() < 0.2) { this.change(i, 'SALT'); type[n] = 0; temp[i] += 400; return true; }
        return false;
      case ID.DEUT:
        // Kernfusion D + D → He + n bei Plasmatemperatur
        if (tn === ID.DEUT && temp[i] > 3000 && rnd() < 0.05) {
          this.change(i, 'HELI'); type[n] = 0; temp[i] += 3000; this.emit(x, y, NEUT, 4); this.addPressure(x, y, 40); return true;
        }
        return false;
      case ID.CAUS:
        // Neutralisation: NaOH + Säure → Salzwasser + Wärme
        if (tn === ID.ACID && rnd() < 0.2) { this.change(i, 'SLTW'); this.change(n, 'SLTW'); temp[i] += 60; temp[n] += 60; return true; }
        return false;
      case ID.CMNT:
        if ((tn === ID.WATR || tn === ID.SLTW) && rnd() < 0.02) { type[n] = 0; this.change(i, 'CNCR'); temp[i] += 15; return true; } // Hydratation
        return false;
      case IRNP:
        if ((tn === ID.WATR || tn === ID.SLTW) && rnd() < 0.003) { this.change(i, 'RUST'); return true; }
        return false;
      case ID.BTRY:
        if (E[tn].semiconductor !== undefined && this.temp[n] > E[tn].semiconductor && this.life[n] === 0) this.sparkAt(n, V_BAT); // Leiter speist das Netz direkt
        return false;
    }
    return SYM_OF[t] && SYM_OF[tn] ? this.valenceReact(i, x, y, t, n, tn) : false;
  }

  /** Alkali-/Erdalkalimetall im Wasser: Metall → Hydroxid, ein Teil des Wassers → Wasserstoff, Reaktionswärme erhitzt das Wasser (Dampf), je nach Metall
   *  entzündet sich der Wasserstoff (K) oder es kommt zur Explosion (Rb, Cs) */
  waterReact(i: number, x: number, y: number, t: number, n: number, nx: number, ny: number, wr: WaterRx): boolean {
    const { temp } = this;
    if (Math.max(temp[i], temp[n]) < wr.minT || rnd() > wr.rate * 2.5) return false; // je Bild wird nur ein zufälliger der 8 Nachbarn geprüft
    this.place(i, wr.alkali ? ID.CAUS : ID.OXID, 90);
    if (!wr.alkali) this.ctype[i] = t;
    this.moved[i] = this.frame;
    const h2 = rnd() < 0.5;
    if (h2) { this.place(n, ID.HYDR, temp[n] + wr.dT); this.moved[n] = this.frame; } else temp[n] += wr.dT;
    this.hv[this.cell(x, y)] += wr.dT * 0.05;
    this.addPressure(x, y, 0.15 + wr.blast * 0.3);
    if (h2 && rnd() < wr.ignite) this.ignite(n, nx, ny);
    if (wr.blast >= 1 && rnd() < wr.blast / 12) { this.blast(x, y, wr.blast * 1.5); this.place(n, ID.FIRE, 1500); }
    return true;
  }

  /** Valenzmodell (valence.ts): zwei Elemente verbinden sich ab ihrer Zündtemperatur, die Reaktionswärme heizt das Produkt */
  valenceReact(i: number, x: number, y: number, t: number, n: number, tn: number): boolean {
    const r = vreact(t, tn);
    if (!r) return false;
    const T = (this.temp[i] + this.temp[n]) * 0.5;
    // Kontakt mit Sauerstoff-Pixeln: Alkali-/Erdalkalimetalle laufen unter ihrer Zündtemperatur nur langsam an
    const ar = tn === ID.OXYG ? ARX[t] : t === ID.OXYG ? ARX[tn] : undefined;
    if (ar ? rnd() >= (T >= ar.ignitC ? (ar.ignitC <= 0 ? 0.5 : 0.25) : ar.room) : T < r.tact || rnd() > r.rate * 0.25 * Math.min(1, 0.1 + (T - r.tact) / 120)) return false;
    if (r.minP && 1 + this.pres[this.cell(x, y)] * P_ATM < r.minP) return false; // Druckbedingung (Haber-Bosch, XeF₄)
    this.place(i, r.prod, T + (ar && T < ar.ignitC ? r.dT * 0.03 : r.dT));
    if (r.cat) this.ctype[i] = r.cat;
    this.type[n] = 0;
    this.moved[i] = this.frame;
    if (STATE[r.prod] === S_GAS) this.addPressure(x, y, Math.min(2, r.dT / 600));
    return true;
  }

  /** Valenzmodell mit Feldgasen: ein Element-Pixel reagiert mit Sauerstoff, Chlor oder Wasserstoff aus seiner Zelle */
  fieldReact(i: number, x: number, y: number, t: number): boolean {
    const T = this.temp[i];
    for (let k = 0; k < FIELD_REACTIVE.length; k++) {
      const ge = FIELD_REACTIVE[k], r = vreact(t, ge);
      if (!r) continue;
      // Alkali-/Erdalkalimetalle: unter der Zündtemperatur nur Anlaufen (Oxidhaut), darüber Verbrennung
      const ar = ge === ID.OXYG ? ARX[t] : undefined;
      if (ar ? rnd() >= (T >= ar.ignitC ? (ar.ignitC <= 0 ? 0.35 : 0.12) : ar.room) : T < r.tact || rnd() > r.rate * 0.12 * Math.min(1, 0.1 + (T - r.tact) / 120)) continue;
      if (r.minP && 1 + this.pres[this.cell(x, y)] * P_ATM < r.minP) continue;
      const sp = GAS_OF[ge];
      if (sp < 0) continue;
      // Gas liegt nur in freien Zellen: das eigene Pixel und die vier Nachbarn absuchen
      let gx = -1, gy = -1;
      for (let q = 0; q < 5 && gx < 0; q++) {
        const qx = x + (q === 1 ? 1 : q === 2 ? -1 : 0), qy = y + (q === 3 ? 1 : q === 4 ? -1 : 0);
        if (qx >= 0 && qy >= 0 && qx < this.w && qy < this.h && this.gf.at(sp, qx, qy) >= 0.2) { gx = qx; gy = qy; }
      }
      if (gx < 0) continue;
      // Kohlenstoff bei Sauerstoffmangel: unvollständige Verbrennung zu Kohlenmonoxid (−111 statt −394 kJ/mol)
      const lean = ge === ID.OXYG && SYM_OF[t] === 'C' && this.gf.at(sp, gx, gy) < 0.45;
      this.gf.take(sp, gx, gy, 0.5);
      const dT = lean ? heatOf(-111, 28) : ar && T < ar.ignitC ? r.dT * 0.03 : r.dT; // Anlaufen unter der Zündtemperatur gibt kaum Wärme ab
      this.place(i, lean ? ID.COXD : r.prod, T + dT);
      if (r.cat && !lean) this.ctype[i] = r.cat;
      this.moved[i] = this.frame;
      if (STATE[r.prod] === S_GAS) this.addPressure(x, y, Math.min(2, dT / 600));
      return true;
    }
    return false;
  }

  /** Funke mit Spannung v: Joule-Wärme I²R, schmale Leiter (wenige Nachbarn) heizen stärker */
  sparkAt(j: number, v = V_BAT) {
    const sid = this.type[j];
    this.ctype[j] = sid;
    this.type[j] = SPRK;
    this.netHot = true;
    this.life[j] = 4;
    this.volt[j] = v;
    const x = j % this.w, y = (j / this.w) | 0;
    let nb = 0;
    if (x > 0 && E[this.sub(j - 1)].conductor) nb++;
    if (x < this.w - 1 && E[this.sub(j + 1)].conductor) nb++;
    if (y > 0 && E[this.sub(j - this.w)].conductor) nb++;
    if (y < this.h - 1 && E[this.sub(j + this.w)].conductor) nb++;
    this.moved[j] = this.frame;
  }

  spark(i: number, x: number, y: number) {
    const src = this.ctype[i], v = this.volt[i];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) continue;
      const j = ny * this.w + nx;
      if (this.ew[j]) this.ewOpenBlock(j);
      const tj = this.type[j];
      if (!tj || tj === SPRK) continue;
      if (tj === CLNE) { this.life[j] = 30; continue; }
      if (tj === SWCH) {
        if (src === PSCN) this.ctype[j] = 1;
        else if (src === NSCN) this.ctype[j] = 0;
        else if (this.ctype[j] === 1 && this.life[j] === 0) { const nv = v - RES[SWCH] * 0.05; if (nv > 1) this.sparkAt(j, nv); }
        continue;
      }
      if (tj === INST) { if (src !== NSCN) this.life[j] = 10; continue; }
      if (POWERED[tj]) { this.ewOpenBlock(j, this.frame * 2, v); continue; }
      if (DEVICE[tj]) continue;
      if (src === NSCN && tj === PSCN) continue; // Diode: kein Rückfluss N → P
      const ej = E[tj];
      if (tj === ID.NEON) { this.life[j] = 12; continue; }
      const semi = ej.semiconductor !== undefined && this.temp[j] > ej.semiconductor;
      if (semi && this.life[j] === 0) {
        const nv = v - RES[tj] * 0.05; // Spannungsabfall je Pixel nach Materialwiderstand
        if (nv > 1) this.sparkAt(j, nv);
      }
    }
  }

  /** Funken in alle angrenzenden Leiter (optional nur ein bestimmter Typ) */
  emitSpark(x: number, y: number, only = 0, v = V_BAT) {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) continue;
      const j = ny * this.w + nx, tj = this.type[j];
      if (only && tj !== only) continue;
      if (tj && E[tj].conductor && this.life[j] === 0) this.sparkAt(j, v);
    }
  }

  /** Elektrolyse: Strom zersetzt Wasser in H₂ + O₂ (2:1), Salzwasser in H₂ + Cl₂ */
  electrolyse(j: number, x: number, y: number, tj: number) {
    const T = this.temp[j], h2 = GAS_OF[ID.HYDR];
    const other = tj === ID.SLTW ? GAS_OF[ID.CHLR] : GAS_OF[ID.OXYG];
    const sp = rnd() < 0.667 ? h2 : other;
    if (sp >= 0) this.gf.add(x, y, sp, 0.35, T);
    if (rnd() < 0.06) this.type[j] = 0; // Wasser wird verbraucht
  }

  /** Strom-Bauteile: Glühbirne, Ventilator, Laser, Peltier, Elektromagnet (Verbraucher) · Solarzelle, Thermoelement (Erzeuger) */
  deviceStep(i: number, x: number, y: number, t: number) {
    const { life, temp, type, w, h } = this;
    temp[i] += (AMBIENT - temp[i]) * 0.01;
    if (t === SOLR) {
      if (life[i] > 0) { life[i]--; return; }
      for (let k = 0; k < 8; k++) { const j = this.randNeighbor(x, y); if (j >= 0 && type[j] === ID.FIRE) this.thr[i] += 0.1; }
      if (this.thr[i] >= 1) { this.emitSpark(x, y, 0, Math.min(V_BAT, 30 + this.thr[i] * 12)); this.thr[i] = 0; life[i] = 4; }
      return;
    }
    if (t === TCPL) {
      if (life[i] > 0) { life[i]--; return; }
      let lo = Infinity, hi = -Infinity;
      for (let k = 0; k < 8; k++) {
        const nx = x + RN_DX[k], ny = y + RN_DY[k];
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx, tj = type[j];
        const T = tj ? temp[j] : this.hv[this.cell(nx, ny)];
        if (tj === TCPL) continue;
        if (T < lo) lo = T; if (T > hi) hi = T;
      }
      const d = hi - lo;
      if (d > 50) { this.emitSpark(x, y, 0, Math.min(V_BAT, d / 5)); life[i] = 6; }
      return;
    }
    if (t === LAMP) {
      if (life[i] > 0) {
        life[i]--; this.thr[i] += 1; temp[i] += 1.5;
        if (rnd() < 0.06) { const a = rnd() * Math.PI * 2; this.spawnE(PHOT, x + 0.5 + Math.cos(a) * 1.5, y + 0.5 + Math.sin(a) * 1.5, Math.cos(a) * 6, Math.sin(a) * 6); }
        if (this.thr[i] > 1800) { this.place(i, ID.GLAS, temp[i]); return; } // Glühfaden brennt durch
      } else if (this.thr[i] > 0) this.thr[i] = Math.max(0, this.thr[i] - 0.5);
      return;
    }
    if (life[i] <= 0) return;
    life[i]--;
    const dx = this.pvx[i] || 1, dy = this.pvy[i];
    if (t === FAN) {
      const c = this.cell(Math.max(0, Math.min(w - 1, Math.round(x + dx * 2))), Math.max(0, Math.min(h - 1, Math.round(y + dy * 2))));
      this.vx[c] = Math.max(-6, Math.min(6, this.vx[c] + dx * 0.25)); this.vy[c] = Math.max(-6, Math.min(6, this.vy[c] + dy * 0.25));
      this.wakeRect(x - 16, y - 16, x + 16, y + 16);
    } else if (t === LASR) {
      if ((this.frame & 1) === 0) this.spawnE(PHOT, x + 0.5 + dx * 1.5, y + 0.5 + dy * 1.5, dx * 8, dy * 8);
    } else if (t === PELT) {
      if (y > 0) { const j = i - w; if (type[j] && type[j] !== ID.WALL) temp[j] = Math.max(-200, temp[j] - 3); else if (!type[j]) this.hv[this.cell(x, y - 1)] -= 0.5; }
      if (y < h - 1) { const j = i + w; if (type[j] && type[j] !== ID.WALL) temp[j] = Math.min(3000, temp[j] + 3); else if (!type[j]) this.hv[this.cell(x, y + 1)] += 0.5; }
    } else if (t === EMAG && (this.frame & 1) === 0) {
      const R = 14;
      for (let yy = Math.max(0, y - R); yy <= Math.min(h - 1, y + R); yy++) for (let xx = Math.max(0, x - R); xx <= Math.min(w - 1, x + R); xx++) {
        const j = yy * w + xx;
        if (type[j] !== IRNP) continue;
        const ddx = x - xx, ddy = y - yy, d2 = ddx * ddx + ddy * ddy;
        if (d2 < 2 || d2 > R * R) continue;
        const d = Math.sqrt(d2), f = 3 / d2 + 0.02;
        this.pvx[j] += (ddx / d) * f * 4; this.pvy[j] += (ddy / d) * f * 4 - 0.1;
        this.wakeRect(xx - 1, yy - 1, xx + 1, yy + 1);
      }
    }
  }

  /** Blitz: verzweigter Plasmakanal nach unten bis zum ersten Hindernis */
  lightning(x0: number, y0: number, len = 400, depth = 0) {
    const { w, h, type } = this;
    let x = x0, y = y0;
    for (let s = 0; s < len; s++) {
      x += rnd() < 0.33 ? -1 : rnd() < 0.5 ? 1 : 0; y += 1;
      if (x < 0 || x >= w || y >= h) return;
      if (y < 0) continue;
      const i = y * w + x, t = type[i];
      if (this.ew[i] && !this.ewOpen[i]) return;
      if (t && STATE[t] !== S_GAS && STATE[t] !== S_ENERGY) { this.strike(i, x, y); return; }
      if (!t || STATE[t] === S_GAS) { this.place(i, ID.FIRE, 6000 + rnd() * 2000); this.life[i] = 4 + ((rnd() * 4) | 0); }
      this.hv[this.cell(x, y)] += 40;
      if (s % 10 === 0) this.addPressure(x, y, 1.5); // Donner
      if (depth < 3 && rnd() < 0.04) this.lightning(x, y, (len - s) * 0.4, depth + 1);
    }
  }

  strike(i: number, x: number, y: number) {
    const { w, h } = this;
    this.blast(x, y, 25);
    this.wakeRect(x - 4, y - 4, x + 4, y + 4);
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || dx * dx + dy * dy > 5) continue;
      const j = ny * w + nx, tj = this.type[j];
      if (!tj || tj === ID.WALL) continue;
      if (tj === ID.SAND) { this.place(j, ID.GLAS, 1600); continue; } // Fulgurit
      if (E[tj].conductor && this.life[j] === 0) { this.sparkAt(j, V_BAT); continue; }
      this.temp[j] += 2500;
      if (E[this.sub(j)].flammable) this.ignite(j, nx, ny);
    }
  }

  logicStep(i: number, x: number, y: number, t: number) {
    const { life, temp, type } = this;
    if (life[i] > 0) { life[i]--; if (t !== INST) return; }
    if (t === INST) { if (life[i] === 0 && this.frame % 8 === 0) this.emitSpark(x, y, NSCN); return; }
    let hit = false;
    if (t === LSNS) { hit = this.ctype[i] === 1; this.ctype[i] = 0; }
    if (t === PSNS) hit = this.pres[this.cell(x, y)] > this.thr[i];
    for (let dy = -1; dy <= 1 && !hit; dy++) for (let dx = -1; dx <= 1 && !hit; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) continue;
      const j = ny * this.w + nx, tj = type[j];
      if (!tj || tj === t) continue;
      if (t === TSNS && temp[j] > this.thr[i]) hit = true;
      if (t === LSNS && (tj === ID.FIRE || ((tj === ID.LAVA || tj === MELT) && temp[j] > 900))) hit = true;
    }
    if (hit) { this.emitSpark(x, y); life[i] = 10; }
  }

  /** Klonblock: übernimmt den ersten berührenden Stoff und erzeugt ihn endlos */
  cloneStep(i: number, x: number, y: number) {
    if (this.life[i] > 0) { this.life[i]--; return; }
    const j = this.randNeighbor(x, y);
    if (j < 0) return;
    const tj = this.type[j], ct = this.ctype[i];
    if (!ct) {
      if (tj && tj !== CLNE && tj !== PIPE && tj !== ID.WALL && tj !== SPRK && !E[tj].tool) {
        const gen = tj === FRZN || tj === MELT || tj === VAPR || tj === PWDR || tj === DSTG;
        this.ctype[i] = gen ? this.sub(j) : tj; this.thr[i] = this.temp[j];
      } else if (!tj && this.gf.active) { // Gas im Konzentrationsfeld (CO₂, Methan, O₂ …) lernen
        const jx = j % this.w, jy = (j / this.w) | 0;
        let best = -1, bv = 0.15;
        for (let k = 0; k < GAS_SPECIES.length; k++) { const v = this.gf.at(k, jx, jy); if (v > bv) { bv = v; best = k; } }
        if (best >= 0) { this.ctype[i] = GAS_SPECIES[best].eid; this.thr[i] = this.temp[i]; }
      }
      return;
    }
    if (tj || (this.ew[j] && !this.ewOpen[j])) return;
    if (GAS_OF[ct] >= 0) { // Gas-Clone: gibt Gas ins Konzentrationsfeld ab
      const k = GAS_OF[ct], jx = j % this.w, jy = (j / this.w) | 0;
      if (this.gf.at(k, jx, jy) < 3) this.gf.add(jx, jy, k, 0.4, this.thr[i]);
      return;
    }
    if (STATE[ct] === S_ENERGY) { if (rnd() < 0.15) this.place(j, ct); return; }
    this.place(j, ct, this.thr[i]);
    this.moved[j] = this.frame;
  }

  /** Rohr wie in TPT: ein Pixel trägt ein Teilchen (pc/pcc/pct) und reicht es je Bild an einen freien Nachbar-Rohrpixel gleichen Kanals weiter,
   *  nie zurück zur Quelle (pnext = Herkunft, −1 = von außen aufgenommen). Offene Rohrpixel saugen angrenzende Teilchen/Gas auf;
   *  steckt das Teilchen fest und kam aus dem Rohr, wird es in eine freie Nachbarzelle ausgegeben (danach saugt dieses Pixel eine Weile nicht). */
  pipeStep(i: number, x: number, y: number) {
    const { pc, pnext, pprev, type, w, h } = this;
    const ch = pprev[i], pd = this.pdist;
    if ((this.frame & 3) === 0) this.pipeChannelCheck(i, x, y);
    if (this.ptr[i] > 0 && !pc[i]) this.ptr[i] = Math.max(0, this.ptr[i] - 4); // Spur des Flusses verblasst
    if (!pd[i] && (pc[i] || this.pipeOpen(i))) this.seedNet(i);
    if (pc[i]) {
      if (this.moved[i] === this.frame) return;
      if (!pd[i] || !this.pvis[i]) return; // Streifen ist noch nicht bis hierher gewachsen
      const from = pnext[i];
      // Fluss wie in einer echten Strömung: in der Rohrmitte schneller (bis 3 Pixel/Bild), an der Wand langsamer; bevorzugt vorwärts mit etwas Zufall,
      // in breiten Rohren gelegentlich seitlich versetzt (Durchmischung, keine festen Linien); Sackgassen-Pixel werden nie betreten
      let cur = i, cx = x, cy = y, prev = from, steps = 0, budget = PIPE_SPEED;
      while (steps < budget) {
        const dc = pd[cur], fx0 = prev >= 0 ? cx - (prev % w) : 0, fy0 = prev >= 0 ? cy - ((prev / w) | 0) : 0;
        let inner = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = cx + dx, ny = cy + dy;
          if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx; if (type[j] === PIPE && pprev[j] === ch) inner++;
        }
        if (steps === 0) budget = inner <= 3 || inner >= 8 ? PIPE_SPEED : inner >= 6 ? 2 : 1; // Wandreibung: Randpixel in breiten Rohren langsamer
        const lateral = inner >= 4 && rnd() < 0.1; // breites Rohr: gelegentlicher Seitenversatz
        let cand = -1, bs = -9, fwd = -1, fs = -9;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = cx + dx, ny = cy + dy;
          if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx, dj = pd[j];
          if (dj < dc || j === prev || type[j] !== PIPE || pprev[j] !== ch || pc[j] || this.moved[j] === this.frame || !this.pvis[j]) continue;
          if (!this.pipeLeadsOn(j, ch)) continue;
          let cj = 0; // Mittigkeit: Nachbarn im Rohr
          for (let ey = -1; ey <= 1; ey++) for (let ex = -1; ex <= 1; ex++) { const kx = nx + ex, ky = ny + ey; if ((ex || ey) && kx >= 0 && ky >= 0 && kx < w && ky < h) { const k = ky * w + kx; if (type[k] === PIPE && pprev[k] === ch) cj++; } }
          if (dj === dc) { const sc = cj * 0.12 + rnd(); if (sc > bs) { bs = sc; cand = j; } continue; } // seitlich (gleicher Abstand)
          const dot = dx * fx0 + dy * fy0, sc = (dj - dc) / (dx && dy ? 1.414 : 1) + dot * 0.5 + cj * 0.1 + rnd() * 0.45;
          if (sc > fs) { fs = sc; fwd = j; }
        }
        if (!lateral || cand < 0) cand = fwd;
        if (cand < 0) break;
        pc[cand] = pc[cur]; this.pcc[cand] = this.pcc[cur]; this.pct[cand] = this.pct[cur]; pnext[cand] = cur; this.moved[cand] = this.frame; pc[cur] = 0; this.ptr[cand] = 255; this.ptr[cur] = 255;
        prev = cur; cur = cand; cx = cur % w; cy = (cur / w) | 0; steps++;
      }
      if (steps > 0) return;
      const fx = from >= 0 ? x - (from % w) : 0, fy = from >= 0 ? y - ((from / w) | 0) : 0;
      let hasNext = false; // nur am wirklichen Ende (kein Nachbar mit größerem Abstand, auch nicht unsichtbar) wird ausgegeben
      for (let dy = -1; dy <= 1 && !hasNext; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy; if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx; if (type[j] === PIPE && pprev[j] === ch && pd[j] > pd[i]) { hasNext = true; break; }
      }
      if (from >= 0 && !hasNext) { // kam aus dem Rohr, kein Weg weiter → am offenen Ende ausgeben
        let ej = -1, bd = -9, bn = 0; // Ausgabe bevorzugt in Flussrichtung (Strahl statt Streuung)
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx;
          if (type[j] || (this.ew[j] && !this.ewOpen[j])) continue;
          const dot = dx * fx + dy * fy;
          if (dot > bd) { bd = dot; bn = 1; ej = j; } else if (dot === bd && rnd() * ++bn < 1) ej = j;
        }
        if (ej >= 0) {
          this.place(ej, pc[i], this.pct[i]); this.ctype[ej] = this.pcc[i]; this.moved[ej] = this.frame; pc[i] = 0; this.ptr[i] = 255;
          this.life[i] = 255; // Ausgabeende: saugt vorerst nicht
          return;
        }
      }
      return;
    }
    if (this.life[i] > 0) { this.life[i]--; return; }
    if (this.moved[i] === this.frame) return;
    if (!pd[i]) return;
    if (!this.pvis[i] || pd[i] > 1) return; // nur der Anfang des Streifens saugt, alle anderen offenen Enden geben nur aus
    let open = -1;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx, tj = type[j], st = STATE[tj];
      if (!tj) { if (open < 0 && !(this.ew[j] && !this.ewOpen[j])) open = j; continue; }
      if ((st !== S_POWDER && st !== S_LIQUID && st !== S_GAS) || this.moved[j] === this.frame) continue;
      pc[i] = tj; this.pcc[i] = this.ctype[j]; this.pct[i] = this.temp[j]; pnext[i] = -1; type[j] = 0; this.moved[i] = this.frame; this.ptr[i] = 255;
      return;
    }
    if (open < 0) return;
    // Sog: ein Teilchen in 2–3 Zellen Abstand wird je Bild eine Zelle zum offenen Rohrende gezogen (sichtbares Einsaugen); direkt angrenzende werden oben aufgenommen
    {
      let pj = -1, pk = -1, np = 0;
      for (let d = 2; d <= 3 && pj < 0; d++) {
        for (let dy = -d; dy <= d; dy++) for (let dx = -d; dx <= d; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== d) continue;
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx, tj = type[j], st = STATE[tj];
          if (!tj || (st !== S_POWDER && st !== S_LIQUID) || this.moved[j] === this.frame) continue;
          const kx = nx - Math.sign(dx), ky = ny - Math.sign(dy), k = ky * w + kx;
          if (type[k] || (this.ew[k] && !this.ewOpen[k])) continue;
          if (++np && rnd() * np < 1) { pj = j; pk = k; }
        }
      }
      if (pj >= 0) { this.swap(pj, pk); this.moved[pk] = this.frame; }
    }
    // offenes Pixel zieht die Luft zu sich und saugt Gas aus dem Konzentrationsfeld an
    const c = this.cell(x, y); this.pres[c] = Math.max(this.pres[c] - 0.01, -MAX_P);
    if (!this.gf.active) return;
    const ox = open % w, oy = (open / w) | 0;
    let best = -1, bv = 0.12;
    for (let k = 0; k < GAS_SPECIES.length; k++) { const v = this.gf.at(k, ox, oy); if (v > bv) { bv = v; best = k; } }
    if (best >= 0 && this.gf.take(best, ox, oy, 1) > 0.05) { pc[i] = GAS_SPECIES[best].eid; this.pcc[i] = 0; this.pct[i] = this.temp[i]; pnext[i] = -1; this.moved[i] = this.frame; }
  }

  /** Richtung wie in TPT: vom Einlass (Seed + offene Rohrpixel in 2 Zellen Umkreis = Abstand 1) breitet sich der Abstand durch das ganze Rohr aus;
   *  Teilchen wandern nur zu Nachbarn mit größerem Abstand. */
  floodDir(seed: number, ch: number) {
    const { pdist: pd, type, w, h } = this, q = this.pdQ; q.length = 0;
    const sx = seed % w, sy = (seed / w) | 0;
    if (type[seed] !== PIPE) return;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const nx = sx + dx, ny = sy + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx;
      if (type[j] === PIPE && this.pprev[j] === ch && (j === seed || this.pipeOpen(j))) { pd[j] = 1; this.pvis[j] = 1; q.push(j); }
    }
    for (let k = 0; k < q.length; k++) {
      const c = q[k], cx = c % w, cy = (c / w) | 0, d = pd[c] + 1;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = cx + dx, ny = cy + dy; if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (type[j] === PIPE && this.pprev[j] === ch && (!pd[j])) { pd[j] = Math.min(d, 65535); q.push(j); }
      }
    }
    this.pgrow.push({ q: q.slice(), idx: 0, ring: 0 });
  }

  /** Rohrpixel verschwindet: die festgelegte Richtung bleibt überall erhalten; nur wenn es der Einlass war, rückt der Einlass ein Pixel weiter */
  pipeRemoved(i: number) {
    const { pdist: pd, type, w, h } = this;
    if (pd[i] > 1) { pd[i] = 0; this.pvis[i] = 0; return; }
    const x = i % w, y = (i / w) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy; if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx;
      if (type[j] === PIPE && pd[j] === 2) pd[j] = 1;
    }
    pd[i] = 0; this.pvis[i] = 0;
  }

  /** Neu gemalte Rohrpixel setzen den bestehenden Streifen fort: von den bereits gerichteten Nachbarn aus Abstand +1, nach aufsteigendem Abstand ausgebreitet */
  extendDir(fresh: number[]) {
    const { pdist: pd, type, w, h } = this, isNew = new Set(fresh), buckets = new Map<number, number[]>();
    const push = (j: number, d: number) => { let l = buckets.get(d); if (!l) buckets.set(d, l = []); l.push(j); };
    for (const i of fresh) {
      const x = i % w, y = (i / w) | 0; let m = 65535;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy; if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (type[j] === PIPE && !isNew.has(j) && pd[j] && this.pprev[j] === this.pprev[i] && pd[j] < m) m = pd[j];
      }
      if (m < 65535) push(i, m + 1);
    }
    if (!buckets.size) return;
    const q: number[] = []; let d0 = Math.min(...buckets.keys());
    for (let d = d0; buckets.size; d++) {
      const l = buckets.get(d); if (!l) continue; buckets.delete(d);
      for (const i of l) {
        if (pd[i] || type[i] !== PIPE) continue;
        pd[i] = Math.min(d, 65535); q.push(i);
        const x = i % w, y = (i / w) | 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy; if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx;
          if (isNew.has(j) && !pd[j] && this.pprev[j] === this.pprev[i]) push(j, d + 1);
        }
      }
    }
    if (q.length) this.pgrow.push({ q, idx: 0, ring: d0 - 1 });
  }

  /** Streifen wachsen wie in TPT: der Anfang liegt am ältesten gemalten offenen Rohrende des Netzes, von dort wächst je Bild 2 Pixel weiter */
  seedNet(i: number) {
    const { type, w, h, pstamp, pprev } = this, ch = pprev[i], seen = new Set<number>([i]), st = [i];
    let best = -1, bs = 1e18;
    while (st.length) {
      const c = st.pop()!, cx = c % w, cy = (c / w) | 0;
      if (this.pdist[c]) return; // Netz hat schon eine Richtung → kein neuer Einlass
      if (this.pipeOpen(c) && pstamp[c] < bs) { bs = pstamp[c]; best = c; }
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = cx + dx, ny = cy + dy; if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (type[j] === PIPE && pprev[j] === ch && !seen.has(j)) { seen.add(j); st.push(j); }
      }
    }
    if (best >= 0) this.floodDir(best, ch);
  }
  growStripes() {
    const g = this.pgrow; if (!g.length) return;
    for (let k = g.length - 1; k >= 0; k--) {
      const j = g[k];
      j.ring += 2; // Streifen wachsen 2 Pixel je Bild
      while (j.idx < j.q.length && this.pdist[j.q[j.idx]] <= j.ring) { if (this.type[j.q[j.idx]] === PIPE) this.pvis[j.q[j.idx]] = 1; j.idx++; }
      if (j.idx >= j.q.length) g.splice(k, 1);
    }
  }

  /** Führt das Rohrpixel weiter? (ein Nachbar mit größerem Abstand oder offenes Ende) */
  pipeLeadsOn(j: number, ch: number): boolean {
    const { pdist: pd, type, w, h } = this, x = j % w, y = (j / w) | 0, d = pd[j];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy; if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const k = ny * w + nx;
      if (type[k] === PIPE && this.pprev[k] === ch && pd[k] > d) return true;
    }
    return this.pipeOpen(j);
  }

  /** Hat das Rohrpixel eine freie Nachbarzelle (offenes Ende)? */
  pipeOpen(i: number) {
    const x = i % this.w, y = (i / this.w) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) continue;
      const j = ny * this.w + nx;
      if (!this.type[j] && !(this.ew[j] && !this.ewOpen[j])) return true;
    }
    return false;
  }

  /** Kanäle wie in TPT: ein bestromtes PSCN (rot), INST (grün) oder NSCN (blau) am Rohr färbt das ganze zusammenhängende Rohr ein */
  pipeChannelCheck(i: number, x: number, y: number) {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) continue;
      const j = ny * this.w + nx, t = this.type[j];
      if ((t === PSCN || t === INST || t === NSCN) && this.pwr[j] > 0) {
        const ch = t === PSCN ? 1 : t === INST ? 2 : 3;
        if (this.pprev[i] !== ch) this.floodPipe(i, ch);
        return;
      }
    }
  }
  floodPipe(i: number, ch: number) {
    const stack = [i], w = this.w;
    this.pprev[i] = ch;
    while (stack.length) {
      const q = stack.pop()!, qx = q % w, qy = (q / w) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = qx + dx, ny = qy + dy;
        if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= w || ny >= this.h) continue;
        const j = ny * w + nx;
        if (this.type[j] === PIPE && this.pprev[j] !== ch) { this.pprev[j] = ch; stack.push(j); }
      }
    }
  }

  /** Regeltabelle: gibt die Nummer einer Regel zurück (gleiche Regeln teilen sich einen Eintrag) */
  ruleId(r: Rule): number {
    const k = JSON.stringify(r), got = this.ruleIdx.get(k);
    if (got !== undefined) return got;
    if (this.rules.length >= MAX_RULES) return this.rules.length - 1;
    this.rules.push(r); this.ruleIdx.set(k, this.rules.length - 1);
    return this.rules.length - 1;
  }
  setRules(rs: Rule[]) { this.rules = rs.length ? rs.slice(0, MAX_RULES) : [defaultRule('IF')]; this.ruleIdx = new Map(this.rules.map((r, i) => [JSON.stringify(r), i])); }

  /** Eingang eines Logik-Bauteils: Nachbarleiter, die unter Strom stehen und NICHT von diesem Bauteil selbst gespeist werden */
  logicInput(i: number, x: number, y: number) {
    let on = false, v = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) continue;
      const j = ny * this.w + nx;
      if (this.pwr[j] > 0 && this.drv[j] !== i + 1 && !LOGIC[this.type[j]] && !this.wifiDriven(i, j)) { on = true; if (this.volt[j] > v) v = this.volt[j]; }
    }
    return { on, v };
  }

  /** Wird Leiter j von einem WiFi-Block desselben Kanals gespeist wie Block i? (verhindert Selbsthaltung über das Funknetz) */
  wifiDriven(i: number, j: number) {
    if (this.type[i] !== ID.WIFI) return false;
    const d = this.drv[j] - 1;
    return d >= 0 && this.type[d] === ID.WIFI && (this.rules[this.ctype[d]] ?? this.rules[0]).n === (this.rules[this.ctype[i]] ?? this.rules[0]).n;
  }

  logicCond(c: Cond, i: number, x: number, y: number, inp: { on: boolean; v: number }): boolean {
    if (isBool(c.src)) {
      let state = false;
      if (c.src === 'powered') state = inp.on;
      else { // touch
        const want = ID[c.key ?? ''];
        for (let dy = -1; dy <= 1 && !state; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) continue;
          const j = ny * this.w + nx, tj = this.type[j];
          if (tj && (tj === want || this.sub(j) === want)) { state = true; break; }
        }
      }
      return c.op === '!=' ? state !== c.val : state === c.val;
    }
    let num = 0;
    const cell = this.cell(x, y);
    switch (c.src) {
      case 'temp': num = this.temp[i]; break;
      case 'pressure': num = this.pres[cell]; break;
      case 'volt': num = inp.v; break;
      case 'airspeed': num = Math.hypot(this.vx[cell], this.vy[cell]); break;
      case 'neighbors':
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) continue;
          if (this.type[ny * this.w + nx]) num++;
        }
        break;
      case 'wet':
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) continue;
          const wv = (this.wet[ny * this.w + nx] / 255) * 100; if (wv > num) num = wv;
        }
        break;
    }
    const v = c.val as number;
    switch (c.op) { case '>': return num > v; case '<': return num < v; case '>=': return num >= v; case '<=': return num <= v; case '=': return Math.abs(num - v) < 0.5; default: return Math.abs(num - v) >= 0.5; }
  }

  /** Ein Logik-Bauteil auswerten: true = es sendet gerade ein Signal */
  logicEval(i: number): boolean {
    const x = i % this.w, y = (i / this.w) | 0, r = this.rules[this.ctype[i]] ?? this.rules[0];
    const inp = this.logicInput(i, x, y);
    switch (r.kind) {
      case 'NOT': return !inp.on;
      case 'WIFI': return this.wifiOn[r.n] === 1;
      case 'DLAY': { const reg = (((this.lreg[i] << 1) | (inp.on ? 1 : 0)) >>> 0); this.lreg[i] = reg; return ((reg >>> (r.n - 1)) & 1) === 1; }
      case 'TIMR': { const t = (this.thr[i] + 1) % (2 * r.n); this.thr[i] = t; return t < r.n; }
      default: {
        let res = this.logicCond(r.a, i, x, y, inp);
        if (r.join && r.b) res = r.join === 'and' ? res && this.logicCond(r.b, i, x, y, inp) : res || this.logicCond(r.b, i, x, y, inp);
        return res;
      }
    }
  }

  /** Stromnetz: Jeder zusammenhängende Verbund (8er-Nachbarschaft) aus Leitern, Verbrauchern, E-Wänden und geschlossenen Schaltern ist entweder AN oder AUS.
   *  Quellen: Batterie, „Power on“-Funke, wahre Logik-Bauteile (jede mit eigener Spannung; die höchste Spannung gewinnt). Der Zustand gilt sofort im ganzen
   *  Verbund und bleibt nach dem letzten Strom noch HOLD Schritte bestehen (kein Flackern). Funken schalten nur ein: sie heizen und zünden nichts. */
  /** Gibt es (vielleicht) Quellen im Stromnetz? place() und Funken setzen es, netStep löscht es nach einem Scan ohne Fund */
  netHot = true;
  netStep() {
    const { type, pwr, pwrList, w, h, ew, life, ctype, drv, volt } = this;
    // 1) Haltezeit herunterzählen: wer keinen Strom mehr bekommt, geht erst nach HOLD Schritten aus
    let m = 0;
    for (let k = 0; k < pwrList.length; k++) {
      const q = pwrList[k];
      if (pwr[q] > 1) { pwr[q]--; pwrList[m++] = q; if (ew[q]) this.ewOpen[q] = 2; else if (POWERED[type[q]]) life[q] = 2; }
      else { pwr[q] = 0; drv[q] = 0; if (ew[q]) this.ewOpen[q] = 0; else if (POWERED[type[q]]) life[q] = 0; }
    }
    pwrList.length = m;
    // Ohne Quelle im Netz (Batterie, Funke, Logik, WiFi) gibt es nichts zu tun: der Pixelscan läuft dann nur alle 16 Schritte zur Sicherheit
    if (!this.netHot && (this.frame & 15) !== 0) return;
    const stamp = this.frame, ns = this.netStamp, st = this.netStack;
    st.length = 0;
    const isNode = (j: number) => { const t = type[j]; return ew[j] === 1 || (t !== 0 && (t === SPRK || E[t].conductor || POWERED[t] || (t === SWCH && ctype[j] === 1))); };
    // 2) Quellen sammeln
    const sIdx: number[] = [], sV: number[] = [], sKind: number[] = []; // Art: 0 Batterie/Logik, 1 Funke
    const n = w * h;
    // WiFi: ein Kanal sendet, sobald irgendein Block darauf Strom am Eingang hat
    this.wifiOn.fill(0);
    let anySrc = false;
    for (let i = 0; i < n; i++) if (NETSRC[type[i]] && type[i] === ID.WIFI) { anySrc = true; if (this.logicInput(i, i % w, (i / w) | 0).on) this.wifiOn[(this.rules[ctype[i]] ?? this.rules[0]).n] = 1; }
    for (let i = 0; i < n; i++) {
      const t = type[i];
      if (!NETSRC[t]) continue;
      anySrc = true;
      if (t === ID.BTRY) { sIdx.push(i); sV.push(V_BAT); sKind.push(0); }
      else if (t === SPRK) { sIdx.push(i); sV.push(volt[i]); sKind.push(1); }
      else if (LOGIC[t]) {
        const on = this.logicEval(i);
        life[i] = on ? 1 : 0;
        if (on) { sIdx.push(i); sV.push((this.rules[ctype[i]] ?? this.rules[0]).out); sKind.push(0); }
      }
    }
    this.netHot = anySrc;
    if (!sIdx.length) return;
    const order = sIdx.map((_, k) => k).sort((a, b) => sV[b] - sV[a]); // höchste Spannung zuerst
    for (const k of order) {
      const si = sIdx[k], v = sV[k], fromSpark = sKind[k] === 1, x0 = si % w, y0 = (si / w) | 0;
      if (fromSpark && ns[si] !== stamp) { ns[si] = stamp; st.push(si); }
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x0 + dx, ny = y0 + dy;
        if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (ns[j] !== stamp && isNode(j)) { ns[j] = stamp; st.push(j); }
      }
      while (st.length) {
        const i = st.pop()!;
        if (!pwr[i]) pwrList.push(i);
        pwr[i] = HOLD; volt[i] = v; drv[i] = si + 1;
        const t = type[i], x = i % w, y = (i / w) | 0;
        let nb = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx, tj = type[j];
          if (isNode(j)) { nb++; if (ns[j] !== stamp) { ns[j] = stamp; st.push(j); } continue; }
          if (!tj) continue;
          if (tj === INST) { life[j] = 10; continue; }
          if (tj === ID.NEON) { life[j] = 12; continue; }
          if (fromSpark) continue; // Funken schalten nur Elektronik ein
          if ((tj === ID.WATR || tj === ID.SLTW) && rnd() < 0.02) { this.electrolyse(j, nx, ny, tj); continue; }
          const ej = E[tj];
          if (ej.semiconductor !== undefined && this.temp[j] > ej.semiconductor || tj === ID.PSCN || tj === ID.NSCN) { if (life[j] === 0 && t !== SPRK) this.sparkAt(j, V_BAT); continue; }
          if (ej.flammable && rnd() < 0.02 && t !== ID.TUNG && !ew[i]) this.ignite(j, nx, ny); // Wolfram und E-Wand zünden nichts an (kein Funkenflug, keine Eigenwärme)
        }
        if (ew[i]) {
          this.ewOpen[i] = 2;
          // E-Wand leitet, wird aber nicht heiß (0 % Joule-Wärme)
          continue;
        }
        if (POWERED[t]) { life[i] = 2; continue; }
        // Joule-Wärme nur für echte Heizleiter (NICR etc.), nicht für TUNG / normale Metalle
        if (!fromSpark && t !== SPRK && E[t].conductor && t !== ID.TUNG) {
          this.temp[i] += 0.08 * RES[t] * (8 / (1 + nb)) + (E[t].heater ?? 0) * 0.07;
        }
      }
    }
  }

  /** Zusammenhängender Block aus E-Wänden und Verbrauchern (Lampe, Ventilator, Laser, Peltier, Elektromagnet; 8er-Nachbarschaft):
   *  Wird ein Teil bestromt, geht der ganze Block an – der Zustand „an“ überträgt sich auf alle Nachbarn und hat Vorrang (kein Ausschalten durch Nachbarn). */
  ewOpenBlock(start: number, stamp = this.frame * 2, v = V_BAT) {
    const { ew, ewOpen, ewStamp, ewStack: st, w, h, type, life } = this;
    if (ew[start]) ewOpen[start] = 2; else if (POWERED[type[start]]) { life[start] = Math.max(life[start], 2); this.volt[start] = v; }
    if (ewStamp[start] === stamp) return; // Block wurde in diesem Schritt schon geschaltet
    st.length = 0; st.push(start); ewStamp[start] = stamp;
    while (st.length) {
      const i = st.pop()!;
      if (ew[i]) ewOpen[i] = 2; else { life[i] = Math.max(life[i], 2); this.volt[i] = v; }
      const x = i % w, y = (i / w) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (ewStamp[j] !== stamp && (ew[j] || POWERED[type[j]])) { ewStamp[j] = stamp; st.push(j); }
      }
    }
  }

  ewStep() {
    let alive = 0;
    for (let k = 0; k < this.ewList.length; k++) {
      const i = this.ewList[k];
      if (!this.ew[i]) continue;
      this.ewList[alive++] = i;
      if (this.ewOpen[i] > 0) this.ewOpen[i]--;
      else this.blockNext[this.cell(i % this.w, (i / this.w) | 0)] = 1;
    }
    this.ewList.length = alive;
  }

  /** (früher: neuer Strich = neues Rohr; im TPT-System nicht mehr nötig) */
  resetPipe() { /* nichts */ }

  /** Rohrhülle: um jedes gemalte Rohrpixel wächst Ziegel in die freien Nachbarzellen – das Rohr ist geschlossen, bis man Hülle/Rohr wegnimmt (dort entsteht der Durchgang) */
  growShell(i: number) {
    const x = i % this.w, y = (i / this.w) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) continue;
      const j = ny * this.w + nx;
      if (this.type[j] || (this.ew[j] && !this.ewOpen[j])) continue;
      this.place(j, ID.BRCK); this.ctype[j] = SHELL;
    }
  }

  /** Rohr malen: Pinselscheibe aus Rohrpixeln (ersetzt Hülle-Ziegel), danach wächst die Hülle um alle neuen Pixel; Nachbarn übernehmen den Kanal */
  paintPipe(cx: number, cy: number, r: number) {
    r = Math.min(r, 31);
    const placed: number[] = [];
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dy * dy > r * r + r) continue;
      const x = cx + dx, y = cy + dy;
      if (x < 0 || y < 0 || x >= this.w || y >= this.h) continue;
      const i = y * this.w + x, cur = this.type[i];
      if (cur && !(cur === ID.BRCK && this.ctype[i] === SHELL)) continue;
      this.place(i, PIPE); placed.push(i); this.pstamp[i] = ++this.pstampN;
      let ch = 0;
      for (let ey = -1; ey <= 1 && !ch; ey++) for (let ex = -1; ex <= 1; ex++) {
        const nx = x + ex, ny = y + ey;
        if (nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) continue;
        const j = ny * this.w + nx;
        if (j !== i && this.type[j] === PIPE && this.pprev[j]) { ch = this.pprev[j]; break; }
      }
      this.pprev[i] = ch;
    }
    this.extendDir(placed);
    for (const i of placed) this.growShell(i);
  }

  move(i: number, x: number, y: number, st: number, t: number) {
    if (st === S_POWDER) {
      if (this.tryMove(i, x, y, 0, 1) >= 0) return;
      const d = rnd() < 0.5 ? -1 : 1;
      // Feuchte Körner haften aneinander: sie rutschen seltener ab und halten so steile Wände
      // Haftung sättigt früh: schon ~40 % Feuchte binden den Sand voll (Kapillarbrücken), darüber wird er nicht mehr fester
      const coh = COH[this.sub(i)] * Math.min(1, this.wet[i] / 100);
      if (rnd() < 0.85 * (1 - Math.min(1, coh * 1.25))) {
        if (this.tryMove(i, x, y, d, 1) >= 0) return;
        if (this.tryMove(i, x, y, -d, 1) >= 0) return;
        const tp = TOPPLE[this.sub(i)]; // Schüttwinkel des Stoffs
        if (this.topple(i, x, y, d, tp.k, tp.D)) return;
        if (this.topple(i, x, y, -d, tp.k, tp.D)) return;
      }
      // Auftrieb: leichtes Pulver (Schnee, Asche) schwimmt auf Flüssigkeit
      if (y > 0) {
        const up = i - this.w;
        if (STATE[this.type[up]] === S_LIQUID && rnd() < 0.5) this.tryMove(i, x, y, 0, -1);
      }
    } else if (st === S_LIQUID) {
      // Zähigkeit: zähe Stoffe (Teer, Lava, Schweröl) bewegen sich seltener
      // Lava/Schmelze: Viskosität fällt stark mit der Temperatur (zäh beim Erkalten, flüssiger wenn heiß)
      const visc = t === ID.LAVA || t === MELT ? Math.max(0.08, Math.min(2.5, (this.temp[i] - 1150) / 400)) : E[t].viscosity ?? 4;
      if (rnd() > 0.12 + visc * 0.22) return;
      if (this.tryMove(i, x, y, 0, 1) >= 0) return; // Fallgeschwindigkeit wie im Original: eine Zelle je Bild
      const d0 = rnd() < 0.5 ? -1 : 1;
      if (this.tryMove(i, x, y, d0, 1) >= 0) return;
      if (this.tryMove(i, x, y, -d0, 1) >= 0) return;
      // Seitlich fließen (Pegelausgleich): jedes Pixel an der Oberfläche seiner Spalte gibt an die nächste deutlich tiefere Nachbarspalte ab
      // (Pegeldifferenz ≥ 2) – so gleicht sich Wasser zügig zu einer flachen Fläche aus, Honig/Teer wegen der Viskosität langsam
      const w = this.w, h = this.h, type = this.type;
      const reach = Math.max(1, Math.min(40, Math.round(100 / Math.max(visc, 0.5))));
      const empty = (cx: number, cy: number) => { if (cx < 0 || cy < 0 || cx >= w || cy >= h) return false; const j = cy * w + cx, tj = type[j]; return (!tj || STATE[tj] === S_GAS) && !(this.ew[j] && !this.ewOpen[j]); };
      // 1) Kantenpixel (freie Seite): läuft in der Zeile zur Seite, bis darunter Platz zum Fallen ist (z. B. Wasserfront einer Säule), bis zu 'moves' Zellen je Bild
      {
        const moves = Math.max(1, Math.min(24, Math.round(96 / Math.max(visc, 0.5)))), rch = Math.min(80, moves * 4);
        let bd = 0, bk = 0;
        for (const sd of [-1, 1]) {
          if (!empty(x + sd, y)) continue;
          for (let k = 1; k <= rch; k++) {
            const cx = x + sd * k;
            if (!empty(cx, y)) break;
            if (empty(cx, y + 1)) { if (!bd || k < bk || (k === bk && rnd() < 0.5)) { bd = sd; bk = k; } break; }
          }
        }
        if (bd) {
          let cur = i, cx = x, cy = y;
          for (let m = 0; m < Math.min(bk, moves); m++) {
            const j = cy * w + cx + bd;
            if (!this.canMove(cur, j, 0)) break;
            this.swap(cur, j); cur = j; cx += bd;
          }
          if (cx !== x) return;
        } else {
          // kein Gefälle in der Zeile: Druck der Wassersäule schiebt Randpixel nach außen, solange die eigene Spalte ≥ 2 höher steht als die Zielspalte
          let ty = y; while (ty > 0 && ty > y - 64 && !empty(x, ty - 1) && type[(ty - 1) * w + x] === t) ty--;
          const sd0 = rnd() < 0.5 ? -1 : 1;
          for (let q = 0; q < 2; q++) {
            const sd = q ? -sd0 : sd0;
            if (!empty(x + sd, y)) continue;
            let cur = i, cx = x, moved = 0;
            for (let m = 0; m < Math.min(moves, 12); m++) {
              const nx = cx + sd; if (!empty(nx, y)) break;
              let cy = y; while (cy + 1 < h && empty(nx, cy + 1) && cy - y < 64) cy++;
              if (cy !== y || (cy + 1) - ty < 2) break; // fällt (schon oben behandelt) oder kein Höhenunterschied
              const j = y * w + nx;
              if (!this.canMove(cur, j, 0)) break;
              this.swap(cur, j); cur = j; cx = nx; moved++;
            }
            if (moved) return;
          }
        }
      }
      // 2) oberstes Pixel seiner Spalte gibt an eine deutlich tiefere Nachbarspalte ab
      if (empty(x, y - 1)) { // oberstes Pixel seiner Spalte; bei großem Gefälle geben bis zu 3 Pixel der Spalte je Bild ab (Fluss ∝ Pegeldifferenz)
        const d0b = rnd() < 0.5 ? -1 : 1;
        let from = i, fy = y, gave = 0;
        for (let rep = 0; rep < 6; rep++) {
          let done = false;
          for (let q = 0; q < 2 && !done; q++) {
            const sd = q ? -d0b : d0b;
            let bk = 0, bdrop = 0, btj = -1;
            for (let k = 1; k <= reach; k++) {
              const cx = x + sd * k;
              if (!empty(cx, fy)) { if (!empty(cx, fy - 1)) break; continue; } // höhere Nachbarspalte sperrt; gleich hohe lässt den Druck hindurch (Plateau)
              let cy = fy; while (cy + 1 < h && empty(cx, cy + 1) && cy - fy < 64) cy++; // Ruheposition in der Nachbarspalte
              if (cy - fy > bdrop) { bdrop = cy - fy; bk = k; btj = cy * w + cx; } // tiefste erreichbare Stelle (größter Pegelunterschied) → Wasser strömt weit
            }
            if (btj >= 0 && this.canMove(from, btj, 0)) { this.swap(from, btj); done = true; gave++; }
          }
          if (!done) break;
          const nxt = (fy + 1) * w + x; // nächstes Pixel der Spalte rückt an die Oberfläche
          if (fy + 1 >= h || type[nxt] !== t || this.moved[nxt] === this.frame) break;
          from = nxt; fy++;
        }
        if (gave) return;
      }
      // ebene Fläche: Ruhe (kein Zufallsweg mehr – das war das ständige Rieseln); Restwelligkeit von ±1 Zelle bleibt stehen
    } else if (st === S_GAS) {
      // Auftrieb aus echtem Dichteunterschied zur Umgebungsluft + Brownsche Diffusion
      const air = this.airDens(i);
      const buoy = Math.max(-1, Math.min(1, (air - this.dens(i)) / air));
      const pUp = 0.33 + buoy * 0.3, pDown = 0.33 - buoy * 0.3;
      const r = rnd();
      const dy = r < pUp ? -1 : r < pUp + pDown ? 1 : 0;
      const dx = ((rnd() * 3) | 0) - 1;
      if (this.tryMove(i, x, y, dx, dy) >= 0) return;
      const d2 = rnd() < 0.5 ? -1 : 1; // Fick'sche Diffusion: freie Nachbarzelle suchen
      this.tryMove(i, x, y, d2, 0);
    }
  }

  paint(cx: number, cy: number, r: number, key: string, wind?: { dx: number; dy: number }, rule?: Rule) {
    const t = ID[key];
    this.wakeRect(cx - r - 1, cy - r - 1, cx + r + 1, cy + r + 1);
    if (key === 'PIPE') { this.paintPipe(cx, cy, r); return; }
    if (key === 'BOLT') { if (this.frame - this.lastBolt > 10) { this.lastBolt = this.frame; this.lightning(cx, cy); } return; }
    if ((t === FAN || t === LASR) && wind && (wind.dx || wind.dy)) { const l = Math.hypot(wind.dx, wind.dy); this.devDx = wind.dx / l; this.devDy = wind.dy / l; }
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dy * dy > r * r + r * 0.6) continue;
      const x = cx + dx, y = cy + dy;
      if (x < 0 || y < 0 || x >= this.w || y >= this.h) continue;
      const i = y * this.w + x;
      const cur = this.type[i];
      switch (key) {
        case 'BOLT': break;
        case 'ERAS': if (this.type[i] === PIPE) this.pipeRemoved(i); this.type[i] = 0; this.ew[i] = 0; this.pc[i] = 0; this.pnext[i] = -1; this.pprev[i] = 0; break;
        case 'EWAL': if (!this.ew[i]) { this.ew[i] = 1; this.ewOpen[i] = 0; this.ewList.push(i); } break;
        case 'PIPE': if (!cur) this.place(i, PIPE); break;
        case 'HEAT': if (cur === TSNS || cur === PSNS) this.thr[i] += cur === TSNS ? 2 : 0.05; else if (cur && cur !== ID.WALL) this.temp[i] = Math.min(9000, this.temp[i] + 25); else if (!cur) this.hv[this.cell(x, y)] += 2; break;
        case 'COOL': if (cur === TSNS || cur === PSNS) this.thr[i] -= cur === TSNS ? 2 : 0.05; else if (cur && cur !== ID.WALL) this.temp[i] = Math.max(-273, this.temp[i] - 25); else if (!cur) this.hv[this.cell(x, y)] -= 2; break;
        case 'WIND': if (wind) { const f = 1 - Math.sqrt(dx * dx + dy * dy) / (r + 1); const c = this.cell(x, y); const k = 0.04 * f / (CELL * CELL) * 4; this.vx[c] = Math.max(-MAX_P, Math.min(MAX_P, this.vx[c] + wind.dx * k)); this.vy[c] = Math.max(-MAX_P, Math.min(MAX_P, this.vy[c] + wind.dy * k)); this.pres[c] += (Math.abs(wind.dx) + Math.abs(wind.dy)) * k * 0.05; } break;
        case 'SPRK': if (this.ew[i]) this.ewOpenBlock(i, this.frame * 2 + 1); if (cur === CLNE) this.life[i] = 30; else if (cur && E[cur].conductor && this.life[i] === 0) this.sparkAt(i, V_BAT); else if (POWERED[cur]) this.ewOpenBlock(i, this.frame * 2 + 1); break;
        default:
          if (GAS_OF[t] >= 0) {
            // Gas wird weich ins Feld gemalt (kein Zufall, Dichte fällt zum Rand ab): in vorhandenes Gas gemalt verdichtet es sich
            if (!cur && !(this.ew[i] && !this.ewOpen[i])) this.gf.add(x, y, GAS_OF[t], 0.25 + 1.2 * Math.pow(Math.max(0, 1 - Math.hypot(dx, dy) / (r + 1)), 0.8), E[t].temp);
          } else if (!cur && (r < 2 || rnd() < 0.6 || STATE[t] === S_SOLID)) { this.place(i, t); if (t === FAN || t === LASR) { this.pvx[i] = this.devDx; this.pvy[i] = this.devDy; } if (LOGIC[t]) this.ctype[i] = this.ruleId(rule ?? defaultRule(E[t].key as any)); }
      }
    }
  }

  color(i: number, t: number): [number, number, number] {
    if (t === FRZN || t === MELT || t === VAPR || t === PWDR || t === DSTG) {
      const c = variant(this.ctype[i], this.shade[i]);
      if (t === PWDR) return [c[0] * 0.85 + 15, c[1] * 0.85 + 15, c[2] * 0.85 + 15];
      if (t === FRZN) return [c[0] * 0.6 + 100, c[1] * 0.6 + 100, c[2] * 0.6 + 110];
      return [c[0], c[1], c[2]];
    }
    return variant(t, this.shade[i]);
  }

  /** Weicher Gas-Look wie in TPT: Gase zeichnen in einen niedrig aufgelösten Leuchtpuffer, der geblurrt wird und abklingt */
  updateGlow() {
    const { gw, gh, glow, glowTmp, type, w, h, life } = this;
    for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
      let r = 0, g = 0, b = 0, k = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++, k++) {
        const xx = Math.min(gw - 1, Math.max(0, gx + i)), yy = Math.min(gh - 1, Math.max(0, gy + j));
        const o = (yy * gw + xx) * 3, f = KERNEL[k];
        r += glow[o] * f; g += glow[o + 1] * f; b += glow[o + 2] * f;
      }
      const o = (gy * gw + gx) * 3;
      glowTmp[o] = r * GLOW_DECAY; glowTmp[o + 1] = g * GLOW_DECAY; glowTmp[o + 2] = b * GLOW_DECAY;
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, t = type[i];
      if (false) { const c = E[t].color; glowTmp[(((y / GLOW) | 0) * gw + ((x / GLOW) | 0)) * 3] += c[0] * 0.15; glowTmp[(((y / GLOW) | 0) * gw + ((x / GLOW) | 0)) * 3 + 1] += c[1] * 0.15; glowTmp[(((y / GLOW) | 0) * gw + ((x / GLOW) | 0)) * 3 + 2] += c[2] * 0.15; continue; }
      if (t === ID.NEON) { const o = (((y / GLOW) | 0) * gw + ((x / GLOW) | 0)) * 3, f = (life[i] > 0 ? 1 : 0.18) * GLOW_GAIN; glowTmp[o] += 60 * f; glowTmp[o + 1] += 12 * f; glowTmp[o + 2] += 8 * f; continue; }
      // Glühende Schmelzen (Lava) strahlen leicht
      if ((t === ID.LAVA || t === MELT) && this.temp[i] > 900) {
        const o = (((y / GLOW) | 0) * gw + ((x / GLOW) | 0)) * 3, bb = blackbody(this.temp[i]), f = Math.min(1, (this.temp[i] - 900) / 1200) * 0.05 * GLOW_GAIN;
        glowTmp[o] += bb[0] * f; glowTmp[o + 1] += bb[1] * f; glowTmp[o + 2] += bb[2] * f; continue;
      }
      // Leuchten nur durch Flammen (und Neon) – andere Gase bleiben matt
      if (t !== ID.FIRE) continue;
      const o = (((y / GLOW) | 0) * gw + ((x / GLOW) | 0)) * 3;
      {
        const bb = blackbody(this.temp[i]), f = Math.max(0, Math.min(1, (this.temp[i] - 500) / 1500)) * 0.3 * GLOW_GAIN;
        glowTmp[o] += bb[0] * f; glowTmp[o + 1] += bb[1] * f; glowTmp[o + 2] += bb[2] * f;
      }
    }
    for (let k = 0; k < this.en; k++) {
      const c = E[this.et[k]].color, o = ((((this.ey[k] / GLOW) | 0) * gw) + ((this.ex[k] / GLOW) | 0)) * 3;
      if (o >= 0 && o < glowTmp.length) { const gf = 0.15 * GLOW_GAIN; glowTmp[o] += c[0] * gf; glowTmp[o + 1] += c[1] * gf; glowTmp[o + 2] += c[2] * gf; }
    }
    // zweiter Weichzeichner-Durchgang
    for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
      let r = 0, g = 0, b = 0, k = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++, k++) {
        const xx = Math.min(gw - 1, Math.max(0, gx + i)), yy = Math.min(gh - 1, Math.max(0, gy + j));
        const o = (yy * gw + xx) * 3, f = KERNEL[k];
        r += glowTmp[o] * f; g += glowTmp[o + 1] * f; b += glowTmp[o + 2] * f;
      }
      const o = (gy * gw + gx) * 3;
      glow[o] = r; glow[o + 1] = g; glow[o + 2] = b;
    }
  }

  /** Je Puffer-Zelle vermerken, ob in ihrer 3×3-Umgebung überhaupt Glow bzw. Gasschleier liegt – nur dort wird pro Pixel abgetastet */
  private updateRenderFlags() {
    const { gw, gh, glow, gas } = this, nc = gw * gh;
    if (this.glowD.length !== nc) { this.glowD = new Uint8Array(nc); this.gasD = new Uint8Array(nc); }
    const gl = new Uint8Array(nc), ga = new Uint8Array(nc);
    for (let c = 0; c < nc; c++) { gl[c] = glow[c * 3] + glow[c * 3 + 1] + glow[c * 3 + 2] > 0.3 ? 1 : 0; ga[c] = gas[c * 4 + 3] > 0.004 ? 1 : 0; }
    const { glowD, gasD } = this;
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
      let a = 0, b = 0;
      for (let j = Math.max(0, y - 1); j <= Math.min(gh - 1, y + 1); j++) for (let i = Math.max(0, x - 1); i <= Math.min(gw - 1, x + 1); i++) { a |= gl[j * gw + i]; b |= ga[j * gw + i]; }
      glowD[y * gw + x] = a; gasD[y * gw + x] = b;
    }
  }

  /** Gase physikalisch als Teilchen, grafisch als geglättete Konzentration (zwei Weichzeichner-Durchgänge) */
  updateGas() {
    const { gw, gh, gas, gasTmp, type, w, h } = this;
    gasTmp.fill(0);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, t = type[i];
      if (!t || t === ID.FIRE || STATE[t] !== S_GAS) continue;
      const c = this.color(i, t), o = (((y / GLOW) | 0) * gw + ((x / GLOW) | 0)) * 4;
      gasTmp[o] += c[0]; gasTmp[o + 1] += c[1]; gasTmp[o + 2] += c[2]; gasTmp[o + 3] += 1;
    }
    for (let pass = 0; pass < 2; pass++) {
      const src = pass ? gas : gasTmp, dst = pass ? gasTmp : gas;
      for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
        let r = 0, g = 0, b = 0, a = 0, k = 0;
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++, k++) {
          const xx = gx + i, yy = gy + j;
          if (xx < 0 || yy < 0 || xx >= gw || yy >= gh) continue;
          const o = (yy * gw + xx) * 4, f = KERNEL[k];
          r += src[o] * f; g += src[o + 1] * f; b += src[o + 2] * f; a += src[o + 3] * f;
        }
        const o = (gy * gw + gx) * 4;
        dst[o] = r; dst[o + 1] = g; dst[o + 2] = b; dst[o + 3] = a;
      }
    }
    // Ergebnis liegt in gasTmp → tauschen
    this.gas = gasTmp; this.gasTmp = gas;
  }

  gasAt(x: number, y: number, out: number[]) {
    const { gw, gh, gas } = this;
    const fx = Math.min(gw - 1.001, Math.max(0, (x + 0.5) / GLOW - 0.5)), fy = Math.min(gh - 1.001, Math.max(0, (y + 0.5) / GLOW - 0.5));
    const ix = fx | 0, iy = fy | 0, tx = fx - ix, ty = fy - iy;
    const a = (iy * gw + ix) * 4, b = ix + 1 < gw ? a + 4 : a, d = iy + 1 < gh ? a + gw * 4 : a, e = d + (b - a);
    for (let c = 0; c < 4; c++) out[c] = (gas[a + c] * (1 - tx) + gas[b + c] * tx) * (1 - ty) + (gas[d + c] * (1 - tx) + gas[e + c] * tx) * ty;
  }

  /** Glow bilinear abtasten */
  glowAt(x: number, y: number, out: number[]) {
    const { gw, gh, glow } = this;
    const fx = Math.min(gw - 1.001, Math.max(0, (x + 0.5) / GLOW - 0.5)), fy = Math.min(gh - 1.001, Math.max(0, (y + 0.5) / GLOW - 0.5));
    const ix = fx | 0, iy = fy | 0, tx = fx - ix, ty = fy - iy;
    const a = (iy * gw + ix) * 3, b = ix + 1 < gw ? a + 3 : a, d = iy + 1 < gh ? a + gw * 3 : a, e = d + (b - a);
    for (let c = 0; c < 3; c++) out[c] = (glow[a + c] * (1 - tx) + glow[b + c] * tx) * (1 - ty) + (glow[d + c] * (1 - tx) + glow[e + c] * tx) * ty;
  }

  /** Schneller Pfad mit Zusätzen: Grundfarbe `base` (gepackt) plus Strom/Logik-Tönung, Risse, Nässe, Glut – gleiche Formeln wie der allgemeine Pfad, ohne Arrays und Gleitkomma-Umwege je Pixel */
  private modPx(i: number, t: number, x: number, y: number, base: number): number {
    let r = base & 255, g = (base >> 8) & 255, b = (base >> 16) & 255;
    const lf = this.life[i] > 0;
    if (t === SPRK) { r = r * 0.3 + 178.5; g = g * 0.3 + 157.5; b = b * 0.3 + 98; }
    else if (t === ID.NEON && lf) { r = 255; g = 80; b = 60; }
    else if (this.pwr[i] && CONDT[t]) { r = r * 0.3 + 178.5; g = g * 0.3 + 157.5; b = b * 0.3 + 98; }
    else if (t === ID.SWCH) { if (this.ctype[i] === 1) { r = 150; g = 230; b = 90; } }
    else if (t === ID.CLNE) { const c = this.ctype[i]; if (c) { const cc = E[c].color; r = r * 0.75 + cc[0] * 0.25; g = g * 0.75 + cc[1] * 0.25; b = b * 0.75 + cc[2] * 0.25; } }
    else if (SENST[t] && lf) { r += 50; g += 50; b += 30; }
    else if (LOGIC[t] && lf) { r = r * 0.35 + 165.75; g = g * 0.35 + 165.75; b = b * 0.35 + 143; }
    else if (t === ID.LAMP && lf) { r = 255; g = 240; b = 200; }
    else if (POWERED[t] && lf) { r += 45; g += 45; b += 45; }
    const st = STATE[t], d = this.dmg[i];
    if (d && st === S_SOLID) { let k = 1 - 0.0022 * Math.max(0, d - 40); if (d >= 128 && ((x * 5 + y * 3) & 7) < 2) k *= 0.45; r *= k; g *= k; b *= k; }
    if (this.wet[i] && st === S_POWDER) { const k = 1 - 0.42 * (this.wet[i] / 255); r *= k; g *= k; b *= k; }
    const tt = this.temp[i];
    if (tt > 450) {
      const f = Math.min(1, (tt - 450) / 1100);
      r += (255 - r) * f; g += (110 + f * 80 - g) * f; b += (30 - b) * f;
      if (tt > 1550) { const g2 = Math.min(1, (tt - 1550) / 600); g += (250 - g) * g2; b += (235 - b) * g2; }
    }
    const q = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : (v + 0.5) | 0);
    return (0xff000000 | (q(b) << 16) | (q(g) << 8) | q(r)) >>> 0;
  }

  /** Rohrpixel (kalt, ohne Risse): Kanalfarbe, Flussstreifen, Inhalt – ohne die allgemeine Farbrechnung */
  private pipePx(i: number): number {
    const k = this.pprev[i], sh = this.shade[i];
    let cr = 60 + (k === 1 ? 110 : 0), cg = 62 + (k === 2 ? 110 : 0), cb = 66 + (k === 3 ? 110 : 0);
    if (k) { cr *= k === 1 ? 1 : 0.55; cg *= k === 2 ? 1 : 0.55; cb *= k === 3 ? 1 : 0.55; }
    if (!k && this.pvis[i]) { const sc = STRIPE[this.pdist[i] % 3]; cr = sc[0]; cg = sc[1]; cb = sc[2]; }
    const pt = this.pc[i];
    if (pt) {
      const g2 = pt === FRZN || pt === MELT || pt === VAPR || pt === PWDR || pt === DSTG, sid = g2 ? this.pcc[i] : pt;
      const v = VTAB[sid * 256 + sh] || vfill(sid, sh);
      cr = (v & 255) * 0.92 + 12; cg = ((v >> 8) & 255) * 0.92 + 12; cb = ((v >> 16) & 255) * 0.92 + 12;
    } else { const tr = this.ptr[i] / 255; if (tr > 0) { cr += tr * 55; cg += tr * 55; cb += tr * 60; } }
    const q = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : (v + 0.5) | 0);
    return (0xff000000 | (q(cb) << 16) | (q(cg) << 8) | q(cr)) >>> 0;
  }

  render(data: Uint8ClampedArray, view: View) {
    const { type, temp, shade, life, w } = this;
    const n = type.length;
    if (view === 'normal' && (this.renderN++ & 1) === 0) { this.updateGlow(); this.updateGas(); this.updateRenderFlags(); }
    const gc = [0, 0, 0], gs = [0, 0, 0, 0], fs = [0, 0, 0, 0];
    const PL = Math.log1p(MAX_P);
    if (!this.out32 || this.out32Buf !== data.buffer || this.out32.length !== n) { this.out32 = new Uint32Array(data.buffer, data.byteOffset, n); this.out32Buf = data.buffer; }
    if (this.ldep.length !== n) this.ldep = new Uint8Array(n);
    const ldep = this.ldep;
    const out32 = this.out32, ew = this.ew, wet = this.wet, glowD = this.glowD, gasD = this.gasD, gwid = this.gw, normal = view === 'normal', gfOn = this.gf.active;
    const q8 = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : (v + 0.5) | 0);
    for (let y = 0, i = 0; y < this.h; y++) for (let x = 0; x < w; x++, i++) {
      const t = type[i];
      // Flüssigkeitstiefe = Zahl zusammenhängender Flüssigkeitspixel darüber (eine Rechnung je Pixel, Zeile für Zeile von oben)
      let ld = 0;
      if (STATE[t] === S_LIQUID) {
        // über der Flüssigkeit: Flüssigkeit → Tiefe zählt weiter · Block/Pulver (abgedeckt) → sofort dunkel wie in der Tiefe · Luft/Gas → freie Oberfläche (hell)
        const ua = i >= w ? STATE[type[i - w]] : S_NONE;
        ld = ua === S_LIQUID ? ldep[i - w] + 1 : ua === S_SOLID || ua === S_POWDER ? LCOVER : 0;
        ldep[i] = ld > 255 ? 255 : ld;
      }
      if (normal && !ew[i]) {
        // Schnellpfade: leere Pixel und schlichte Feststoffe/Pulver/Flüssigkeiten ohne Rechnen in Gleitkomma-Arrays
        const gci = ((y / GLOW) | 0) * gwid + ((x / GLOW) | 0);
        if (!t) {
          let r = 13, g = 14, b = 18;
          if (gasD[gci]) { this.gasAt(x, y, gs); if (gs[3] > 0.01) { const a = Math.min(0.85, (gs[3] / (GLOW * GLOW)) * 1.4); r += (gs[0] / gs[3] - r) * a; g += (gs[1] / gs[3] - g) * a; b += (gs[2] / gs[3] - b) * a; } }
          if (gfOn) { this.gf.shadeAt(x, y, fs, this.frame); if (fs[3] > 0.004) { r += (fs[0] - r) * fs[3]; g += (fs[1] - g) * fs[3]; b += (fs[2] - b) * fs[3]; } }
          if (glowD[gci]) { this.glowAt(x, y, gc); r += gc[0]; g += gc[1]; b += gc[2]; }
          out32[i] = 0xff000000 | (q8(b) << 16) | (q8(g) << 8) | q8(r);
          continue;
        }
        const tt = temp[i];
        let p = 0;
        if (FASTCOL[t]) {
          // Feststoff/Pulver/Flüssigkeit: Grundfarbe aus der Tabelle; Zusätze (Glut, Risse, Strom, Logik, nass) wirken auf die gepackte Farbe
          const base = STATE[t] === S_LIQUID ? (LTAB[t * LD + (ld < LD ? ld : LD - 1)] || lfill(t, ld < LD ? ld : LD - 1)) : (VTAB[t * 256 + shade[i]] || vfill(t, shade[i]));
          p = tt <= 450 && !this.dmg[i] && !this.pwr[i] && !ALWAYSMOD[t] && !(LIFECOL[t] && life[i] > 0) && !(wet[i] && STATE[t] === S_POWDER) ? base : this.modPx(i, t, x, y, base);
        } else if (t === ID.LAVA || t === MELT) {
          // Lava/Schmelze: Farbe nur von Temperatur und Schattierung abhängig → Tabelle (2 °C × 32 Schattierungsstufen)
          const ti = tt < 0 ? 0 : tt > 4094 ? 2047 : (tt * 0.5) | 0, sb = shade[i] >> 3;
          p = LAVAT[ti * 32 + sb] || lavafill(ti, sb);
        } else if (t === ID.PIPE && tt <= 450 && !this.dmg[i]) p = this.pipePx(i);
        if (p) {
          if (!glowD[gci]) { out32[i] = p; continue; }
          this.glowAt(x, y, gc);
          out32[i] = 0xff000000 | (q8(((p >> 16) & 255) + gc[2]) << 16) | (q8(((p >> 8) & 255) + gc[1]) << 8) | q8((p & 255) + gc[0]);
          continue;
        }
      }
      let r = 13, g = 14, b = 18;
      const softGas = view === 'normal' && t && t !== ID.FIRE && STATE[t] === S_GAS;
      if (view === 'heat') {
        if (t) [r, g, b] = heatColor(temp[i]);
        else { const hc = heatColor(this.hv[this.cell(x, y)]); r = hc[0] * 0.35; g = hc[1] * 0.35; b = hc[2] * 0.35; }
      } else if (t && !softGas) {
        const st = STATE[t];
        const base = this.color(i, t);
        const v = (shade[i] - 128) / 128;
        let cr = base[0], cg = base[1], cb = base[2];
        if (t === ID.FIRE) {
          const bb = blackbody(temp[i]);
          cr = bb[0]; cg = bb[1] + v * 15; cb = bb[2];
        } else if (t === SPRK) { cr = cr * 0.3 + 255 * 0.7; cg = cg * 0.3 + 225 * 0.7; cb = cb * 0.3 + 140 * 0.7; } // Funke = Leiter unter Strom: gleiches leichtes Warmleuchten wie das Netz, kein gelber Fremdkörper mehr
        else if (st === S_ENERGY) { cr = base[0]; cg = base[1]; cb = base[2]; }
        else if (t === ID.NEON && life[i] > 0) { cr = 255; cg = 80; cb = 60; }
        else if (this.pwr[i] && E[t].conductor) { cr = cr * 0.3 + 255 * 0.7; cg = cg * 0.3 + 225 * 0.7; cb = cb * 0.3 + 140 * 0.7; } // jeder stromführende Leiter verschiebt seine Farbe leicht ins Warme
        else if (t === SWCH && this.ctype[i] === 1) { cr = 150; cg = 230; cb = 90; }
        else if (t === PIPE) { // Rohr wie in TPT: graues Rohr, Kanalfarbe, Inhalt in Teilchenfarbe, Flussspur verblasst, offene Enden markiert
          const k = this.pprev[i];
          cr = 60 + (k === 1 ? 110 : 0); cg = 62 + (k === 2 ? 110 : 0); cb = 66 + (k === 3 ? 110 : 0);
          if (k) { cr *= k === 1 ? 1 : 0.55; cg *= k === 2 ? 1 : 0.55; cb *= k === 3 ? 1 : 0.55; }
          if (!k && this.pvis[i]) { const sc = STRIPE[this.pdist[i] % 3]; cr = sc[0]; cg = sc[1]; cb = sc[2]; } // wachsende bunte Streifen: Reihenfolge rot→grün→blau zeigt die Flussrichtung
          const tr = this.ptr[i] / 255;
          if (this.pc[i]) { const pt = this.pc[i], g2 = pt === FRZN || pt === MELT || pt === VAPR || pt === PWDR || pt === DSTG; const pcol = variant(g2 ? this.pcc[i] : pt, shade[i]); cr = pcol[0] * 0.92 + 12; cg = pcol[1] * 0.92 + 12; cb = pcol[2] * 0.92 + 12; }
          else if (tr > 0) { cr += tr * 55; cg += tr * 55; cb += tr * 60; }
        }
        else if (t === CLNE && this.ctype[i]) { const cc = E[this.ctype[i]].color; cr = cr * 0.75 + cc[0] * 0.25; cg = cg * 0.75 + cc[1] * 0.25; cb = cb * 0.75 + cc[2] * 0.25; }
        else if ((t === TSNS || t === PSNS || t === LSNS) && life[i] > 0) { cr += 50; cg += 50; cb += 30; }
        else if (LOGIC[t] && life[i] > 0) { cr = cr * 0.35 + 255 * 0.65; cg = cg * 0.35 + 255 * 0.65; cb = cb * 0.35 + 220 * 0.65; }
        else if (t === LAMP && life[i] > 0) { cr = 255; cg = 240; cb = 200; }
        else if (POWERED[t] && life[i] > 0) { cr += 45; cg += 45; cb += 45; }
        if (this.dmg[i] && st === S_SOLID) { const d = this.dmg[i]; let k = 1 - 0.0022 * Math.max(0, d - 40); if (d >= 128 && ((x * 5 + y * 3) & 7) < 2) k *= 0.45; cr *= k; cg *= k; cb *= k; } // Risse: Schaden dunkelt, ab 50 % Rissmuster
        if (this.wet[i] && st === S_POWDER) { const k = 1 - 0.42 * (this.wet[i] / 255); cr *= k; cg *= k; cb *= k; } // nasses Pulver ist dunkler
        const tt = temp[i];
        if (t === ID.LAVA || t === MELT) {
          // Lava: Farbe und Helligkeit folgen der Temperatur (Schwarzkörper), erkaltend dunkelrot mit Kruste
          const bb = blackbody(tt), k2 = Math.max(0, Math.min(1, (tt - 700) / 900));
          cr = bb[0] * (0.45 + 0.55 * k2) + v * 12; cg = bb[1] * (0.35 + 0.65 * k2) + v * 8; cb = bb[2] * k2;
        } else if (tt > 450 && st !== S_GAS) {
          // Glühfarbe (Schwarzkörper): dunkelrot → orange → gelb → weiß
          const f = Math.min(1, (tt - 450) / 1100);
          cr += (255 - cr) * f; cg += (110 + f * 80 - cg) * f; cb += (30 - cb) * f;
          if (tt > 1550) { const g2 = Math.min(1, (tt - 1550) / 600); cg += (250 - cg) * g2; cb += (235 - cb) * g2; }
        }
        if (st === S_GAS && view === 'normal') {
          // Flammen halbtransparent – das Leuchten kommt aus dem Glow-Puffer
          // Flamme: heißer Kern (gelb-weiß) deckt stark, kühle Ränder und Spitzen werden dunkelrot und durchsichtig
          const a = t === ID.FIRE ? Math.max(0.12, Math.min(0.92, 0.18 + (tt - 550) / 800 + v * 0.12)) : 0.35;
          if (t === ID.FIRE) { const core = Math.max(0, Math.min(1, (tt - 1000) / 500)); cr = cr * (1 - core * 0.2) + 255 * core * 0.2; cg += (235 - cg) * core * 0.6; cb += (170 - cb) * core * core * 0.7; }
          r += (cr - r) * a; g += (cg - g) * a; b += (cb - b) * a;
        } else { r = cr; g = cg; b = cb; }
      }
      if (view === 'normal') {
        if (!t || softGas) {
          // weiche Gasschwaden aus geglätteter Konzentration
          this.gasAt(x, y, gs);
          if (gs[3] > 0.01) {
            const a = Math.min(0.85, (gs[3] / (GLOW * GLOW)) * 1.4);
            r += (gs[0] / gs[3] - r) * a; g += (gs[1] / gs[3] - g) * a; b += (gs[2] / gs[3] - b) * a;
          }
          // Konzentrationsfeld: Rauch (verschiedene Dichten) und CO₂
          this.gf.shadeAt(x, y, fs, this.frame);
          if (fs[3] > 0.004) { r += (fs[0] - r) * fs[3]; g += (fs[1] - g) * fs[3]; b += (fs[2] - b) * fs[3]; }
        }
        this.glowAt(x, y, gc);
        r += gc[0]; g += gc[1]; b += gc[2];
      } else if (view === 'pressure') {
        const p = this.sample(this.pres, x, y);
        const lp = Math.log1p(Math.abs(p));
        const pc = presColor(Math.sign(p) * lp / PL);
        const k = Math.min(1, lp / 1.2); // kleiner Druck → dunkel
        r = r * 0.35 * (1 - k) + pc[0] * k; g = g * 0.35 * (1 - k) + pc[1] * k; b = b * 0.35 * (1 - k) + pc[2] * k;
      }
      if (this.ew[i] && view !== 'heat') {
        const a = this.ewOpen[i] > 0 ? 0.18 : ((x + y) % 4 === 0 ? 0.95 : 0.8);
        r += (120 - r) * a; g += (130 - g) * a; b += (165 - b) * a;
      }
      out32[i] = 0xff000000 | (q8(b) << 16) | (q8(g) << 8) | q8(r);
    }
    // Strahlungsteilchen über allem zeichnen (fliegen sichtbar durch Materie)
    if (view !== 'heat') for (let k = 0; k < this.en; k++) {
      const x = this.ex[k] | 0, y = this.ey[k] | 0;
      if (x < 0 || y < 0 || x >= w || y >= this.h) continue;
      const o = (y * w + x) * 4, c = E[this.et[k]].color;
      data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2];
    }
  }

  /** Inhalt einer alten Simulation übernehmen (z. B. nach Größenänderung des Fensters) */
  copyFrom(o: Sim) {
    const w = Math.min(this.w, o.w), h = Math.min(this.h, o.h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const a = y * this.w + x, b = y * o.w + x;
      this.type[a] = o.type[b]; this.ctype[a] = o.ctype[b]; this.shade[a] = o.shade[b]; this.temp[a] = o.temp[b];
      this.life[a] = o.life[b]; this.pvx[a] = o.pvx[b]; this.pvy[a] = o.pvy[b]; this.lat[a] = o.lat[b]; this.wet[a] = o.wet[b]; this.dmg[a] = o.dmg[b];
      this.volt[a] = o.volt[b]; this.thr[a] = o.thr[b]; this.pc[a] = o.pc[b]; this.pcc[a] = o.pcc[b]; this.pct[a] = o.pct[b];
      this.pprev[a] = o.pprev[b]; this.pdist[a] = o.pdist[b]; this.pvis[a] = o.pvis[b]; this.pstamp[a] = o.pstamp[b]; this.ew[a] = o.ew[b]; this.ewOpen[a] = o.ewOpen[b];
      if (o.ew[b]) this.ewList.push(a);
      const pn = o.pnext[b];
      if (pn >= 0) { const px = pn % o.w, py = (pn / o.w) | 0; this.pnext[a] = px < this.w && py < this.h ? py * this.w + px : -1; }
    }
    const cw = Math.min(this.cw, o.cw), ch = Math.min(this.ch, o.ch);
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const a = y * this.cw + x, b = y * o.cw + x;
      this.pres[a] = o.pres[b]; this.vx[a] = o.vx[b]; this.vy[a] = o.vy[b]; this.hv[a] = o.hv[b];
    }
    for (let k = 0; k < o.en; k++) if (o.ex[k] < this.w && o.ey[k] < this.h) this.spawnE(o.et[k], o.ex[k] | 0, o.ey[k] | 0, o.evx[k], o.evy[k]);
    this.setRules(o.rules);
    this.gf.copyFrom(o.gf);
    this.wakeAll();
  }

  /** Lokale Gaskonzentration (0..1) in der 5x5-Umgebung – verdünntes Gas wird durchsichtig */
  conc(x: number, y: number) {
    let n = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) continue;
      if (STATE[this.type[ny * this.w + nx]] === S_GAS) n++;
    }
    return n / 25;
  }

  probe(x: number, y: number) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return null;
    const i = y * this.w + x;
    const t = this.type[i];
    const c = this.cell(x, y);
    let key = E[t].key;
    if (t === PWDR) key = `${E[this.ctype[i]].key} (powder)`;
    else if (t === FRZN || t === MELT || t === VAPR) key = `${E[this.ctype[i]].key} (${PHASE_LABEL[PH[t]]})`;
    else if (t === SPRK) key = E[this.ctype[i]].key;
    let info = '';
    if (t === SPRK) info = `U ${this.volt[i].toFixed(0)} V · ρ ${RES[this.ctype[i]]}× Ag`;
    else if (t && E[t].conductor) info = `ρ ${RES[t]}× Ag`;
    else if (t === TSNS) info = `Threshold ${this.thr[i].toFixed(0)} °C`;
    else if (t === PSNS) info = `Threshold ${this.thr[i].toFixed(2)} bar`;
    else if (POWERED[t]) info = this.life[i] > 0 ? `powered ${this.volt[i].toFixed(0)} V` : 'off';
    else if (LOGIC[t]) info = `${describe(this.rules[this.ctype[i]] ?? this.rules[0])} · ${this.life[i] > 0 ? 'ON' : 'off'}`;
    else if (t === SWCH) info = this.ctype[i] ? 'on' : 'off';
    else if (t === CLNE) info = this.ctype[i] ? `clones ${E[this.ctype[i]].name}` : 'empty';
    else if (t === PIPE) info = (this.pc[i] ? `contains ${E[this.pc[i]].name}` : 'pipe') + (this.pprev[i] ? ` · channel ${['', 'red', 'green', 'blue'][this.pprev[i]]}` : '');
    if (t && this.wet[i] > 0 && STATE[t] === S_POWDER) info = (info ? info + ' · ' : '') + `wet ${Math.round((this.wet[i] / 255) * 100)}%`;
    if (t && this.lat[i] > 0.5) {
      const sid = this.sub(i), solid = PH[t] === 0, need = solid ? FUS_MELT[sid] : FUS_FREEZE[sid];
      info = (info ? info + ' · ' : '') + `${solid ? 'melting' : 'freezing'} ${Math.min(99, Math.round((100 * this.lat[i]) / need))}%`;
    }
    if (this.ew[i]) info = (info ? info + ' · ' : '') + (this.ewOpen[i] ? 'E-wall open' : 'E-wall closed');
    if (this.dmg[i] && STATE[t] === S_SOLID) info = (info ? info + ' · ' : '') + `damage ${Math.round(this.dmg[i] / 2.55)} %`;
    if (this.gf.active) GAS_SPECIES.forEach((sp, k) => { const v = this.gf.at(k, x, y); if (v > 0.05) info += (info ? ' · ' : '') + `${E[sp.eid].name.toLowerCase()} ${v.toFixed(1)}`; });
    return { key, temp: t ? this.temp[i] : this.hv[c], pressure: this.sample(this.pres, x, y), density: this.dens(i), info };
  }
}

const HEAT_STOPS: [number, [number, number, number]][] = [
  [-200, [40, 0, 120]], [-20, [0, 80, 255]], [22, [0, 200, 200]], [100, [40, 220, 60]],
  [400, [255, 230, 0]], [1000, [255, 80, 0]], [2500, [255, 255, 255]],
];

function heatColor(t: number): [number, number, number] {
  if (t <= HEAT_STOPS[0][0]) return HEAT_STOPS[0][1];
  for (let k = 1; k < HEAT_STOPS.length; k++) {
    const [t1, c1] = HEAT_STOPS[k];
    if (t <= t1) {
      const [t0, c0] = HEAT_STOPS[k - 1];
      const f = (t - t0) / (t1 - t0);
      return [c0[0] + (c1[0] - c0[0]) * f, c0[1] + (c1[1] - c0[1]) * f, c0[2] + (c1[2] - c0[2]) * f];
    }
  }
  return [255, 255, 255];
}

/** Druckfarbe: −1 (stärkster Unterdruck, Blau) → 0 (Grün) → Gelb → Rot → +1 (höchster Druck, Violett) */
const PRES_STOPS: [number, [number, number, number]][] = [
  [-1, [20, 40, 255]], [-0.35, [0, 170, 255]], [0, [30, 220, 70]], [0.2, [250, 235, 0]],
  [0.45, [255, 40, 0]], [1, [190, 0, 255]],
];
function presColor(u: number): [number, number, number] {
  if (u <= -1) return PRES_STOPS[0][1];
  for (let k = 1; k < PRES_STOPS.length; k++) {
    const [u1, c1] = PRES_STOPS[k];
    if (u <= u1) {
      const [u0, c0] = PRES_STOPS[k - 1];
      const f = (u - u0) / (u1 - u0);
      return [c0[0] + (c1[0] - c0[0]) * f, c0[1] + (c1[1] - c0[1]) * f, c0[2] + (c1[2] - c0[2]) * f];
    }
  }
  return PRES_STOPS[PRES_STOPS.length - 1][1];
}

/** Schwarzkörperfarbe: dunkelrot (~600 °C) → rot → orange → gelb → weiß (>2500 °C) */
const BB_STOPS: [number, [number, number, number]][] = [
  [500, [70, 8, 0]], [800, [170, 25, 0]], [1100, [235, 85, 5]], [1400, [255, 150, 30]],
  [1800, [255, 215, 110]], [2500, [255, 245, 220]], [4000, [235, 240, 255]],
];
function blackbody(t: number): [number, number, number] {
  if (t <= BB_STOPS[0][0]) return BB_STOPS[0][1];
  for (let k = 1; k < BB_STOPS.length; k++) {
    const [t1, c1] = BB_STOPS[k];
    if (t <= t1) {
      const [t0, c0] = BB_STOPS[k - 1], f = (t - t0) / (t1 - t0);
      return [c0[0] + (c1[0] - c0[0]) * f, c0[1] + (c1[1] - c0[1]) * f, c0[2] + (c1[2] - c0[2]) * f];
    }
  }
  return BB_STOPS[BB_STOPS.length - 1][1];
}

/** Deterministisches Rauschen je Position */
function hash(x: number, y: number) { let h = (x * 374761393 + y * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vnoise(x: number, y: number, s: number) {
  const fx = x / s, fy = y / s, ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
  const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
  return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
}
/** Musterwert (0..255) eines neuen Teilchens: feste Strukturen wie in Sandboxels */
function pattern(key: string, x: number, y: number): number {
  const r = hash(x, y);
  switch (key) {
    case 'BRCK': { const row = Math.floor(y / 4), off = row % 2 ? 4 : 0; if (y % 4 === 3 || (x + off) % 9 === 8) return 250; return Math.floor(vnoise(x + row * 31, y, 6) * 120 + r * 60); }
    case 'STNE': case 'GRNT': case 'BASL': {
      const vein = Math.abs(vnoise(x, y, 14) - 0.5) < 0.025; if (vein && key !== 'GRNT') return 245;
      if (key === 'GRNT') return r < 0.12 ? 245 : r < 0.3 ? 10 : 60 + Math.floor(r * 120);
      return Math.floor(vnoise(x, y, 5) * 160 + r * 60 + 20);
    }
    case 'MARB': return Math.abs(vnoise(x + y * 0.5, y, 18) - 0.5) < 0.03 ? 5 : 150 + Math.floor(r * 80);
    case 'COAL': return r < 0.08 ? 250 : r < 0.25 ? 5 : 80 + Math.floor(vnoise(x, y, 4) * 80);
    case 'GLAS': case 'OBSD': return (x + y) % 11 < 2 || (x + y) % 23 === 0 ? 250 : 100 + Math.floor(r * 30);
    case 'WOOD': return Math.floor(128 + Math.sin(y * 0.9 + vnoise(x, y, 8) * 6) * 70 + r * 30 - 15);
    case 'CNCR': case 'ASPH': return r < 0.1 ? 240 : r < 0.2 ? 15 : 100 + Math.floor(r * 50);
    default: return Math.floor(r * 255);
  }
}
/** Schnellpfad-Farbtabelle: Feststoffe, Pulver und Flüssigkeiten ohne Sonderfarbe lesen ihre Farbe als fertig gepackten 32-Bit-Wert (0xAABBGGRR) */
const FASTCOL = new Uint8Array(E.length), LIFECOL = new Uint8Array(E.length), ALWAYSMOD = new Uint8Array(E.length), CONDT = new Uint8Array(E.length), SENST = new Uint8Array(E.length);
{
  const special = new Set<number>([ID.FIRE, FRZN, MELT, VAPR, PWDR, DSTG, ID.LAVA, ID.PIPE]);
  for (const k of [SPRK, ID.SWCH, ID.CLNE]) ALWAYSMOD[k] = 1;
  E.forEach((e, k) => { CONDT[k] = e.conductor ? 1 : 0; });
  for (const k of [ID.TSNS, ID.PSNS, ID.LSNS]) SENST[k] = 1;
  E.forEach((e, k) => {
    const st = STATE[k];
    FASTCOL[k] = (st === S_SOLID || st === S_POWDER || st === S_LIQUID) && !special.has(k) ? 1 : 0;
    LIFECOL[k] = e.conductor || e.semiconductor !== undefined || k === ID.NEON || k === ID.TSNS || k === ID.PSNS || k === ID.LSNS || POWERED[k] || LOGIC[k] ? 1 : 0;
  });
}
/** Lava/Schmelze: Farbe aus Temperatur (2-°C-Stufen) und Schattierung (32 Stufen) – eine Suche statt Schwarzkörper-Rechnung je Pixel */
const LAVAT = new Uint32Array(2048 * 32);
function lavafill(ti: number, sb: number): number {
  const tt = ti * 2 + 1, v = (sb * 8 + 4 - 128) / 128, bb = blackbody(tt), k2 = Math.max(0, Math.min(1, (tt - 700) / 900));
  const q = (x: number) => (x < 0 ? 0 : x > 255 ? 255 : (x + 0.5) | 0);
  const p = (0xff000000 | (q(bb[2] * k2) << 16) | (q(bb[1] * (0.35 + 0.65 * k2) + v * 8) << 8) | q(bb[0] * (0.45 + 0.55 * k2) + v * 12)) >>> 0;
  LAVAT[ti * 32 + sb] = p; return p;
}
const VTAB = new Uint32Array(E.length * 256);
function vfill(sid: number, sh: number): number {
  const c = variant(sid, sh), q = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : (v + 0.5) | 0);
  const p = (0xff000000 | (q(c[2]) << 16) | (q(c[1]) << 8) | q(c[0])) >>> 0;
  VTAB[sid * 256 + sh] = p; return p;
}
/** Flüssigkeitsfarbe nach Tiefe: einheitlich statt Pixelrauschen – Oberfläche hell, nach unten gleichmäßig dunkler (Sättigung bleibt). Eine Tabellensuche je Pixel (Index = Stoff · LD + Tiefe). */
const LD = 40;
/** Tiefe, mit der abgedecktes Wasser (Block darüber) beginnt */
const LCOVER = 20;
const LTAB = new Uint32Array(E.length * LD);
function lfill(sid: number, d: number): number {
  const [r, g, b] = E[sid].color;
  const k = 1 - 0.56 * (1 - Math.exp(-d / 11)); // Tiefe 0 → 1,0 · Tiefe 40 → ~0,46
  const hi = d === 0 ? 34 : d === 1 ? 12 : 0; // heller Oberflächenrand
  const q = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : (v + 0.5) | 0);
  const p = (0xff000000 | (q(b * k + hi) << 16) | (q(g * k + hi) << 8) | q(r * k + hi)) >>> 0;
  LTAB[sid * LD + d] = p; return p;
}
const VCACHE = new Map<number, [number, number, number]>();
/** Farbe eines Stoffs für einen Musterwert – auch Pulver/Schmelze nutzen sie und behalten so ihre Variation */
function variant(sid: number, sh: number): [number, number, number] {
  const key = sid * 256 + sh, hit = VCACHE.get(key); if (hit) return hit;
  const e = E[sid], [r, g, b] = e.color, v = (sh - 128) / 128;
  let c: [number, number, number];
  switch (e.key) {
    case 'BRCK': c = sh >= 245 ? [205, 198, 188] : [r + v * 30, g + v * 20, b + v * 15]; break;
    case 'STNE': case 'BASL': c = sh >= 245 ? [r + 70, g + 65, b + 55] : [r + v * 28 + (sh % 7 === 0 ? 18 : 0), g + v * 26, b + v * 22]; break;
    case 'GRNT': c = sh >= 245 ? [235, 225, 215] : sh <= 10 ? [35, 32, 35] : [r + v * 40 + 15, g + v * 25, b + v * 25]; break;
    case 'MARB': c = sh <= 5 ? [140, 140, 145] : [r + v * 10, g + v * 10, b + v * 10]; break;
    case 'COAL': c = sh >= 250 ? [75, 75, 85] : sh <= 5 ? [12, 12, 14] : [r + v * 10, g + v * 10, b + v * 10]; break;
    case 'GLAS': c = sh >= 250 ? [235, 250, 250] : [r + v * 8, g + v * 8, b + v * 8]; break;
    case 'OBSD': c = sh >= 250 ? [90, 85, 110] : [r + v * 6, g + v * 6, b + v * 8]; break;
    case 'CNCR': case 'ASPH': c = sh >= 240 ? [r + 45, g + 42, b + 38] : sh <= 15 ? [r - 35, g - 35, b - 35] : [r + v * 12, g + v * 12, b + v * 12]; break;
    case 'WATR': case 'SLTW': c = [r + v * 6, g + v * 6, b + v * 6]; break;
    default: c = [r + v * 18, g + v * 18, b + v * 18];
  }
  c = [Math.max(0, Math.min(255, c[0])), Math.max(0, Math.min(255, c[1])), Math.max(0, Math.min(255, c[2]))];
  VCACHE.set(key, c); return c;
}
