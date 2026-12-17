/** Bounded pressure motion and contact impulses; independent of rendering and randomness. */
export function pressureAcceleration(gradient: number, density: number): number {
  return Math.max(-3, Math.min(3, gradient * 900 / Math.max(100, density)));
}

/** Frictionless, inelastic normal contact: conserve momentum, never add kinetic energy. */
export function contactImpulse(avx: number, avy: number, bvx: number, bvy: number, ma: number, mb: number, nx: number, ny: number): number {
  const closing = (avx - bvx) * nx + (avy - bvy) * ny;
  return closing > 0 ? closing / (1 / Math.max(0.01, ma) + 1 / Math.max(0.01, mb)) : 0;
}

/** Bound work AND the two-dimensional CFL number; backlog slows simulation, never enlarges dt. */
export function airTimeStep(total: number, waveSpeed: number, maxSub: number, cfl: number) {
  const safeDt = cfl / Math.max(1e-6, waveSpeed);
  const steps = Math.max(2, Math.min(maxSub, Math.ceil(total / safeDt)));
  return { steps, dt: Math.min(total / steps, safeDt) };
}
