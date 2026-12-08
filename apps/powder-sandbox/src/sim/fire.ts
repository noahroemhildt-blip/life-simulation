/**
 * Feuer 1:1 nach dem Powder Toy (Quellcode: src/simulation/elements/FIRE.cpp, WATR.cpp, CO2.cpp, O2.cpp, H2.cpp, COAL.cpp,
 * SMKE.cpp, WOOD.cpp sowie Simulation.cpp: Wärmeleitung, Luftkopplung, Lebensdauer). Methoden der Simulation (Sim), in engine.ts dem Prototyp zugewiesen.
 *
 * Einheiten: Temperatur in °C (Powder Toy: Kelvin, 273,15 abgezogen), Länge in Pixeln, Zeit in Simulationsschritten (Powder Toy: Bilder).
 * Luftzellen sind bei uns CELL = 8 statt 4 Pixel groß; wo das Powder Toy CFDS = 4 / CELL benutzt, steht hier dasselbe CFDS.
 * Druck (pres) und Luftgeschwindigkeit (vx, vy) laufen wie im Powder Toy je Luftzelle; Teilchengeschwindigkeiten sind Pixel je Schritt.
 *
 * Regeln (Powder Toy → hier):
 *  - Eine Flamme (FIRE) ist ein Gaspixel mit Lebensdauer 120–169 (neu) bzw. 180–259 (aus Brennstoff). Pro Schritt −1; bei 0 verschwindet sie;
 *    war sie bei Lebensende kälter als 352 °C (625 K), wird sie vorher zu Rauch (Lebensdauer 250–269). Kein Aschenrest, keine Kohle.
 *  - Zündung: jede Flamme prüft die 24 Pixel im 5×5-Umfeld. Ein brennbarer Nachbar (Flammbarkeit F, 0–1000) fängt mit der Wahrscheinlichkeit
 *    (F + 10·Druck) / 1000 je Schritt Feuer und WIRD selbst zur Flamme (Temperatur 422 °C + F/2, Lebensdauer 180–259). Voraussetzung: die Flamme hat
 *    mindestens ein leeres Nachbarpixel (Luft) – oder der Brennstoff ist explosiv.
 *  - Wärme: mit der Wahrscheinlichkeit 88/250 (Wärmeleitwert der Flamme) gleicht sie sich mit der Luftzelle (4 %) und dann mit allen 8 Nachbarn auf
 *    die gemeinsame Mischtemperatur an (alle Wärmekapazitäten 1).
 *  - Wasser, Salzwasser, CO₂ in den 8 Nachbarpixeln löschen die Flamme sofort; das Löschmittel verschwindet mit 1/30.
 *  - Sauerstoff im 5×5-Umfeld wird zur Flamme (Temperatur + 0…99 °C), Wasserstoff ebenso, die Flamme erreicht dabei 2200 °C.
 *  - Kohle: nur von Flammen angesteckt (1/500 je Schritt und Flamme), brennt dann 99 Schritte lang, setzt dabei jeden Schritt eine Flamme in ein
 *    zufälliges Nachbarpixel und wird zuletzt selbst zur Flamme.
 *  - Bewegung: Geschwindigkeit = 0,2 · alte + 0,9 · Luftgeschwindigkeit der Zelle − 0,1 (Auftrieb, Gravity −0,1); Luft nimmt 4 % · CFDS der
 *    Teilchengeschwindigkeit auf (97 % bleiben) und der Druck steigt je Flamme um 4 · 0,001 · CFDS (HotAir). Blockiert, weicht sie schräg aus (Falldown 1).
 *  - Holz zündet von selbst erst bei 600 °C (873 K), Pflanzen/Methan bei 300 °C, Schießpulver/Nitroglyzerin/Wachs bei 400 °C.
 */
import type { Sim } from './engine';
import { CELL, rnd } from './engine';
import { ELEMENTS as E, ID } from './elements';

/** Umrechnung Luftgeschwindigkeit → Pixel je Schritt (wie in den übrigen Gasen, siehe engine.ts) */
const AIRV = 3;
/** Flammbarkeit aus dem Powder Toy (Flammable, Tausendstel je Schritt und Flamme); eigene Stoffe ohne Entsprechung werden aus unserer Zahl abgeleitet */
const TPT_FLAM: Record<string, number> = { WOOD: 20, PLNT: 20, DUST: 10, OIL: 20, GAS: 600, GUNP: 600, NITR: 1000, WAX: 5, INSL: 7, C4: 1000 };
export const FLAM: number[] = E.map((e) => e.key in TPT_FLAM ? TPT_FLAM[e.key] : e.key === 'COAL' || !e.flammable ? 0 : e.flammable >= 0.8 ? Math.round(e.flammable * 600) : Math.round(10 + e.flammable * 40));
/** Temperatur frisch entzündeter Flammen: R_TEMP + 400 K = 422 °C, dazu F/2 */
export const FIRE_T0 = 422;
/** Luft über dieser Temperatur (°C) glüht als Feuer: freie Pixel der Zelle füllen sich mit Flammen dieser Temperatur. Explosionen heizen die Luft weit darüber (Start 2200 °C+) – so breitet sich der Feuerball mit der heißen Luft vollständig aus */
export const FIRE_AIR_T = 1500;

export const fireMethods = {
  /** Heiße Luft wird zu Feuer (siehe FIRE_AIR_T): je Zelle über der Schwelle füllen sich freie Pixel mit Flammen in der Lufttemperatur */
  fireFromAir(this: Sim) {
    const { cw, ch, hv, w, h, type } = this;
    for (let cy = 0; cy < ch; cy++) for (let cx = 0; cx < cw; cx++) {
      const c = cy * cw + cx, T = hv[c];
      if (T < FIRE_AIR_T) continue;
      const x1 = Math.min(w, (cx + 1) * CELL), y1 = Math.min(h, (cy + 1) * CELL);
      for (let y = cy * CELL; y < y1; y++) for (let x = cx * CELL; x < x1; x++) {
        const i = y * w + x;
        if (type[i] || rnd() > 0.3) continue;
        this.place(i, ID.FIRE, T); this.life[i] = 30 + ((rnd() * 50) | 0);
      }
      this.hv[c] = T - 150; // die Flammen zehren an der Hitze (Feuerball erlischt nach wenigen Schritten), sonst brennt die Luft ewig
    }
  },

  /** Eine Flamme je Schritt (FIRE.cpp, WATR.cpp, CO2.cpp, O2.cpp, H2.cpp). true = Flamme ist weg */
  fireStep(this: Sim, i: number, x: number, y: number): boolean {
    const { type, temp, w, h } = this;
    // Wasser/CO₂ in den 8 Nachbarn löschen; gleichzeitig freie Nachbarpixel zählen (surround_space)
    let space = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx, tn = type[j];
      if (!tn) { space++; continue; }
      if (tn === ID.WATR || tn === ID.SLTW || tn === ID.CO2) {
        type[i] = 0;
        if (rnd() < 1 / 30) type[j] = 0;
        return true;
      }
    }
    // 5×5-Umfeld: Sauerstoff/Wasserstoff werden Flamme, Kohle wird angesteckt, brennbare Stoffe zünden
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx, tn = type[j];
      if (!tn) continue;
      if (tn === ID.OXYG) { temp[i] += rnd() * 100; this.place(j, ID.FIRE, FIRE_T0 + rnd() * 100); continue; }
      if (tn === ID.HYDR) { temp[i] = 2200; this.ignite(j, nx, ny); temp[j] = Math.max(temp[j], FIRE_T0 + rnd() * 100); continue; }
      if (tn === ID.COAL) { if ((this.life[j] === 0 || this.life[j] > 100) && rnd() < 1 / 500) { this.life[j] = 99; this.chg[this.chk(j)] = 1; } continue; }
      const sid = this.sub(j), f = FLAM[sid];
      if (!f) continue;
      if ((space > 0 || E[sid].explosive) && rnd() * 1000 < f + this.pres[this.cell(nx, ny)] * 10) this.ignite(j, nx, ny);
    }
    // Wärmeleitung (Simulation.cpp, TransitionPhase): mit Wahrscheinlichkeit HeatConduct/250 erst die Luftzelle (alpha 0,04), dann alle Nachbarn → Mischtemperatur
    if (rnd() < 88 / 250) {
      const c = this.cell(x, y), d = this.hv[c] - temp[i];
      temp[i] += 0.04 * d; this.hv[c] -= 0.04 * d;
      let sum = temp[i], cnt = 1;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx, tn = type[j];
        if (!tn || tn === ID.WALL) continue;
        sum += temp[j]; cnt++;
      }
      if (cnt > 1) {
        const m = Math.max(-273, sum / cnt);
        temp[i] = m;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx, tn = type[j];
          if (tn && tn !== ID.WALL) temp[j] = m;
        }
      }
    }
    return false;
  },

  /** Kohle (COAL.cpp): lebt mit life 0 (nicht angesteckt) bzw. 100+ ; 1…99 = brennt. Gibt true zurück, wenn das Pixel zur Flamme wurde */
  coalStep(this: Sim, i: number, x: number, y: number): boolean {
    const l = this.life[i];
    if (l <= 0 || l >= 100) return false;
    this.life[i] = l - 1; this.chg[this.chk(i)] = 1; // brennende Kohle hält ihren Bereich wach
    const nx = x + (((rnd() * 3) | 0) - 1), ny = y + (((rnd() * 3) | 0) - 1);
    if (nx >= 0 && ny >= 0 && nx < this.w && ny < this.h && !this.type[ny * this.w + nx]) this.place(ny * this.w + nx, ID.FIRE, FIRE_T0);
    if (this.life[i] <= 0) { this.place(i, ID.FIRE, FIRE_T0); return true; }
    return false;
  },

  /** Bewegung der Flamme (Element_FIRE: Advection 0,9 · AirDrag 0,04·CFDS · AirLoss 0,97 · Loss 0,2 · Gravity −0,1 · HotAir 0,001·CFDS · Falldown 1) */
  fireMove(this: Sim, i: number, x: number, y: number) {
    const c = this.cell(x, y), CFDS = 4 / CELL; // erst hier: CELL kommt aus engine.ts (zyklischer Import, beim Laden noch nicht gesetzt)
    // Rückwirkung auf die Luft: je Zelle gleich stark wie im Powder Toy (CFDS² wegen 4× so vieler Pixel je Zelle; Luftgeschwindigkeit ist 1/AIRV der Pixelgeschwindigkeit)
    // – sonst ist die Rückkopplung Luft → Flamme → Luft größer als 1 und die Strömung schaukelt sich auf
    this.vx[c] = this.vx[c] * 0.97 + 0.04 * CFDS * CFDS * this.pvx[i] / AIRV;
    this.vy[c] = this.vy[c] * 0.97 + 0.04 * CFDS * CFDS * this.pvy[i] / AIRV;
    this.pres[c] += 4 * 0.001 * CFDS * CFDS; // je Zelle gleich viel Druck wie im Powder Toy: unsere Zelle fasst (8/4)² = 4× so viele Pixel
    this.pvx[i] = this.pvx[i] * 0.2 + 0.9 * AIRV * this.vx[c];
    this.pvy[i] = this.pvy[i] * 0.2 + 0.9 * AIRV * this.vy[c] - 0.1;
    // Unterpixel-Bewegung: Teilchen haben keine Gleitkommaposition, also rücken sie mit der Wahrscheinlichkeit des Bruchteils ein Pixel weiter
    const vx = this.pvx[i], vy = this.pvy[i];
    const mx = vx < 0 ? -((-vx + rnd()) | 0) : (vx + rnd()) | 0, my = vy < 0 ? -((-vy + rnd()) | 0) : (vy + rnd()) | 0;
    const steps = Math.max(Math.abs(mx), Math.abs(my));
    if (!steps) return;
    let cx = x, cy = y, cur = i, px = 0, py = 0;
    for (let k = 1; k <= steps; k++) {
      const ix = Math.round(mx * k / steps), iy = Math.round(my * k / steps), dx = ix - px, dy = iy - py;
      px = ix; py = iy;
      if (!dx && !dy) continue;
      const j = this.tryMove(cur, cx, cy, dx, dy);
      if (j >= 0) { if (!this.type[j]) return; cur = j; cx += dx; cy += dy; continue; }
      // blockiert: schräg ausweichen (Powder Toy: Falldown 1, erst quer zur Bewegung nach der einen, dann der anderen Seite)
      const r = rnd() < 0.5 ? -1 : 1;
      let ax = vx - vy * r, ay = vy + vx * r;
      const mv = Math.max(Math.abs(ax), Math.abs(ay));
      if (mv > 0.01) {
        ax /= mv; ay /= mv;
        const sx = Math.round(ax), sy = Math.round(ay);
        if ((sx || sy) && this.tryMove(cur, cx, cy, sx, sy) >= 0) return;
        const bx = Math.round(ay * r), by = Math.round(-ax * r);
        if (bx || by) this.tryMove(cur, cx, cy, bx, by);
      }
      return;
    }
  },
};
