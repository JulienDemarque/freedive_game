# `src/character/` — Character

**Owner:** Character

## Owns

3D diver presentation: CC0 human GLB load, Depth monofin mesh, bone map, dolphin-kick **pose** (applies kick phase → bones/meshes). Pure `kick-math.js` lives here until phase 4 moves it to `src/sim/`.

## Public barrel (`index.js`)

- Diver factories: `createMonofinDiver`, `createDiver`, `createHumanMonofinDiver`, bone helpers
- Kick pose: `applyDiverOrientation`, `updateDolphinKick`, crest/pose helpers + visual constants
- Kick math (temporary): `advanceKickPhase`, `softCapSpeed`, `resolveKickThrust`, `undulationSample`, speed constants, …

Import from `./src/character/index.js` (or this folder’s own files). Prefer the barrel from outside the package.

## May import

- `three` / `three/addons/` (vendored)
- Own internals
- Future: `src/sim/` (kick phase / undulation samples) once phase 4 lands

## Must not import

- `src/atmosphere/**`
- `src/2d/**` or `2d/**`
- `src/platform/**`
- Foreign package internals (anything under another `src/<pkg>/` except that package’s `index.js`, and eventually only `sim`)
