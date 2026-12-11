# `src/sim/` — Shared pure core (reserved)

**Owner:** Core/sim  
**Status:** Reserved empty package. Created in **phase 4** by moving pure modules here with re-export shims in old paths. Do not land feature code here until phase 4 starts (after PR #30 merges).

## Will own

Physiology, locomotion math, flow field, fixed clock, seeded RNG, session FSM, save schema. **No DOM, Three, Canvas, or audio.**

## Public barrel (planned `index.js`)

`math`, `rng`, `clock`, `constants`, `buoyancy`, `breath`, `kick-math`, `flow-field`, `physics`, `session`, `events`, `save-schema`.

## May import

- Only itself

## Must not import

- Three, DOM, Canvas, audio
- `src/platform/**`, `src/character/**`, `src/atmosphere/**`, `src/2d/**`, `game.js`
