/** Luft: grobes Gitter (Druck, Strömung, Temperatur), Beschriftung geschlossener Räume, Wärmeausdehnung. Methoden der Simulation (Sim), in engine.ts dem Prototyp zugewiesen. */
import type { Sim } from './engine';
import { ADV_DIST, AREA, SCALE, AIR_PLOSS, AIR_TSTEPP, AIR_TSTEPV, AIR_VADV, AIR_VLOSS, AMBIENT, CELL, KERNEL, MAX_P, MIN_P, SPARSE_Q, VORTICITY, airCfg } from './engine';

export const airMethods = {
  vort(this: Sim, c: number) {
    const { vx, vy, block, cw } = this;
    const dvydx = block[c] || block[c + 1] || block[c - 1] ? 0 : vy[c + 1] - vy[c - 1];
    const dvxdy = block[c] || block[c + cw] || block[c - cw] ? 0 : vx[c + cw] - vx[c - cw];
    return (dvydx - dvxdy) * 0.5;
  },

  /** Zusammenhängende Luftzellen bestimmen (4er-Nachbarschaft); nur aktiv geöffnete Weltränder entlüften. */
  labelAir(this: Sim) {
    const { cw, ch, block, openEdges } = this, n = cw * ch;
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
        if ((openEdges.walls && (x <= 2 || x >= cw - 3)) || (openEdges.ceil && y <= 2) || (openEdges.floor && y >= ch - 3)) isOpen = 1;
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
    // (Fenster = 5×5 frühere Zellen = ±2·SCALE feine Zellen; Summentabelle, Ergebnis in früheren Zellen gezählt)
    const nbA = this.airNb; nbA.fill(255);
    const sat = new Int32Array((cw + 1) * (ch + 1)), sw = cw + 1;
    for (let y = 0; y < ch; y++) { let row = 0; for (let x = 0; x < cw; x++) { row += block[y * cw + x]; sat[(y + 1) * sw + x + 1] = sat[y * sw + x + 1] + row; } }
    const Rn = 2 * SCALE, M = 3 * SCALE;
    for (let y = M; y < ch - M; y++) for (let x = M; x < cw - M; x++) {
      const nb = sat[(y + Rn + 1) * sw + x + Rn + 1] - sat[(y - Rn) * sw + x + Rn + 1] - sat[(y + Rn + 1) * sw + x - Rn] + sat[(y - Rn) * sw + x - Rn];
      nbA[y * cw + x] = Math.min(254, Math.round(nb / AREA));
    }
    this.airLabFrame = this.frame;
  },

  /** Druck und Wind aus: keine Strömung und kein Druck; nur die Lufttemperatur gleicht sich noch durch Wärmeleitung aus (sonst bliebe die Wärme an Ort und Stelle stehen) */
  airOff(this: Sim) {
    const { cw, ch, hv, ohv, block } = this;
    this.pres.fill(0); this.vx.fill(0); this.vy.fill(0);
    for (let y = 1; y < ch - 1; y++) for (let x = 1; x < cw - 1; x++) {
      const c = y * cw + x;
      if (block[c]) { ohv[c] = hv[c]; continue; }
      let s = 0, n = 0;
      if (!block[c - 1]) { s += hv[c - 1]; n++; } if (!block[c + 1]) { s += hv[c + 1]; n++; }
      if (!block[c - cw]) { s += hv[c - cw]; n++; } if (!block[c + cw]) { s += hv[c + cw]; n++; }
      const h = hv[c];
      ohv[c] = h + (n ? (s / n - h) * 0.2 : 0) + (AMBIENT - h) * 0.0005;
    }
    for (let y = 1; y < ch - 1; y++) for (let x = 1; x < cw - 1; x++) hv[y * cw + x] = ohv[y * cw + x];
    for (let x = 0; x < cw; x++) { hv[x] = AMBIENT; hv[(ch - 1) * cw + x] = AMBIENT; }
    for (let y = 0; y < ch; y++) { hv[y * cw] = AMBIENT; hv[y * cw + cw - 1] = AMBIENT; }
  },

  updateAir(this: Sim) {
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
  },

  /** Wärmeausdehnung: steigt die Lufttemperatur einer Zelle, steigt ihr Druck (ideales Gas bei festem Volumen: ΔP/P = ΔT/T); sinkt sie, sinkt der Druck.
   *  Vor der Druckbilanz geschlossener Räume, damit der Druckaufbau dort erhalten bleibt; in offenen Räumen gleicht er sich über die Strömung aus. */
  thermalPressure(this: Sim) {
    const { hv, pres, block } = this, k = airCfg.thermal / (AMBIENT + 273.15);
    let hp = this.hvPrev;
    if (hp.length !== hv.length) { this.hvPrev = hp = Float32Array.from(hv); return; }
    for (let c = 0; c < hv.length; c++) {
      const h = hv[c], d = h - hp[c]; hp[c] = h;
      // Stadt: langsame Erwärmung (Brand) entweicht durch Ritzen und baut keinen Druck auf; nur Explosionshitze zählt
      if (d !== 0 && !block[c] && (!this.city || d > 60 || d < -60)) { const p = pres[c] + k * d; pres[c] = p > MAX_P ? MAX_P : p < MIN_P ? MIN_P : p; }
    }
  },

  /** Wandkarte mit der beim letzten Beschriften gemerkten vergleichen (und bei Abweichung sofort übernehmen) */
  sameBlock(this: Sim) {
    const b = this.block, k = this.airBlk;
    for (let c = 0; c < b.length; c++) if (b[c] !== k[c]) { k.set(b); return false; }
    return true;
  },

  /** Alle Zellen praktisch in Ruhe? Dann kann der Luftschritt komplett entfallen */
  airQuiet(this: Sim) {
    const { pres, vx, vy, hv } = this, n = pres.length;
    let loud = false, calm = true;
    for (let c = 0; c < n; c++) {
      const p = pres[c], u = vx[c], v = vy[c], h = hv[c] - AMBIENT;
      if (p > 0.004 || p < -0.004 || u > 0.004 || u < -0.004 || v > 0.004 || v < -0.004 || h > 0.2 || h < -0.2) {
        loud = true;
        if (p > 0.02 || p < -0.02 || u > 0.02 || u < -0.02 || v > 0.02 || v < -0.02 || h > 0.2 || h < -0.2) { calm = false; break; }
      }
    }
    if (!loud) { this.airCalm = 0; return true; }
    // Nur noch schwaches Restrauschen (z. B. abklingender Wind nach fallendem Sand): nach 60 Luftschritten (wenige Bilder) auf null setzen,
    // damit die Luft ganz ruhen kann und nicht minutenlang weiterrechnet
    if (!calm) { this.airCalm = 0; return false; }
    if (++this.airCalm < 60 * 1) return false;
    this.airCalm = 0;
    for (let c = 0; c < n; c++) {
      if (pres[c] < 0.02 && pres[c] > -0.02) pres[c] = 0;
      if (vx[c] < 0.02 && vx[c] > -0.02) vx[c] = 0;
      if (vy[c] < 0.02 && vy[c] > -0.02) vy[c] = 0;
    }
    return true;
  },

  airSpans(this: Sim) {
    const { cw, ch, pres, vx, vy, hv } = this, B = this.spanBuf;
    if (B.rmin.length !== ch) { B.rmin = new Int32Array(ch); B.rmax = new Int32Array(ch); for (const k of [B.f, B.vort, B.vel, B.pres]) { k.lo = new Int32Array(ch); k.hi = new Int32Array(ch); } }
    const { rmin, rmax } = B;
    let mx = 0;
    for (let y = 0; y < ch; y++) {
      let a = cw, b = -1; const r = y * cw;
      for (let x = 0; x < cw; x++) {
        const c = r + x, p = pres[c], u = vx[c], v = vy[c], h = hv[c] - AMBIENT;
        const q = Math.max(p < 0 ? -p : p, u < 0 ? -u : u, v < 0 ? -v : v, (h < 0 ? -h : h) * 0.05); if (q > mx) mx = q;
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
    this.airMax = mx;
    return B;
  },

  airTmp(this: Sim, n: number) { if (this.airScratch.length < n) this.airScratch = new Float64Array(n); this.airScratch.fill(0, 0, n); return this.airScratch; },

  airStep(this: Sim) {
    const NEGP = 0.9 ** (1 / SCALE); // (erst hier: SCALE kommt aus engine.ts, zyklischer Import)
    const { cw, ch, pres: pv, vx, vy, hv, block, openEdges } = this;
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      if (x > 1 && x < cw - 2 && y > 1 && y < ch - 2) continue;
      const c = y * cw + x;
      const ix = Math.min(cw - 3, Math.max(2, x)), iy = Math.min(ch - 3, Math.max(2, y));
      const inner = iy * cw + ix;
      const openX = x < 2 || x >= cw - 2 ? openEdges.walls : undefined;
      const openY = y < 2 ? openEdges.ceil : y >= ch - 2 ? openEdges.floor : undefined;
      const isOpen = openX === true || openY === true;
      const dampX = openX === true ? (x === 0 || x === cw - 1 ? 0 : 0.25) : 1;
      const dampY = openY === true ? (y === 0 || y === ch - 1 ? 0 : 0.25) : 1;
      pv[c] = pv[inner] * Math.min(dampX, dampY);
      vx[c] = openX === undefined ? vx[inner] : openX ? vx[inner] : -vx[inner];
      vy[c] = openY === undefined ? vy[inner] : openY ? vy[inner] : -vy[inner];
      hv[c] = isOpen ? hv[inner] * 0.5 + AMBIENT * 0.5 : hv[inner];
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
      // starke Stoßwellen verlieren weniger als leises Rauschen: so tragen große Ladungen ihren Druck weiter als kleine
      pv[c] = pv[c] * (this.city && (pv[c] > 2 || pv[c] < -2) ? 0.99 : AIR_PLOSS) + dp * AIR_TSTEPP * 0.5;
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
      if (pf | lf) { const k = 1 - (airCfg.porous * (pf / (CELL * CELL)) + airCfg.porousLiq * (lf / (CELL * CELL))) / SCALE; vx[c] *= k; vy[c] *= k; }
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
        this.ovx[c] = vx[c] * AIR_VLOSS; this.ovy[c] = vy[c] * AIR_VLOSS; this.opv[c] = pv[c] * AIR_PLOSS; this.ohv[c] = hv[c] + (AMBIENT - hv[c]) * (0.0005 / SCALE);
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
        dx += (VORTICITY / 5 / SCALE) * airCfg.swirl * (dwy / norm) * wv;
        dy += (VORTICITY / 5 / SCALE) * airCfg.swirl * (-dwx / norm) * wv;
        dy -= Math.min(0.01, (hv[c] - AMBIENT) / 10000) / SCALE; // Boussinesq-Konvektion
      }
      if (block[c]) dh = hv[c];
      ovx[c] = Math.max(-MAX_P, Math.min(MAX_P, dx));
      ovy[c] = Math.max(-MAX_P, Math.min(MAX_P, dy));
      opv[c] = Math.max(MIN_P, Math.min(MAX_P, dp < 0 ? dp * NEGP : dp)); // Unterdruck schwächer, absolutes Vakuum = −1 bar
      ohv[c] = dh + (AMBIENT - dh) * (0.0005 / SCALE);
      }
    }
    this.vx = ovx; this.ovx = vx; this.vy = ovy; this.ovy = vy;
    this.pres = opv; this.opv = pv; this.hv = ohv; this.ohv = hv;
  },
};
