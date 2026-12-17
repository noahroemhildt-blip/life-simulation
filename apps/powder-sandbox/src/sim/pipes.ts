/** Rohre: Weiterreichen der Teilchen, Flussrichtung (Streifen), Kanäle, Rohrhülle, Zeichnen. Methoden der Simulation (Sim), in engine.ts dem Prototyp zugewiesen. */
import type { Sim } from './engine';
import { DSTG, FRZN, INST, MAX_P, MELT, airCfg, NSCN, PIPE, PIPE_SPEED, PSCN, PWDR, SHELL, STATE, STRIPE, S_GAS, S_LIQUID, S_POWDER, VAPR, VTAB, rnd, vfill } from './engine';
import { GAS_SPECIES } from './gasfield';
import { ID } from './elements';

export const pipeMethods = {
  /** Rohr wie in TPT: ein Pixel trägt ein Teilchen (pc/pcc/pct) und reicht es je Bild an einen freien Nachbar-Rohrpixel gleichen Kanals weiter,
   *  nie zurück zur Quelle (pnext = Herkunft, −1 = von außen aufgenommen). Offene Rohrpixel saugen angrenzende Teilchen/Gas auf;
   *  steckt das Teilchen fest und kam aus dem Rohr, wird es in eine freie Nachbarzelle ausgegeben (danach saugt dieses Pixel eine Weile nicht). */
  pipeStep(this: Sim, i: number, x: number, y: number) {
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
    const c = this.cell(x, y); if (!airCfg.off) this.pres[c] = Math.max(this.pres[c] - 0.01, -MAX_P);
    if (!this.gf.active) return;
    const ox = open % w, oy = (open / w) | 0;
    let best = -1, bv = 0.12;
    for (let k = 0; k < GAS_SPECIES.length; k++) { const v = this.gf.at(k, ox, oy); if (v > bv) { bv = v; best = k; } }
    if (best >= 0 && this.gf.take(best, ox, oy, 1) > 0.05) { pc[i] = GAS_SPECIES[best].eid; this.pcc[i] = 0; this.pct[i] = this.temp[i]; pnext[i] = -1; this.moved[i] = this.frame; }
  },

  /** Richtung wie in TPT: vom Einlass (Seed + offene Rohrpixel in 2 Zellen Umkreis = Abstand 1) breitet sich der Abstand durch das ganze Rohr aus;
   *  Teilchen wandern nur zu Nachbarn mit größerem Abstand. */
  floodDir(this: Sim, seed: number, ch: number) {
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
  },

  /** Rohrpixel verschwindet: die festgelegte Richtung bleibt überall erhalten; nur wenn es der Einlass war, rückt der Einlass ein Pixel weiter */
  pipeRemoved(this: Sim, i: number) {
    const { pdist: pd, type, w, h } = this;
    if (pd[i] > 1) { pd[i] = 0; this.pvis[i] = 0; return; }
    const x = i % w, y = (i / w) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy; if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx;
      if (type[j] === PIPE && pd[j] === 2) pd[j] = 1;
    }
    pd[i] = 0; this.pvis[i] = 0;
  },

  /** Neu gemalte Rohrpixel setzen den bestehenden Streifen fort: von den bereits gerichteten Nachbarn aus Abstand +1, nach aufsteigendem Abstand ausgebreitet */
  extendDir(this: Sim, fresh: number[]) {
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
  },

  /** Streifen wachsen wie in TPT: der Anfang liegt am ältesten gemalten offenen Rohrende des Netzes, von dort wächst je Bild 2 Pixel weiter */
  seedNet(this: Sim, i: number) {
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
  },

  growStripes(this: Sim) {
    const g = this.pgrow; if (!g.length) return;
    for (let k = g.length - 1; k >= 0; k--) {
      const j = g[k];
      j.ring += 2; // Streifen wachsen 2 Pixel je Bild
      while (j.idx < j.q.length && this.pdist[j.q[j.idx]] <= j.ring) { if (this.type[j.q[j.idx]] === PIPE) this.pvis[j.q[j.idx]] = 1; j.idx++; }
      if (j.idx >= j.q.length) g.splice(k, 1);
    }
  },

  /** Führt das Rohrpixel weiter? (ein Nachbar mit größerem Abstand oder offenes Ende) */
  pipeLeadsOn(this: Sim, j: number, ch: number): boolean {
    const { pdist: pd, type, w, h } = this, x = j % w, y = (j / w) | 0, d = pd[j];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy; if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const k = ny * w + nx;
      if (type[k] === PIPE && this.pprev[k] === ch && pd[k] > d) return true;
    }
    return this.pipeOpen(j);
  },

  /** Hat das Rohrpixel eine freie Nachbarzelle (offenes Ende)? */
  pipeOpen(this: Sim, i: number) {
    const x = i % this.w, y = (i / this.w) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) continue;
      const j = ny * this.w + nx;
      if (!this.type[j] && !(this.ew[j] && !this.ewOpen[j])) return true;
    }
    return false;
  },

  /** Kanäle wie in TPT: ein bestromtes PSCN (rot), INST (grün) oder NSCN (blau) am Rohr färbt das ganze zusammenhängende Rohr ein */
  pipeChannelCheck(this: Sim, i: number, x: number, y: number) {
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
  },

  floodPipe(this: Sim, i: number, ch: number) {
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
  },

  /** (früher: neuer Strich = neues Rohr; im TPT-System nicht mehr nötig) */
  resetPipe(this: Sim) { /* nichts */ },

  /** Rohrhülle: um jedes gemalte Rohrpixel wächst Ziegel in die freien Nachbarzellen – das Rohr ist geschlossen, bis man Hülle/Rohr wegnimmt (dort entsteht der Durchgang) */
  growShell(this: Sim, i: number) {
    const x = i % this.w, y = (i / this.w) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) continue;
      const j = ny * this.w + nx;
      if (this.type[j] || (this.ew[j] && !this.ewOpen[j])) continue;
      this.place(j, ID.BRCK); this.ctype[j] = SHELL;
    }
  },

  /** Rohr malen: Pinselscheibe aus Rohrpixeln (ersetzt Hülle-Ziegel), danach wächst die Hülle um alle neuen Pixel; Nachbarn übernehmen den Kanal */
  paintPipe(this: Sim, cx: number, cy: number, r: number) {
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
  },

  /** Rohrpixel (kalt, ohne Risse): Kanalfarbe, Flussstreifen, Inhalt – ohne die allgemeine Farbrechnung */
  pipePx(this: Sim, i: number): number {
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
  },
};
