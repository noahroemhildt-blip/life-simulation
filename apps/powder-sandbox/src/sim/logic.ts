/** Logik-Bauteile: konfigurierbare Regeln (IF, Timer, Verzögerung, NOT). Die Regel steckt nicht im Pixel, sondern in einer Tabelle
 *  der Welt; der Pixel (ctype) verweist nur auf ihre Nummer. So bleiben Pixel klein und gleiche Regeln teilen sich einen Eintrag. */
export type LogicKind = 'IF' | 'TIMR' | 'DLAY' | 'NOT' | 'WIFI';
export type CondSrc = 'temp' | 'pressure' | 'volt' | 'powered' | 'touch' | 'neighbors' | 'airspeed' | 'wet';
export type Op = '>' | '<' | '=' | '>=' | '<=' | '!=';

export interface Cond { src: CondSrc; /** Stoff-Schlüssel bei „berührt“ */ key?: string; op: Op; val: number | boolean }
export interface Rule { kind: LogicKind; a: Cond; join?: 'and' | 'or'; b?: Cond; /** Ausgangsspannung */ out: number; /** Timer-Halbperiode / Verzögerung in Schritten */ n: number }

export const LOGIC_KINDS: LogicKind[] = ['IF', 'TIMR', 'DLAY', 'NOT', 'WIFI'];
export const MAX_CHANNEL = 99;
export const VOLTAGES = [10, 25, 50, 100, 150, 200];
export const OPS: Op[] = ['>', '<', '=', '>=', '<=', '!='];
export const MAX_RULES = 64;

export const SOURCES: { id: CondSrc; label: string; bool: boolean; unit: string; def: number | boolean }[] = [
  { id: 'temp', label: 'Temperature', bool: false, unit: '°C', def: 100 },
  { id: 'pressure', label: 'Air pressure', bool: false, unit: 'bar', def: 2 },
  { id: 'volt', label: 'Connected voltage', bool: false, unit: 'V', def: 50 },
  { id: 'powered', label: 'Input powered', bool: true, unit: '', def: true },
  { id: 'touch', label: 'Touches material', bool: true, unit: '', def: true },
  { id: 'neighbors', label: 'Touching pixels', bool: false, unit: '', def: 4 },
  { id: 'airspeed', label: 'Air speed', bool: false, unit: '', def: 1 },
  { id: 'wet', label: 'Wetness nearby', bool: false, unit: '%', def: 30 },
];
export const isBool = (s: CondSrc) => SOURCES.find((x) => x.id === s)?.bool ?? false;

export function defaultCond(src: CondSrc = 'temp'): Cond {
  const i = SOURCES.find((x) => x.id === src)!;
  return { src, op: i.bool ? '=' : '>', val: i.def, ...(src === 'touch' ? { key: 'WATR' } : {}) };
}
export function defaultRule(kind: LogicKind): Rule {
  return { kind, a: defaultCond(kind === 'IF' ? 'temp' : 'powered'), out: 100, n: kind === 'TIMR' ? 30 : kind === 'DLAY' ? 10 : 1 }; /* WIFI: n = Kanal */
}

const condText = (c: Cond) => {
  const s = SOURCES.find((x) => x.id === c.src)!;
  const l = c.src === 'touch' ? `touches ${c.key}` : s.label.toLowerCase();
  return s.bool ? `${l} ${c.op === '!=' ? '≠' : '='} ${c.val ? 'true' : 'false'}` : `${l} ${c.op === '>=' ? '≥' : c.op === '<=' ? '≤' : c.op === '!=' ? '≠' : c.op} ${c.val}${s.unit ? ' ' + s.unit : ''}`;
};
export function describe(r: Rule): string {
  if (r.kind === 'TIMR') return `timer ${r.n} on / ${r.n} off → ${r.out} V`;
  if (r.kind === 'DLAY') return `delay ${r.n} steps → ${r.out} V`;
  if (r.kind === 'WIFI') return `wifi channel ${r.n} → ${r.out} V`;
  if (r.kind === 'NOT') return `NOT input → ${r.out} V`;
  return `if ${condText(r.a)}${r.join && r.b ? ` ${r.join.toUpperCase()} ${condText(r.b)}` : ''} → ${r.out} V`;
}

function cleanCond(c: any, elementKeys: Set<string>): Cond | null {
  const s = SOURCES.find((x) => x.id === c?.src);
  if (!s || !OPS.includes(c.op)) return null;
  if (s.bool) { if (typeof c.val !== 'boolean') return null; }
  else if (typeof c.val !== 'number' || !Number.isFinite(c.val)) return null;
  if (c.src === 'touch' && !elementKeys.has(c.key)) return null;
  return { src: c.src, op: c.op, val: c.val, ...(c.src === 'touch' ? { key: c.key } : {}) };
}
/** Prüft eine Regel aus einer Speicherdatei; null = ungültig */
export function sanitizeRule(r: any, elementKeys: Set<string>): Rule | null {
  if (!r || !LOGIC_KINDS.includes(r.kind)) return null;
  const a = cleanCond(r.a, elementKeys);
  if (!a || typeof r.out !== 'number' || !Number.isFinite(r.out) || typeof r.n !== 'number' || !Number.isFinite(r.n)) return null;
  const out: Rule = { kind: r.kind, a, out: Math.max(1, Math.min(1000, r.out)), n: Math.max(1, Math.min(r.kind === 'WIFI' ? MAX_CHANNEL : 31, Math.round(r.n))) };
  if ((r.join === 'and' || r.join === 'or') && r.b) { const b = cleanCond(r.b, elementKeys); if (b) { out.join = r.join; out.b = b; } }
  return out;
}
