# `src/sim/` — Shared pure core

**Owner:** Core/sim  
**Status:** Live (phase 4). Pure modules moved here with deprecated re-export shims in `src/core/` and `src/character/kick-math.js`.

## Owns

Physiology, locomotion math, physics tunables, kick-math. **No DOM, Three, Canvas, or audio.**

Later phases add: flow field, fixed clock, seeded RNG, session FSM, save schema — still in this package.

## Public barrel (`index.js`)

`math`, `constants`, `profiles`, `buoyancy`, `breath`, `physics`, `kick-math`.

## May import

- Only itself

## Must not import

- Three, DOM, Canvas, audio
- `src/platform/**`, `src/character/**`, `src/atmosphere/**`, `src/2d/**`, bootstraps

Shims in `src/core/` and `src/character/kick-math.js` re-export these for one release — prefer this package.
