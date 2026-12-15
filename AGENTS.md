# Simulation rules
- Keep pressure motion helpers in `apps/powder-sandbox/src/sim/pressure-motion.ts` pure and bounded, so contact conservation and GPU time limits can be tested independently.
- Liquid motion preserves pixel volume and density sorting; pressure moves liquid without introducing compressible liquid density.
- Pressure stencils reflect at blocked air cells, so a wall cannot transmit force from a disconnected chamber.
- GPU backlog may slow simulated air time but must never increase the two-dimensional CFL limit or dispatch budget.
