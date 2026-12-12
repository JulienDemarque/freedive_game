# `src/atmosphere/` — Atmosphere

**Owner:** Atmosphere

## Owns

3D environment presentation: fog/light column, seabed, kelp/flora, Gerstner water surface (+ pure math helpers), marine snow, audio bed.

## Public barrel (`index.js`)

- `createAtmosphere`, `createWorld`, `createAudioBed`
- `createWaterSurface`, `createProceduralCaustics`, `createLightShaft`
- Quality: `detectQualityTier`, `qualityBudgets`, `qualityRelativeCost`
- Flora: `createKelpForest`, `updateKelpForest`, `FLORA_BUDGET`, …
- Pure helpers: Gerstner / IOR constants, depth-identity helpers (`helpers.js` re-export)

Import from `./src/atmosphere/index.js` outside this package.

## May import

- `three` / `three/addons/`
- Own internals
- `src/sim/` barrel (flow-field for snow/jelly advection; depth helpers later)

## Must not import

- `src/character/**`
- `src/2d/**` or `2d/**`
- `src/platform/**` (except via shared sim constants later)
- Foreign package internals
