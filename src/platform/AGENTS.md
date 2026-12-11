# `src/platform/` — Browser / deploy glue (reserved)

**Owner:** Core/sim  
**Status:** Reserved empty package. Split out of `src/core/` in **phase 5**.

## Will own

Input sampling, HUD DOM bind, telemetry beacons, persistence adapters (`localStorage` over `sim/save-schema`).

## Public barrel (planned `index.js`)

`input`, `hud`, `telemetry`, `save-store` (and related).

## May import

- `src/sim/` (barrel or documented pure modules)
- DOM / browser APIs as needed

## Must not import

- `src/character/**`, `src/atmosphere/**`, `src/2d/**`
- Three / Canvas drawing stacks
- Foreign package internals
