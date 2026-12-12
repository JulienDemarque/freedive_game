# `src/2d/` — Canvas2D presentation

**Owner:** 2D view  
**Status:** Live on `main` (PR #30). Entry shell: `2d/index.html`, `2d/game.js`, `2d/style.css`.

## Owns

Canvas drawing, parallax water column, 2D diver silhouette, camera2d, juice, flow-life (jellyfish + flow viz). `physics2d` is a thin adapter over shared `src/sim/` physics (shrink over time).

## Public barrel (`index.js`)

World, diver, camera2d, juice, physics2d helpers, flow-life.

## May import

- `src/sim/` (barrel) for physiology / locomotion
- Optionally **pure** atmosphere helpers only (`flora-math`, `water-surface-math`) — via barrel or those documented pure files
- Own internals

## Must not import

- `three` / Three meshes
- `src/character/` meshes / GLTF loaders (pose math via `src/sim/` kick-math only)
- `src/platform/**` (bootstrap wires HUD)
- Foreign package **internals** outside the pure-helper allowlist

## User stories / e2e

Own `tests/e2e/2d-user-stories.mjs` (`US-2D-*`). Keep `docs/USER_STORIES.md` in sync when changing user-facing 2D behavior.
