import { ELEMENTS as E, ID } from './elements';

// Luftsimulation nach dem Vorbild von The Powder Toy (src/simulation/Air.cpp):
// grobes 4x4-Zellraster mit Druck (pv), Geschwindigkeit (vx/vy) und Lufttemperatur (hv).
const CELL = 4;
const AMBIENT = 22;
const AIR_TSTEPP = 0.3;
const AIR_TSTEPV = 0.4;
const AIR_VADV = 0.3;
const AIR_VLOSS = 0.999;
const AIR_PLOSS = 0.9999;
const MAX_P = 256;
const ADV_DIST = 0.7;
const VORTICITY = 0.1;
const rnd = Math.random;

const S_NONE = 0, S_POWDER = 1, S_LIQUID = 2, S_GAS = 3, S_SOLID = 4;
const STATE = E.map((e) => ({ none: S_NONE, powder: S_POWDER, liquid: S_LIQUID, gas: S_GAS, solid: S_SOLID })[e.state]);
const DENS = E.map((e) => e.density);

// Teilchen-Luft-Kopplung wie in TPT: Advection (wie stark die Luft mitreißt),
// AirDrag (wie stark das Teilchen die Luft anschiebt), Loss (Eigenreibung), Gravity, HotAir (Druck durch Hitze)
interface Phys { adv: number; drag: number; airLoss: number; loss: number; grav: number; hotAir: number }
const BASE: Record<number, Phys> = {
  [S_POWDER]: { adv: 0.4, drag: 0.04, airLoss: 0.94, loss: 0.95, grav: 0.1, hotAir: 0 },
  [S_LIQUID]: { adv: 0.6, drag: 0.01, airLoss: 0.98, loss: 0.98, grav: 0.1, hotAir: 0 },
  [S_GAS]: { adv: 1.0, drag: 0.01, airLoss: 0.99, loss: 0.99, grav: 0, hotAir: 0.0005 },
  [S_SOLID]: { adv: 0, drag: 0, airLoss: 0.9, loss: 0, grav: 0, hotAir: 0 },
  [S_NONE]: { adv: 0, drag: 0, airLoss: 1, loss: 0, grav: 0, hotAir: 0 },
};
const OVERRIDE: Record<string, Partial<Phys>> = {
  DUST: { adv: 0.7, drag: 0.02 }, SNOW: { adv: 0.7 }, ASH: { adv: 0.8 }, SALT: { adv: 0.4 },
  LAVA: { adv: 0.3, grav: 0.15 }, OIL: { adv: 0.5 },
  FIRE: { adv: 0.9, drag: 0.04, airLoss: 0.97, hotAir: 0.004, grav: -0.05 },
  SMKE: { adv: 0.9, grav: -0.02 }, STEM: { hotAir: 0.002, grav: -0.02 }, HYDR: { adv: 2, grav: -0.04 },
  GAS: { adv: 1.0 }, OXYG: { adv: 2 }, NITG: { adv: 1.0 },
};
const PHYS: Phys[] = E.map((e, i) => ({ ...BASE[STATE[i]], ...OVERRIDE[e.key] }));

const KERNEL = (() => {
  const k: number[] = []; let s = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const v = Math.exp(-2 * (i * i + j * j)); k.push(v); s += v; }
  return k.map((v) => v / s);
})();

export type View = 'normal' | 'heat' | 'pressure';

export class Sim {
  w: number; h: number;
  type: Uint8Array; ctype: Uint8Array; shade: Uint8Array;
  temp: Float32Array; life: Int16Array; moved: Uint32Array;
  pvx: Float32Array; pvy: Float32Array;
  cw: number; ch: number;
  pres: Float32Array; vx: Float32Array; vy: Float32Array; hv: Float32Array;
  opv: Float32Array; ovx: Float32Array; ovy: Float32Array; ohv: Float32Array;
  block: Uint8Array; blockNext: Uint8Array;
  frame = 0;
  count = 0;

  constructor(w: number, h: number) {
    this.w = w; this.h = h;
    const n = w * h;
    this.type = new Uint8Array(n); this.ctype = new Uint8Array(n); this.shade = new Uint8Array(n);
    this.temp = new Float32Array(n).fill(AMBIENT); this.life = new Int16Array(n); this.moved = new Uint32Array(n);
    this.pvx = new Float32Array(n); this.pvy = new Float32Array(n);
    this.cw = Math.ceil(w / CELL); this.ch = Math.ceil(h / CELL);
    const cn = this.cw * this.ch;
    this.pres = new Float32Array(cn); this.vx = new Float32Array(cn); this.vy = new Float32Array(cn);
    this.hv = new Float32Array(cn).fill(AMBIENT);
    this.opv = new Float32Array(cn); this.ovx = new Float32Array(cn); this.ovy = new Float32Array(cn);
    this.ohv = new Float32Array(cn);
    this.block = new Uint8Array(cn); this.blockNext = new Uint8Array(cn);
  }

  clearAll() {
    this.type.fill(0); this.life.fill(0); this.temp.fill(AMBIENT); this.pvx.fill(0); this.pvy.fill(0);
    this.pres.fill(0); this.vx.fill(0); this.vy.fill(0); this.hv.fill(AMBIENT); this.block.fill(0);
  }

  cell(x: number, y: number) { return ((y / CELL) | 0) * this.cw + ((x / CELL) | 0); }

  place(i: number, t: number, temp?: number) {
    const e = E[t];
    this.type[i] = t;
    this.temp[i] = temp ?? e.temp;
    this.life[i] = e.life ? Math.round(e.life * (0.6 + rnd() * 0.8)) : 0;
    this.ctype[i] = 0;
    this.pvx[i] = 0; this.pvy[i] = 0;
    this.shade[i] = (rnd() * 255) | 0;
  }

  change(i: number, key: string) {
    const t = this.temp[i], vx = this.pvx[i], vy = this.pvy[i];
    this.place(i, ID[key], t);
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
    this.moved[b] = this.frame;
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
    this.addPressure(x, y, power * 4);
    this.hv[this.cell(x, y)] += power * 60;
  }

  ignite(i: number, x: number, y: number) {
    const t = this.type[i];
    const e = E[t];
    if (t === ID.THRM) { this.change(i, 'LAVA'); this.temp[i] = 2700; return; }
    if (e.explosive) { this.place(i, ID.FIRE, 1500); this.explode(x, y, e.explosive); return; }
    if (t === ID.HYDR) { this.change(i, 'STEM'); this.temp[i] = 1200; this.addPressure(x, y, 0.6); return; }
    if (t === ID.WOOD && rnd() < 0.15) { this.change(i, 'COAL'); return; }
    const old = this.temp[i];
    this.place(i, ID.FIRE, Math.max(old, 900));
    if (t === ID.COAL) { this.life[i] = 260; this.temp[i] = 1300; }
    if (t === ID.DUST) this.addPressure(x, y, 0.3);
  }

  canMove(a: number, b: number, dir: number) {
    const tb = this.type[b];
    if (tb === 0) return true;
    const sb = STATE[tb];
    if (sb === S_SOLID || sb === S_NONE) return false;
    const da = DENS[this.type[a]], db = DENS[tb];
    if (dir > 0) return db < da;
    if (dir < 0) return db > da && sb !== S_POWDER;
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

  vort(c: number) {
    const { vx, vy, block, cw } = this;
    const dvydx = block[c] || block[c + 1] || block[c - 1] ? 0 : vy[c + 1] - vy[c - 1];
    const dvxdy = block[c] || block[c + cw] || block[c - cw] ? 0 : vx[c + cw] - vx[c - cw];
    return (dvydx - dvxdy) * 0.5;
  }

  updateAir() {
    const { cw, ch, pres: pv, vx, vy, hv, block } = this;
    // Ränder lassen Druck und Wind entweichen
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      if (x > 1 && x < cw - 2 && y > 1 && y < ch - 2) continue;
      const c = y * cw + x;
      pv[c] *= 0.8; vx[c] *= 0.9; vy[c] *= 0.9; hv[c] = AMBIENT;
    }
    // Geschwindigkeit an Wänden löschen
    for (let y = 1; y < ch - 1; y++) for (let x = 1; x < cw - 1; x++) {
      const c = y * cw + x;
      if (block[c]) { vx[c] = vx[c - 1] = vx[c + 1] = 0; vy[c] = vy[c - cw] = vy[c + cw] = 0; }
    }
    // Druck aus Divergenz
    for (let y = 1; y < ch - 1; y++) for (let x = 1; x < cw - 1; x++) {
      const c = y * cw + x;
      const dp = vx[c - 1] - vx[c + 1] + vy[c - cw] - vy[c + cw];
      pv[c] = pv[c] * AIR_PLOSS + dp * AIR_TSTEPP * 0.5;
    }
    // Geschwindigkeit aus Druckgradient
    for (let y = 1; y < ch - 1; y++) for (let x = 1; x < cw - 1; x++) {
      const c = y * cw + x;
      vx[c] = vx[c] * AIR_VLOSS + (pv[c - 1] - pv[c + 1]) * AIR_TSTEPV * 0.5;
      vy[c] = vy[c] * AIR_VLOSS + (pv[c - cw] - pv[c + cw]) * AIR_TSTEPV * 0.5;
      if (block[c - 1] || block[c] || block[c + 1]) vx[c] = 0;
      if (block[c - cw] || block[c] || block[c + cw]) vy[c] = 0;
    }
    // Glätten (Gauß-Kern), semi-lagrangesche Advection, Wirbelverstärkung, Konvektion
    const { opv, ovx, ovy, ohv } = this;
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const c = y * cw + x;
      let dx = 0, dy = 0, dp = 0, dh = 0, k = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++, k++) {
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
      }
      if (x > 1 && x < cw - 2 && y > 1 && y < ch - 2) {
        const dwx = (Math.abs(this.vort(c + 1)) - Math.abs(this.vort(c - 1))) * 0.5;
        const dwy = (Math.abs(this.vort(c + cw)) - Math.abs(this.vort(c - cw))) * 0.5;
        const norm = Math.hypot(dwx, dwy) + 0.001;
        const wv = this.vort(c);
        dx += (VORTICITY / 5) * (dwy / norm) * wv;
        dy += (VORTICITY / 5) * (-dwx / norm) * wv;
        // Boussinesq-Konvektion: warme Luft steigt, kalte sinkt
        const weight = Math.min(0.01, (hv[c] - AMBIENT) / 10000);
        dy -= weight;
      }
      if (block[c]) dh = hv[c];
      ovx[c] = Math.max(-MAX_P, Math.min(MAX_P, dx));
      ovy[c] = Math.max(-MAX_P, Math.min(MAX_P, dy));
      opv[c] = Math.max(-MAX_P, Math.min(MAX_P, dp));
      ohv[c] = dh + (AMBIENT - dh) * 0.0005;
    }
    this.vx = ovx; this.ovx = vx; this.vy = ovy; this.ovy = vy;
    this.pres = opv; this.opv = pv; this.hv = ohv; this.ohv = hv;
  }

  step() {
    this.frame++;
    const b = this.block; this.block = this.blockNext; this.blockNext = b; b.fill(0);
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
        if (t === ID.WALL) { this.blockNext[this.cell(x, y)] = 1; continue; }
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

    const c = this.cell(x, y);
    const ph = PHYS[t];

    // Wärmeleitung zwischen Teilchen
    const n = this.randNeighbor(x, y);
    if (n >= 0 && e.conduct > 0) {
      const tn = type[n];
      if (tn && E[tn].conduct > 0) {
        const d = (temp[n] - temp[i]) * Math.min(e.conduct, E[tn].conduct) * 0.5;
        temp[i] += d; temp[n] -= d;
      }
    }
    // Wärmeaustausch mit der Umgebungsluft
    if (e.conduct > 0) {
      const d = (temp[i] - this.hv[c]) * e.conduct * 0.03;
      temp[i] -= d * 0.4; this.hv[c] += d * 0.6;
    }
    // Heiße Gase dehnen sich aus und erzeugen Druck
    if (ph.hotAir && temp[i] > AMBIENT) this.pres[c] = Math.min(MAX_P, this.pres[c] + ph.hotAir * Math.min(10, (temp[i] - AMBIENT) / 100));

    if (e.high && temp[i] > e.high.t) {
      if (t === ID.SLTW && rnd() < 0.3) { this.change(i, 'SALT'); return; }
      this.change(i, e.high.to); return;
    }
    if (e.low && temp[i] < e.low.t) { this.change(i, e.low.to); return; }

    if (e.breaks && Math.abs(this.pres[c]) > e.breaks.p) {
      if (e.explosive) { this.ignite(i, x, y); return; }
      this.change(i, e.breaks.to); return;
    }

    if (e.flammable && temp[i] > (e.burnTemp ?? 400)) { this.ignite(i, x, y); return; }
    if (n >= 0 && this.react(i, x, y, t, n)) return;

    const st = STATE[t];
    if (st === S_SOLID) return;

    // Teilchengeschwindigkeit: Eigenreibung + Mitreißen durch Luft + Schwerkraft
    let pvx = this.pvx[i] * ph.loss + ph.adv * this.vx[c];
    let pvy = this.pvy[i] * ph.loss + ph.adv * this.vy[c] + ph.grav;
    pvx = Math.max(-10, Math.min(10, pvx)); pvy = Math.max(-10, Math.min(10, pvy));
    this.pvx[i] = pvx; this.pvy[i] = pvy;
    // Teilchen schieben die Luft an (AirDrag)
    this.vx[c] = this.vx[c] * ph.airLoss + ph.drag * pvx;
    this.vy[c] = this.vy[c] * ph.airLoss + ph.drag * pvy;

    if (this.moveVel(i, x, y)) return;
    this.move(i, x, y, st, t);
  }

  // Bewegt ein Teilchen entlang seines Geschwindigkeitsvektors, Pixel für Pixel mit Kollision
  moveVel(i: number, x: number, y: number): boolean {
    const vx = this.pvx[i], vy = this.pvy[i];
    const len = Math.max(Math.abs(vx), Math.abs(vy));
    if (len < 1 && rnd() > len) return false;
    const steps = Math.max(1, Math.min(10, Math.round(len)));
    const sx = vx / Math.max(len, 1), sy = vy / Math.max(len, 1);
    let fx = x + 0.5, fy = y + 0.5, cx = x, cy = y, cur = i, moved = false;
    for (let s = 0; s < steps; s++) {
      fx += sx; fy += sy;
      const nx = Math.floor(fx), ny = Math.floor(fy);
      if (nx === cx && ny === cy) continue;
      if (nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) { this.pvx[cur] *= -0.3; this.pvy[cur] *= -0.3; break; }
      const j = ny * this.w + nx;
      if (!this.canMove(cur, j, Math.sign(ny - cy))) {
        if (ny !== cy) this.pvy[cur] *= STATE[this.type[cur]] === S_GAS ? -0.5 : 0;
        if (nx !== cx) this.pvx[cur] *= -0.4;
        break;
      }
      this.swap(cur, j); cur = j; cx = nx; cy = ny; moved = true;
    }
    return moved;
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
        if (tn === ID.LAVA) { this.change(i, 'STEM'); this.temp[i] = 150; this.change(n, 'STNE'); this.temp[n] = 600; this.addPressure(x, y, 0.3); return true; }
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

  // Zellulare Fallback-Bewegung (Rieseln, Fließen, Diffusion)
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
      // Gase diffundieren zufällig (Brownsche Bewegung), Auftrieb kommt über Dichte und Luftkonvektion
      const dx = ((rnd() * 3) | 0) - 1;
      const r = rnd();
      const lift = 0.45 - DENS[t] * 0.3;
      const dy = r < lift ? -1 : r < lift + 0.25 ? 1 : 0;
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
        case 'HEAT': if (cur && cur !== ID.WALL) this.temp[i] = Math.min(9000, this.temp[i] + 25); else if (!cur) this.hv[this.cell(x, y)] += 2; break;
        case 'COOL': if (cur && cur !== ID.WALL) this.temp[i] = Math.max(-273, this.temp[i] - 25); else if (!cur) this.hv[this.cell(x, y)] -= 2; break;
        case 'WIND': if (wind) { const c = this.cell(x, y); this.vx[c] += wind.dx * 0.05; this.vy[c] += wind.dy * 0.05; } break;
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
        else { const hc = heatColor(this.hv[this.cell(i % w, (i / w) | 0)]); r = hc[0] * 0.35; g = hc[1] * 0.35; b = hc[2] * 0.35; }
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
        // Wie in TPT: Druck rot/blau, Luftgeschwindigkeit grün
        const c = this.cell(i % w, (i / w) | 0);
        const p = this.pres[c];
        r *= 0.4; g *= 0.4; b *= 0.4;
        if (p > 0) r += Math.min(220, p * 40); else b += Math.min(220, -p * 40);
        g += Math.min(160, (Math.abs(this.vx[c]) + Math.abs(this.vy[c])) * 40);
      }
      data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = 255;
    }
  }

  probe(x: number, y: number) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return null;
    const i = y * this.w + x;
    const t = this.type[i];
    const c = this.cell(x, y);
    const shown = t === ID.SPRK ? this.ctype[i] : t;
    return { key: E[shown].key, temp: t ? this.temp[i] : this.hv[c], pressure: this.pres[c] };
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
