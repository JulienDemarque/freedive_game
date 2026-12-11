# `src/core/` — Core (transitional)

**Owner:** Core/sim

## Owns

Browser glue: input, HUD DOM, OTS camera. Pure physiology / physics files here are **deprecated shims** → `src/sim/` (phase 4). Prefer not to grow new view logic here; phase 5 splits remaining glue into `src/platform/`.

## Public barrel (`index.js`)

- Deprecated shims: `math`, `constants`, `buoyancy`, `breath`, `physics` → prefer `src/sim/`
- Platform-ish: `input`, `camera`, `hud`

Import from `./src/core/index.js` outside this package only for input/camera/HUD; use `src/sim/` for pure math.

## May import

- Own internals
- `src/sim/` (shims re-export; camera may use sim helpers via local shims)
- DOM as needed for HUD/input

## Must not import

- `src/character/**`
- `src/atmosphere/**`
- `src/2d/**` or `2d/**`
- Foreign package internals (except documented sim shim targets)
