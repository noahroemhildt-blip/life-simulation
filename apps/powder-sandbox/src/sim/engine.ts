import { ELEMENTS as E, ID } from './elements';

const CELL = 4;
const AMBIENT = 22;
const rnd = Math.random;

const S_NONE = 0, S_POWDER = 1, S_LIQUID = 2, S_GAS = 3, S_SOLID = 4;
const STATE = E.map((e) => ({ none: S_NONE, powder: S_POWDER, liquid: S_LIQUID, gas: S_GAS, solid: S_SOLID })[e.state]);
const DENS = E.map((e) => e.density);

export type View = 'normal' | 'heat' | 'pressure';

export class Sim {
  w: number; h: number;
  type: Uint8Array; ctype: Uint8Array; shade: Uint8Array;
  temp: Float32Array; life: Int16Array; moved: Uint32Array;
  cw: number; ch: number;
  pres: Float32Array; vx: Float32Array; vy: Float32Array;
  frame = 0;
  count = 0;

  constructor(w: number, h: number) {
    this.w = w; this.h = h;
    const n = w * h;
    this.type = new Uint8Array(n); this.ctype = new Uint8Array(n); this.shade = new Uint8Array(n);
    this.temp = new Float32Array(n).fill(AMBIENT); this.life = new Int16Array(n); this.moved = new Uint32Array(n);
    this.cw = Math.ceil(w / CELL); this.ch = Math.ceil(h / CELL);
    const cn = this.cw * this.ch;
    this.pres = new Float32Array(cn); this.vx = new Float32Array(cn); this.vy = new Float32Array(cn);
  }

  clearAll() {
    this.type.fill(0); this.life.fill(0); this.temp.fill(AMBIENT);
    this.pres.fill(0); this.vx.fill(0); this.vy.fill(0);
  }

  cell(x: number, y: number) { return ((y / CELL) | 0) * this.cw + ((x / CELL) | 0); }

  place(i: number, t: number, temp?: number) {
    const e = E[t];
    this.type[i] = t;
    this.temp[i] = temp ?? e.temp;
    this.life[i] = e.life ? Math.round(e.life * (0.6 + rnd() * 0.8)) : 0;
    this.ctype[i] = 0;
    this.shade[i] = (rnd() * 255) | 0;
  }

  change(i: number, key: string) {
    const t = this.temp[i];
    this.place(i, ID[key], t);
    this.moved[i] = this.frame;
  }

  swap(a: number, b: number) {
    const { type, ctype, shade, temp, life } = this;
    let s = type[a]; type[a] = type[b]; type[b] = s;
    s = ctype[a]; ctype[a] = ctype[b]; ctype[b] = s;
    s = shade[a]; shade[a] = shade[b]; shade[b] = s;
    let f = temp[a]; temp[a] = temp[b]; temp[b] = f;
    s = life[a]; life[a] = life[b]; life[b] = s;
    this.moved[b] = this.frame;
  }

  addPressure(x: number, y: number, amount: number) {
    const cx = (x / CELL) | 0, cy = (y / CELL) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= this.cw || ny >= this.ch) continue;
      this.pres[ny * this.cw + nx] += amount * (dx || dy ? 0.5 : 1);
    }
  }

  explode(x: number, y: number, power: number) {
    const r = Math.min(6, Math.ceil(power));
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= this.w || ny >= this.h || dx * dx + dy * dy > r * r) continue;
      const j = ny * this.w + nx;
      const t = this.type[j];
      if (t === 0 && rnd() < 0.5) this.place(j, ID.FIRE, 1200 + power * 100);
      else if (t) this.temp[j] += 300 * power / (1 + dx * dx + dy * dy);
    }
    this.addPressure(x, y, power * 3);
  }

  ignite(i: number, x: number, y: number) {
    const t = this.type[i];
    const e = E[t];
    if (t === ID.THRM) { this.change(i, 'LAVA'); this.temp[i] = 2700; return; }
    if (e.explosive) { this.place(i, ID.FIRE, 1500); this.explode(x, y, e.explosive); return; }
    if (t === ID.HYDR) { this.change(i, 'STEM'); this.temp[i] = 1200; this.addPressure(x, y, 0.4); return; }
    if (t === ID.WOOD && rnd() < 0.15) { this.change(i, 'COAL'); return; }
    const old = this.temp[i];
    this.place(i, ID.FIRE, Math.max(old, 900));
    if (t === ID.COAL) { this.life[i] = 260; this.temp[i] = 1300; }
    if (t === ID.DUST) this.addPressure(x, y, 0.15);
  }

  canMove(a: number, b: number, dir: number) {
    const tb = this.type[b];
    if (tb === 0) return true;
    const sb = STATE[tb];
    if (sb === S_SOLID || sb === S_NONE) return false;
    const da = DENS[this.type[a]], db = DENS[tb];
    if (dir > 0) return db < da; // nach unten
    if (dir < 0) return db > da && sb !== S_POWDER; // nach oben
    return sb === S_GAS && STATE[this.type[a]] !== S_GAS ? true : db < da && sb === STATE[this.type[a]];
  }

  tryMove(i: number, x: number, y: number, dx: number, dy: number) {
    const nx = x + dx, ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) return -1;
    const j = ny * this.w + nx;
    if (!this.canMove(i, j, dy)) return -1;
    this.swap(i, j);
    return j;
  }

  updateAir() {
    const { cw, ch, pres, vx, vy, type, w } = this;
    for (let cy = 0; cy < ch; cy++) for (let cx = 0; cx < cw; cx++) {
      const c = cy * cw + cx;
      const px = Math.min(cx * CELL + 2, w - 1), py = Math.min(cy * CELL + 2, this.h - 1);
      if (type[py * w + px] === ID.WALL) { vx[c] = 0; vy[c] = 0; pres[c] *= 0.5; continue; }
      if (cx < cw - 1) vx[c] += (pres[c] - pres[c + 1]) * 0.3; else vx[c] = 0;
      if (cy < ch - 1) vy[c] += (pres[c] - pres[c + cw]) * 0.3; else vy[c] = 0;
      vx[c] *= 0.97; vy[c] *= 0.97;
      if (vx[c] > 8) vx[c] = 8; else if (vx[c] < -8) vx[c] = -8;
      if (vy[c] > 8) vy[c] = 8; else if (vy[c] < -8) vy[c] = -8;
    }
    for (let cy = 0; cy < ch; cy++) for (let cx = 0; cx < cw; cx++) {
      const c = cy * cw + cx;
      const div = vx[c] - (cx > 0 ? vx[c - 1] : 0) + vy[c] - (cy > 0 ? vy[c - cw] : 0);
      pres[c] = (pres[c] - div * 0.3) * 0.992;
    }
  }

  step() {
    this.frame++;
    this.updateAir();
    const { w, h, type } = this;
    const l2r = this.frame % 2 === 0;
    let count = 0;
    for (let y = h - 1; y >= 0; y--) {
      for (let xi = 0; xi < w; xi++) {
        const x = l2r ? xi : w - 1 - xi;
        const i = y * w + x;
        const t = type[i];
        if (!t) continue;
        count++;
        if (this.moved[i] === this.frame) continue;
        this.update(i, x, y, t);
      }
    }
    this.count = count;
  }

  randNeighbor(x: number, y: number) {
    const d = (rnd() * 8) | 0;
    const dx = [-1, 0, 1, -1, 1, -1, 0, 1][d], dy = [-1, -1, -1, 0, 0, 1, 1, 1][d];
    const nx = x + dx, ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) return -1;
    return ny * this.w + nx;
  }

  update(i: number, x: number, y: number, t: number) {
    const e = E[t];
    const { type, temp, life } = this;

    // Lebensdauer
    if (t === ID.SPRK) {
      if (--life[i] <= 0) { type[i] = this.ctype[i] || ID.METL; life[i] = 6; }
      else this.spark(i, x, y);
      return;
    }
    if (e.life) {
      if (--life[i] <= 0) {
        if (t === ID.FIRE && rnd() < 0.25) this.change(i, 'SMKE');
        else type[i] = 0;
        return;
      }
    } else if (e.conductor && life[i] > 0) life[i]--;

    // Wärmeleitung
    const n = this.randNeighbor(x, y);
    if (n >= 0 && e.conduct > 0) {
      const tn = type[n];
      if (tn && E[tn].conduct > 0) {
        const d = (temp[n] - temp[i]) * Math.min(e.conduct, E[tn].conduct) * 0.5;
        temp[i] += d; temp[n] -= d;
      } else if (!tn) temp[i] += (AMBIENT - temp[i]) * 0.002;
    }

    // Phasenwechsel
    if (e.high && temp[i] > e.high.t) {
      if ((t === ID.SLTW) && rnd() < 0.3) { this.change(i, 'SALT'); return; }
      this.change(i, e.high.to); return;
    }
    if (e.low && temp[i] < e.low.t) { this.change(i, e.low.to); return; }

    // Druck
    const c = this.cell(x, y);
    if (e.breaks && Math.abs(this.pres[c]) > e.breaks.p) {
      if (e.explosive) { this.ignite(i, x, y); return; }
      this.change(i, e.breaks.to); return;
    }

    // Verbrennung
    if (e.flammable && temp[i] > (e.burnTemp ?? 400)) { this.ignite(i, x, y); return; }

    if (n >= 0 && this.react(i, x, y, t, n)) return;

    // Luftströmung
    const st = STATE[t];
    if (st !== S_SOLID) {
      const vx = this.vx[c], vy = this.vy[c];
      const sp = Math.abs(vx) + Math.abs(vy);
      if (sp > 0.4 && rnd() < sp * 0.25) {
        const dx = Math.abs(vx) > rnd() * sp ? Math.sign(vx) : 0;
        const dy = dx === 0 ? Math.sign(vy) : 0;
        if (this.tryMove(i, x, y, dx, dy) >= 0) return;
      }
    }

    this.move(i, x, y, st, t);
  }

  react(i: number, x: number, y: number, t: number, n: number): boolean {
    const { type, temp } = this;
    const tn = type[n];
    if (!tn) return false;
    const nx = n % this.w, ny = (n / this.w) | 0;
    switch (t) {
      case ID.FIRE: {
        const en = E[tn];
        if (tn === ID.OXYG) { this.place(n, ID.FIRE, 1100); this.life[i] += 10; this.temp[i] += 100; return false; }
        if (en.flammable && rnd() < en.flammable && !(en.explosive && en.burnTemp! > 800)) { this.ignite(n, nx, ny); return false; }
        if ((tn === ID.WATR || tn === ID.SLTW) && rnd() < 0.5) { type[i] = 0; return true; }
        return false;
      }
      case ID.WATR: case ID.SLTW:
        if (tn === ID.LAVA) { this.change(i, 'STEM'); this.temp[i] = 150; this.change(n, 'STNE'); this.temp[n] = 600; return true; }
        return false;
      case ID.SALT:
        if (tn === ID.WATR && rnd() < 0.05) { this.change(n, 'SLTW'); type[i] = 0; return true; }
        return false;
      case ID.ACID:
        if (tn !== ID.ACID && tn !== ID.WALL && tn !== ID.GLAS && rnd() < 0.08) {
          type[n] = 0; temp[i] += 15;
          if (rnd() < 0.3) { type[i] = 0; return true; }
        }
        return false;
      case ID.PLNT:
        if (tn === ID.WATR && rnd() < 0.03) this.change(n, 'PLNT');
        return false;
      case ID.LAVA:
        if (E[tn].flammable && rnd() < 0.2) this.ignite(n, nx, ny);
        return false;
      case ID.BTRY:
        if (E[tn].conductor && this.life[n] === 0) this.sparkAt(n);
        return false;
    }
    return false;
  }

  sparkAt(j: number) {
    this.ctype[j] = this.type[j];
    this.type[j] = ID.SPRK;
    this.life[j] = 4;
    this.temp[j] += 2;
    this.moved[j] = this.frame;
  }

  spark(i: number, x: number, y: number) {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) continue;
      const j = ny * this.w + nx;
      const tj = this.type[j];
      if (!tj || tj === ID.SPRK) continue;
      const ej = E[tj];
      if (ej.conductor && this.life[j] === 0) this.sparkAt(j);
      else if (ej.flammable) this.ignite(j, nx, ny);
    }
  }

  move(i: number, x: number, y: number, st: number, t: number) {
    if (st === S_POWDER) {
      if (this.tryMove(i, x, y, 0, 1) >= 0) return;
      const d = rnd() < 0.5 ? -1 : 1;
      if (rnd() < 0.85) { if (this.tryMove(i, x, y, d, 1) >= 0) return; this.tryMove(i, x, y, -d, 1); }
    } else if (st === S_LIQUID) {
      if (this.tryMove(i, x, y, 0, 1) >= 0) return;
      const d = rnd() < 0.5 ? -1 : 1;
      if (this.tryMove(i, x, y, d, 1) >= 0) return;
      if (this.tryMove(i, x, y, -d, 1) >= 0) return;
      const spread = t === ID.LAVA ? 1 : t === ID.OIL ? 2 : 4;
      let cur = i, cx = x;
      for (let s = 0; s < spread; s++) {
        const nx = cx + d;
        if (nx < 0 || nx >= this.w) break;
        const j = y * this.w + nx;
        if (!this.canMove(cur, j, 0)) break;
        this.swap(cur, j); cur = j; cx = nx;
      }
    } else if (st === S_GAS) {
      const dx = ((rnd() * 3) | 0) - 1;
      const r = rnd();
      const lift = 0.75 - DENS[t] * 0.5;
      const dy = r < lift ? -1 : r < lift + 0.15 ? 1 : 0;
      this.tryMove(i, x, y, dx, dy);
    }
  }

  paint(cx: number, cy: number, r: number, key: string, wind?: { dx: number; dy: number }) {
    const t = ID[key];
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dy * dy > r * r + r * 0.6) continue;
      const x = cx + dx, y = cy + dy;
      if (x < 0 || y < 0 || x >= this.w || y >= this.h) continue;
      const i = y * this.w + x;
      const cur = this.type[i];
      switch (key) {
        case 'ERAS': this.type[i] = 0; break;
        case 'HEAT': if (cur && cur !== ID.WALL) this.temp[i] = Math.min(9000, this.temp[i] + 25); break;
        case 'COOL': if (cur && cur !== ID.WALL) this.temp[i] = Math.max(-273, this.temp[i] - 25); break;
        case 'WIND': if (wind) { const c = this.cell(x, y); this.vx[c] += wind.dx * 0.15; this.vy[c] += wind.dy * 0.15; } break;
        case 'SPRK': if (cur && E[cur].conductor && this.life[i] === 0) this.sparkAt(i); break;
        default:
          if (!cur && (r < 2 || rnd() < 0.6 || STATE[t] === S_SOLID)) this.place(i, t);
      }
    }
  }

  render(data: Uint8ClampedArray, view: View) {
    const { type, temp, shade, life, w } = this;
    const n = this.type.length;
    for (let i = 0; i < n; i++) {
      const t = type[i];
      const o = i * 4;
      let r = 13, g = 14, b = 18;
      if (view === 'heat') {
        if (t) { [r, g, b] = heatColor(temp[i]); }
      } else if (t) {
        const e = E[t];
        const v = (shade[i] - 128) / 128;
        const k = t === ID.WATR || t === ID.SLTW ? 6 : 18;
        r = e.color[0] + v * k; g = e.color[1] + v * k; b = e.color[2] + v * k;
        if (t === ID.FIRE) {
          const f = Math.min(1, life[i] / 40);
          r = 255; g = 60 + f * 160 + v * 30; b = 20 + f * 60;
        } else if (t === ID.SPRK) { r = 255; g = 255; b = 170; }
        else if (E[t].conductor && life[i] > 0) { r += 40; g += 40; }
        const tt = temp[i];
        if (tt > 450 && STATE[t] !== S_GAS) {
          const f = Math.min(1, (tt - 450) / 1100);
          r = r + (255 - r) * f; g = g + (110 + f * 80 - g) * f; b = b + (30 - b) * f;
        }
      }
      if (view === 'pressure') {
        const p = this.pres[this.cell(i % w, (i / w) | 0)];
        r *= 0.45; g *= 0.45; b *= 0.45;
        if (p > 0) r += Math.min(220, p * 60); else b += Math.min(220, -p * 60);
        g += Math.min(60, Math.abs(p) * 10);
      }
      data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = 255;
    }
  }

  probe(x: number, y: number) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return null;
    const i = y * this.w + x;
    const t = this.type[i];
    const shown = t === ID.SPRK ? this.ctype[i] : t;
    return { key: E[shown].key, temp: t ? this.temp[i] : null, pressure: this.pres[this.cell(x, y)] };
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
