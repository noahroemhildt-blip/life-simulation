/** Spielstand der Kampagne: freigeschaltete Stoffe, erledigte Aufgaben, Forschung, Spielerprofile (lokal im Browser) */
import { ELEMENTS } from '../sim/elements';
import { BUNDLES, CHAPTERS, MISSIONS, START, Bundle, GameEvent, Mission, rankOf } from './missions';

export type Mode = 'campaign' | 'sandbox';

export interface Progress {
  done: string[];          // erledigte Aufgaben
  bought: string[];        // gekaufte Forschungs-Bündel
  rp: number;              // Forschungspunkte insgesamt verdient
  spent: number;           // davon ausgegeben
  ev: GameEvent[];         // gemerkte Ereignisse (nur solche, die eine offene Aufgabe braucht)
  tutorialSeen: boolean;
}
export const freshProgress = (): Progress => ({ done: [], bought: [], rp: 0, spent: 0, ev: [], tutorialSeen: false });

const byKey = new Map(ELEMENTS.map((e) => [e.key, e]));
export const catOf = (key: string) => byKey.get(key)?.cat;

export const doneInChapter = (p: Progress, ch: number) => MISSIONS.filter((m) => m.chapter === ch && p.done.includes(m.id)).length;
export const chapterTotal = (ch: number) => MISSIONS.filter((m) => m.chapter === ch).length;
export const chapterDone = (p: Progress, ch: number) => doneInChapter(p, ch) >= chapterTotal(ch);
/** Kapitel offen, wenn genug Aufgaben des vorherigen erledigt sind (Kapitel 1 immer) */
export const chapterOpen = (p: Progress, ch: number): boolean => ch <= 1 || (chapterOpen(p, ch - 1) && doneInChapter(p, ch - 1) >= (CHAPTERS[ch - 1]?.requires ?? 0));

/** Alle freigeschalteten Stoffe (Kampagne) */
export function unlockedSet(p: Progress): Set<string> {
  const u = new Set<string>(START);
  for (const c of CHAPTERS) {
    if (!chapterOpen(p, c.id)) continue;
    c.gift.forEach((k) => u.add(k));
    if (chapterDone(p, c.id)) for (const e of ELEMENTS) if (!e.hidden && c.completeCats.includes(e.cat)) u.add(e.key);
  }
  for (const m of MISSIONS) if (p.done.includes(m.id)) m.unlock.forEach((k) => u.add(k));
  for (const b of BUNDLES) if (p.bought.includes(b.id)) { b.keys.forEach((k) => u.add(k)); for (const e of ELEMENTS) if (!e.hidden && b.cats.includes(e.cat)) u.add(e.key); }
  return u;
}

export const rpAvailable = (p: Progress) => p.rp - p.spent;
export const xpOf = (p: Progress) => p.rp;
export const rankName = (p: Progress) => rankOf(xpOf(p));
export const bundleOpen = (p: Progress, b: Bundle) => chapterOpen(p, b.requires);
export const canBuy = (p: Progress, b: Bundle) => !p.bought.includes(b.id) && bundleOpen(p, b) && rpAvailable(p) >= b.cost;

/** Aufgaben, die gerade machbar sind (Kapitel offen, noch nicht erledigt) */
export const availableMissions = (p: Progress): Mission[] => MISSIONS.filter((m) => !p.done.includes(m.id) && chapterOpen(p, m.chapter));
/** Aktuelle Hauptaufgabe: die erste offene Aufgabe in Reihenfolge der Liste */
export const currentMission = (p: Progress): Mission | null => availableMissions(p)[0] ?? null;

/** Alle Stoffe der Palette, die es in der Kampagne irgendwann gibt (für den Test: nichts bleibt unerreichbar) */
export function reachableAll(): Set<string> {
  const p: Progress = { ...freshProgress(), done: MISSIONS.map((m) => m.id), bought: BUNDLES.map((b) => b.id) };
  return unlockedSet(p);
}

/** Welche Ereignisse braucht eine der offenen Aufgaben noch? */
export function neededEvents(p: Progress): Set<GameEvent> {
  const out = new Set<GameEvent>();
  const walk = (c: Mission['cond']) => { if (c.t === 'event') out.add(c.name); else if (c.t === 'all') c.of.forEach(walk); };
  availableMissions(p).forEach((m) => walk(m.cond));
  return out;
}

/* ───────────── Speicher: Profile im Browser (kein Konto auf einem Server) ───────────── */
export interface Profile { id: string; name: string; progress: Progress; mode: Mode; created: number }
const KEY = 'cellsibar.profiles.v1', CUR = 'cellsibar.profile.current';

export function loadProfiles(): Profile[] {
  try {
    const a = JSON.parse(localStorage.getItem(KEY) || '[]');
    if (!Array.isArray(a)) return [];
    return a.filter((p) => p && typeof p.id === 'string' && typeof p.name === 'string' && p.progress).map((p): Profile => ({
      id: p.id, name: String(p.name).slice(0, 24), mode: p.mode === 'sandbox' ? 'sandbox' : 'campaign', created: Number(p.created) || 0,
      progress: { ...freshProgress(), ...p.progress, done: Array.isArray(p.progress.done) ? p.progress.done.filter((x: unknown) => typeof x === 'string') : [], bought: Array.isArray(p.progress.bought) ? p.progress.bought.filter((x: unknown) => typeof x === 'string') : [], ev: Array.isArray(p.progress.ev) ? p.progress.ev : [] },
    }));
  } catch { return []; }
}
export function saveProfiles(list: Profile[]) { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* kein Speicher */ } }
export const currentProfileId = () => { try { return localStorage.getItem(CUR); } catch { return null; } };
export const setCurrentProfileId = (id: string | null) => { try { if (id) localStorage.setItem(CUR, id); else localStorage.removeItem(CUR); } catch { /* ignore */ } };
export function newProfile(name: string): Profile {
  return { id: Math.random().toString(36).slice(2, 10) + Date.now().toString(36), name: name.trim().slice(0, 24) || 'Player', progress: freshProgress(), mode: 'campaign', created: Date.now() };
}
