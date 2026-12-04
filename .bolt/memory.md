# Project memory

## Product intent & audience

- Falling-sandbox game (Powder Toy-like), built with Vite + React.
- Current focus: rework the fire system to match The Powder Toy exactly — both graphics and spread rules.
- User thinks in German; responses and UI copy likely German.

## Brand personality & voice

- Not yet inferable beyond: user values fidelity to TPT mechanics ("exakt gleichen Regeln").

## Visual design & UX direction

- Existing custom fire color gradient (dark red → orange → yellow-white) based on temperature is being replaced by the original TPT fire color table.
- Planned look: flame color strictly temperature-mapped to TPT palette; per-frame random brightening/darkening of flame pixels (TPT flicker); glow around flames adjusted to match new palette; LAVA and hot gases keep blackbody coloring — only FIRE uses the TPT rule.

## Decisions, constraints & rationale

- Engine facts (inferred): fire is a hot gas with lifetime (~70 steps), random spread, uses an oxygen model (O₂ strengthens fire, CO₂ extinguishes), leaves ash/smoke on burnout.
- Current spread logic: ignite chance = flammability × 2.5 plus special-casing for explosive materials; per-material lifetime overrides (coal longer, napalm longer, fuse shorter) exist.
- Physics menu has two sliders: "Ignite neighbours" and "Spread into air" — to be re-wired/relabelled for TPT-style tuning.
- Existing fire-related tests (feuer-luft and related) cover oxygen dependence; will be rewritten for TPT rules (no oxygen requirement, water extinguishes, random lifetime burnout).
- Planned TPT rule set: fixed per-material ignite probability per step, random initial lifetime, extinguish only by water/snow/ice contact, no O₂ boost, CO₂ no longer extinguishes, fire rises as a gas with irregular jitter; keep buoyancy/wind sliders usable.

## Open questions & assumptions

- Should per-material lifetime/behavior special cases (coal glowing long, napalm, fuse) be kept, or strictly TPT-only behavior?
- Should O₂ and CO₂ gases still interact with fire at all elsewhere, or fully follow TPT (no interaction)?
- Assumption: fire color test points at 1000/2000/3000 °C must match the TPT table exactly.