/** City Destroy – sichtbare Effekte: Feuerbälle, Rauch, Atompilz, Funken, Druckring, Blitz. Rein optisch, in Weltkoordinaten. */
export interface Ctxs { smoke: CanvasRenderingContext2D; sharp: CanvasRenderingContext2D; glow: CanvasRenderingContext2D }
interface P { kind: 'fire' | 'smoke' | 'spark' | 'ring'; x: number; y: number; vx: number; vy: number; r: number; grow: number; age: number; life: number; tone: number }

export class Fx {
  parts: P[] = [];
  flash = 0;
  shake = 0;
  private add(p: Partial<P> & { kind: P['kind']; x: number; y: number; life: number }) {
    if (this.parts.length < 1400) this.parts.push({ vx: 0, vy: 0, r: 1, grow: 0, age: 0, tone: 200, ...p });
  }
  smoke(x: number, y: number, r: number, vx = 0, vy = -0.15, life = 220, tone = 205) { this.add({ kind: 'smoke', x, y, r, vx, vy, grow: r * 0.006, life, tone }); }
  fire(x: number, y: number, r: number, vx = 0, vy = 0, life = 30) { this.add({ kind: 'fire', x, y, r, vx, vy, grow: r * 0.015, life }); }
  sparks(x: number, y: number, n: number, speed: number) {
    for (let k = 0; k < n; k++) { const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random()); this.add({ kind: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - speed * 0.4, life: 20 + Math.random() * 30 }); }
  }
  /** Feuerball samt Rauch; `amount` = Rauchmenge */
  explosion(x: number, y: number, r: number, amount = 1) {
    const rnd = () => Math.random() * 2 - 1;
    for (let k = 0; k < 6 + r; k++) this.fire(x + rnd() * r * 0.4, y + rnd() * r * 0.4, r * (0.25 + Math.random() * 0.35), rnd() * r * 0.02, rnd() * r * 0.02 - 0.1, 18 + Math.random() * 20 + r * 0.5);
    for (let k = 0; k < (4 + r) * amount; k++) this.smoke(x + rnd() * r * 0.7, y + rnd() * r * 0.5, 1.5 + Math.random() * r * 0.3, rnd() * r * 0.012, -0.05 - Math.random() * 0.25, 180 + Math.random() * 180 + r * 4, 175 + Math.random() * 60);
    this.sparks(x, y, 8 + r, 0.6 + r * 0.04);
    this.add({ kind: 'ring', x, y, r: 2, grow: 1 + r * 0.08, life: 18 + r * 0.4 });
    this.flash = Math.max(this.flash, Math.min(1, r / 70));
    this.shake = Math.max(this.shake, Math.min(14, r * 0.2));
  }
  /** Atompilz: Stiel, wälzender Hut und Bodenwalze */
  mushroom(x: number, y: number) {
    const rnd = () => Math.random() * 2 - 1;
    for (let k = 0; k < 130; k++) this.smoke(x + rnd() * 9, y - Math.random() * 40, 5 + Math.random() * 6, rnd() * 0.03, -0.25 - Math.random() * 0.3, 650 + Math.random() * 250, 150 + Math.random() * 60);
    for (let k = 0; k < 260; k++) { const a = rnd(); this.smoke(x + a * 30, y - 45 + rnd() * 9, 6 + Math.random() * 9, a * 0.12, -0.34 - (1 - Math.abs(a)) * 0.12, 750 + Math.random() * 300, 165 + Math.random() * 70); }
    for (let k = 0; k < 90; k++) { const a = rnd(); this.smoke(x + a * 25, y - 2, 4 + Math.random() * 6, a * 0.8, -0.02, 400 + Math.random() * 200, 185); }
    for (let k = 0; k < 90; k++) this.fire(x + rnd() * 22, y - 45 + rnd() * 12, 6 + Math.random() * 10, rnd() * 0.15, -0.36, 90 + Math.random() * 110);
    this.flash = 1.6; this.shake = 24;
  }
  update() {
    this.flash *= 0.93; this.shake *= 0.92;
    for (let k = this.parts.length - 1; k >= 0; k--) {
      const p = this.parts[k];
      if (++p.age >= p.life) { this.parts[k] = this.parts[this.parts.length - 1]; this.parts.pop(); continue; }
      p.x += p.vx; p.y += p.vy; p.r += p.grow;
      if (p.kind === 'spark') p.vy += 0.05; else { p.vx *= 0.985; p.vy *= 0.997; }
    }
  }
  draw(c: Ctxs, x0: number) {
    const dot = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) => { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x - x0, y, r, 0, Math.PI * 2); ctx.fill(); };
    for (const p of this.parts) {
      const f = 1 - p.age / p.life;
      if (p.kind === 'smoke') { const t = p.tone | 0; dot(c.smoke, p.x, p.y, p.r, `rgba(${t},${t},${t + 6},${(0.55 * Math.min(1, f * 1.8)).toFixed(3)})`); }
      else if (p.kind === 'fire') {
        const g = (90 + 150 * f) | 0;
        dot(c.sharp, p.x, p.y, p.r * (0.5 + f * 0.5), `rgba(255,${g},${(30 + 130 * f * f) | 0},${(0.85 * f).toFixed(3)})`);
        dot(c.glow, p.x / 1, p.y, p.r * 1.3, `rgba(255,${(g * 0.7) | 0},30,${(0.5 * f).toFixed(3)})`);
      } else if (p.kind === 'spark') { c.sharp.fillStyle = `rgba(255,220,120,${f.toFixed(3)})`; c.sharp.fillRect(p.x - x0, p.y, 1, 1); dot(c.glow, p.x, p.y, 2, `rgba(255,170,60,${(f * 0.6).toFixed(3)})`); }
      else { c.sharp.strokeStyle = `rgba(255,255,255,${(f * 0.6).toFixed(3)})`; c.sharp.lineWidth = 1 + f * 2; c.sharp.beginPath(); c.sharp.arc(p.x - x0, p.y, p.r, 0, Math.PI * 2); c.sharp.stroke(); }
    }
  }
}
