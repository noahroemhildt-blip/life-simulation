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
      if (pressurePush && (!tb || sb === S_GAS || sb === S_LIQUID)) {
        if (sb === S_LIQUID) return rnd() < 0.75;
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
