# `src/character/` — Character

**Owner:** Character

## Owns

3D diver presentation: CC0 human GLB load, Depth monofin mesh, bone map, dolphin-kick **pose** (applies kick phase → bones/meshes). Pure kick-math lives in `src/sim/`; `kick-math.js` here is a **deprecated shim**.

## Public barrel (`index.js`)

- Diver factories: `createMonofinDiver`, `createDiver`, `createHumanMonofinDiver`, bone helpers
- Kick pose: `applyDiverOrientation`, `updateDolphinKick`, crest/pose helpers + visual constants
- Kick math re-exports (shim): prefer `src/sim/` for new imports

Import from `./src/character/index.js` (or this folder’s own files). Prefer the barrel from outside the package.

## May import

- `three` / `three/addons/` (vendored)
- Own internals
- `src/sim/` (kick phase / undulation samples)

## Must not import

- `src/atmosphere/**`
- `src/2d/**` or `2d/**`
- `src/platform/**`
- Foreign package internals (except `src/sim/` barrel or the kick-math shim target)
