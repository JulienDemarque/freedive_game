# `src/sim/` — Shared pure core

**Owner:** Core/sim  
**Status:** Live (phase 4). Pure modules moved here with deprecated re-export shims in `src/core/` and `src/character/kick-math.js`.

## Owns

Physiology, locomotion math, physics tunables, kick-math. **No DOM, Three, Canvas, or audio.**

Owns `flow-field` (analytic orbits + Stokes + ambient + M2/S2). Later: fixed clock, seeded RNG, session FSM, save schema — still in this package.

## Public barrel (`index.js`)

`math`, `constants`, `profiles`, `buoyancy`, `breath`, `physics`, `kick-math`, `flow-field`.

## May import

- Only itself

## Must not import

- Three, DOM, Canvas, audio
- `src/platform/**`, `src/character/**`, `src/atmosphere/**`, `src/2d/**`, bootstraps

Shims in `src/core/` and `src/character/kick-math.js` re-export these for one release — prefer this package.
