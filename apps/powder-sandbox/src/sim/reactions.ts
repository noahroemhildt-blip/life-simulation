/** Reaktionen: Stoffpaare, Alkalimetalle in Wasser, Valenzmodell mit Pixeln und Feldgasen, Zünden, Explosionen, Elektrolyse. Methoden der Simulation (Sim), in engine.ts dem Prototyp zugewiesen. */
import type { Sim } from './engine';
import { ARX, CELL, CHEM_P, CLNE, FIELD_REACTIVE, FUEL_BY_ID, IRNP, MELT, NEUT, PIPE, PWDR, STATE, SYM_OF, S_GAS, S_SOLID, V_BAT, WRX, gasBurn, rnd, vreact } from './engine';
import { ID, ELEMENTS as E } from './elements';
import type { WaterRx } from './reactivity';
import { GAS_OF } from './gasfield';
import { FIRE_T0, FLAM } from './fire';

export const reactMethods = {
  react(this: Sim, i: number, x: number, y: number, t: number, n: number): boolean {
    const { type, temp } = this;
    const tn = type[n];
    if (!tn) return false;
    const nx = n % this.w, ny = (n / this.w) | 0;
    const wr = WRX[t];
    if (wr && (tn === ID.WATR || tn === ID.SLTW) && this.waterReact(i, x, y, t, n, nx, ny, wr)) return true;
    switch (t) {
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
  },

  /** Alkali-/Erdalkalimetall im Wasser: Metall → Hydroxid, ein Teil des Wassers → Wasserstoff, Reaktionswärme erhitzt das Wasser (Dampf), je nach Metall
   *  entzündet sich der Wasserstoff (K) oder es kommt zur Explosion (Rb, Cs) */
  waterReact(this: Sim, i: number, x: number, y: number, t: number, n: number, nx: number, ny: number, wr: WaterRx): boolean {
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
  },

  /** Valenzmodell (valence.ts): zwei Elemente verbinden sich ab ihrer Zündtemperatur, die Reaktionswärme heizt das Produkt */
  valenceReact(this: Sim, i: number, x: number, y: number, t: number, n: number, tn: number): boolean {
    const r = vreact(t, tn);
    if (!r) return false;
    const T = (this.temp[i] + this.temp[n]) * 0.5;
    // Kontakt mit Sauerstoff-Pixeln: Alkali-/Erdalkalimetalle laufen unter ihrer Zündtemperatur nur langsam an
    const ar = tn === ID.OXYG ? ARX[t] : t === ID.OXYG ? ARX[tn] : undefined;
    if (ar ? rnd() >= (T >= ar.ignitC ? 0.25 : ar.room) : T < r.tact || rnd() > 0.25 * Math.min(1, 0.1 + (T - r.tact) / 120)) return false;
    this.place(i, r.prod, T + (ar && T < ar.ignitC ? r.dT * 0.03 : r.dT));
    if (r.cat) this.ctype[i] = r.cat;
    // Masse bleibt erhalten: beide Edukt-Pixel werden zum Produkt (1 + 1 → 2), die Wärme verteilt sich auf beide
    this.place(n, r.prod, T + (ar && T < ar.ignitC ? r.dT * 0.03 : r.dT));
    if (r.cat) this.ctype[n] = r.cat;
    this.moved[n] = this.frame;
    this.moved[i] = this.frame;
    if (STATE[r.prod] === S_GAS) this.addPressure(x, y, Math.min(2, r.dT / 600));
    return true;
  },

  /** Valenzmodell mit Feldgasen: ein Element-Pixel reagiert mit Sauerstoff, Chlor oder Wasserstoff aus seiner Zelle */
  fieldReact(this: Sim, i: number, x: number, y: number, t: number): boolean {
    const T = this.temp[i];
    for (let k = 0; k < FIELD_REACTIVE.length; k++) {
      const ge = FIELD_REACTIVE[k], r = vreact(t, ge);
      if (!r) continue;
      // Alkali-/Erdalkalimetalle: unter der Zündtemperatur nur Anlaufen (Oxidhaut), darüber Verbrennung
      const ar = ge === ID.OXYG ? ARX[t] : undefined;
      if (ar ? rnd() >= (T >= ar.ignitC ? 0.12 : ar.room) : T < r.tact || rnd() > 0.12 * Math.min(1, 0.1 + (T - r.tact) / 120)) continue;
      const sp = GAS_OF[ge];
      if (sp < 0) continue;
      // Gas liegt nur in freien Zellen: das eigene Pixel und die vier Nachbarn absuchen
      let gx = -1, gy = -1;
      for (let q = 0; q < 5 && gx < 0; q++) {
        const qx = x + (q === 1 ? 1 : q === 2 ? -1 : 0), qy = y + (q === 3 ? 1 : q === 4 ? -1 : 0);
        if (qx >= 0 && qy >= 0 && qx < this.w && qy < this.h && this.gf.at(sp, qx, qy) >= 0.2) { gx = qx; gy = qy; }
      }
      if (gx < 0) continue;
      this.gf.take(sp, gx, gy, 0.5);
      const dT = ar && T < ar.ignitC ? r.dT * 0.03 : r.dT; // Anlaufen unter der Zündtemperatur gibt kaum Wärme ab
      this.place(i, r.prod, T + dT);
      if (r.cat) this.ctype[i] = r.cat;
      this.moved[i] = this.frame;
      if (STATE[r.prod] === S_GAS) this.addPressure(x, y, Math.min(2, dT / 600));
      return true;
    }
    return false;
  },

  /** Entzündet ein Pixel. thermal = durch Erhitzen über die Zündtemperatur (Flamme behält ihre Temperatur, Lebensdauer 120–169), sonst durch eine Flamme (422 °C + F/2, 180–259) */
  ignite(this: Sim, i: number, x: number, y: number, thermal = false) {
    const t = this.type[i];
    const S = E[this.sub(i)];
    if (t === ID.THRM) { this.setPhase(i, ID.METL, 1, 2700); return; }
    if (STATE[t] === S_GAS && S.flammable) {
      // Brennendes Gas: Flamme + heißes Reaktionsgas (CO₂ bzw. Wasserdampf); die Expansion erzeugt einen Druckpuls und erwärmt die Luft
      const old = this.temp[i];
      this.blast(x, y, (S.explosive || 1) * CHEM_P * gasBurn.p);
      this.hv[this.cell(x, y)] += (S.explosive || 1) * 3;
      this.place(i, ID.FIRE, S.key === 'HYDR' ? 2200 : thermal ? Math.max(old, FIRE_T0) : FIRE_T0 + FLAM[this.sub(i)] / 2); // wie im Powder Toy: die Gaswolke wird selbst zur Flamme
      this.life[i] = thermal ? 120 + ((rnd() * 50) | 0) : 180 + ((rnd() * 80) | 0);
      this.ctype[i] = 0;
      // Kettenreaktion: brennbare Gas-Nachbarn im Umkreis 2 werden sofort über ihre Zündtemperatur gehoben → Flammenfront rast durch die Wolke
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const nx = x + dx, ny = y + dy;
        if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) continue;
        const nj = ny * this.w + nx, tn = this.type[nj];
        if (tn && STATE[tn] === S_GAS && E[this.sub(nj)].flammable) this.temp[nj] = Math.max(this.temp[nj], (E[this.sub(nj)].burnTemp ?? 540) + 150);
      }
      return; // (kein CO₂ als Brandprodukt: es würde die Flammen in der Nachbarschaft löschen)
    }
    if (S.explosive) { this.detonate(i, x, y, S.explosive); return; }
    if (S.key === 'HYDR') { this.setPhase(i, ID.WATR, 2, 1200); this.addPressure(x, y, 0.6); return; }
    const old = this.temp[i], f = FLAM[this.sub(i)];
    // Powder Toy: der Brennstoff selbst wird zur Flamme (kein Glutkörper, keine Asche, keine Holzkohle)
    this.place(i, ID.FIRE, thermal ? Math.max(old, FIRE_T0) : FIRE_T0 + f / 2);
    this.life[i] = thermal ? 120 + ((rnd() * 50) | 0) : 180 + ((rnd() * 80) | 0);
    if (t === ID.NAPM) { this.life[i] = 320; this.temp[i] = 1250; }
    if (t === ID.FUSE) { this.life[i] = 25; this.temp[i] = 700; }
    if (E[this.sub(i)].key === 'MGNS') { this.life[i] = 150; this.temp[i] = 3000; }
    if (t === ID.DUST) this.pres[this.cell(x, y)] += 0.3;
  },

  /** Detonation eines einzelnen Pixels: gespeicherte chemische Energie (MJ/kg) → Wärme + Impuls.
   *  Druckwelle, Feuer, Staub und Brüche entstehen daraus von selbst. */
  detonate(this: Sim, i: number, x: number, y: number, energy: number) {
    // Reaktionsprodukte: heißes Gas (CO₂/Wasserdampf)
    // Reaktionsprodukte: glühend heißes Gas (Flamme), nur ein kleiner Teil bleibt als CO₂ zurück
    this.place(i, ID.FIRE, 2200 + rnd() * 400);
    this.life[i] = 80 + ((rnd() * 80) | 0);
    const c = this.cell(x, y);
    // Gasexpansion: Druckpuls ∝ freigesetzter Energie (1 Einheit ≈ 1 bar)
    this.blast(x, y, energy * CHEM_P);
    this.hv[c] += energy * 4;
    // Feuerball (wie im Powder Toy ein dichter Ball aus Flammen): alle freien Zellen im Umkreis R ∝ √Energie füllen sich mit heißem Reaktionsgas (Flammen,
    // hellgelb bei ~2200 °C), das nach außen strömt. Der Druckpuls ist aus (blastCfg), also trägt allein diese Dichte die Explosion
    const R = Math.min(5, 1.5 + Math.sqrt(energy) * 0.9);
    // Start-Hitze der Explosion: die Luft im Umkreis wird auf Explosionstemperatur gebracht (Feuer entsteht ab FIRE_AIR_T und breitet sich mit der Luft aus)
    const Tx = Math.min(3000, 2200 + energy * 60), cR = Math.ceil(R / CELL) + 1, ccx = (x / CELL) | 0, ccy = (y / CELL) | 0;
    for (let dy = -cR; dy <= cR; dy++) for (let dx = -cR; dx <= cR; dx++) {
      const cx = ccx + dx, cy = ccy + dy;
      if (cx < 0 || cy < 0 || cx >= this.cw || cy >= this.ch) continue;
      const c = cy * this.cw + cx; this.hv[c] = Math.max(this.hv[c], Tx);
    }
    const Ri = Math.ceil(R);
    for (let dy = -Ri; dy <= Ri; dy++) for (let dx = -Ri; dx <= Ri; dx++) {
      const d = Math.hypot(dx, dy);
      if (!d || d > R || rnd() > 0.85) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) continue;
      const j = ny * this.w + nx, tj = this.type[j];
      if (tj && STATE[tj] !== S_GAS) continue;
      this.place(j, ID.FIRE, Math.min(2500, 2000 + energy * 60 + rnd() * 200)); this.life[j] = 70 + ((rnd() * 90) | 0);
      this.pvx[j] = (dx / d) * energy * 0.5; this.pvy[j] = (dy / d) * energy * 0.5;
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
  },

  /** Flamme erlischt: je nach Brennstoff bleiben Asche oder Rauch zurück, sonst verschwindet sie */
  burnOut(this: Sim, i: number) {
    // Powder Toy (FIRE.cpp): bei Lebensende kälter als 625 K (352 °C) wird die Flamme zu Rauch (Lebensdauer 250–269), sonst verschwindet sie
    if (this.temp[i] < 352) { this.change(i, 'SMKE'); this.life[i] = 250 + ((rnd() * 20) | 0); } else this.type[i] = 0;
  },

  /** Verbrennung von Feldgas: verbrannte Menge `mass` (Pixel-Einheiten) mit Sprengwert `ex` → Druckpuls und Lufterwärmung */
  burnBlast(this: Sim, x: number, y: number, mass: number, ex: number) {
    this.blast(x, y, mass * (ex || 1) * CHEM_P * gasBurn.p);
    this.hv[this.cell(x, y)] += mass * (ex || 1) * 3;
  },

  /** Elektrolyse: Strom zersetzt Wasser in H₂ + O₂ (2:1), Salzwasser in H₂ + Cl₂ */
  electrolyse(this: Sim, j: number, x: number, y: number, tj: number) {
    const T = this.temp[j], h2 = GAS_OF[ID.HYDR];
    const other = tj === ID.SLTW ? GAS_OF[ID.CHLR] : GAS_OF[ID.OXYG];
    const sp = rnd() < 0.667 ? h2 : other;
    if (sp >= 0) this.gf.add(x, y, sp, 0.35, T);
    if (rnd() < 0.06) this.type[j] = 0; // Wasser wird verbraucht
  },
};
