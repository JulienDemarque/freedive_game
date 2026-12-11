# User stories (e2e coverage)

Every user-facing story listed here must be referenced by id in an e2e test under `tests/e2e/`. CI runs `npm run test:user-stories` to fail when a story has no matching test mention (`US-…` id).

When you add a new user story or change user-facing behavior, update this list **and** the owning e2e file in the same PR (see `OWNERSHIP.md` / `AGENTS.md` / PR template).

## 3D game (`/` — `tests/e2e/3d-user-stories.mjs`)

| Id | Story | E2E coverage |
| --- | --- | --- |
| US-3D-01 | Title screen shows Depth brand / Dive affordance | `tests/e2e/3d-user-stories.mjs` |
| US-3D-02 | Pressing Dive starts a dive (title hides, playing) | `tests/e2e/3d-user-stories.mjs` |
| US-3D-03 | Depth increases while kicking | `tests/e2e/3d-user-stories.mjs` |
| US-3D-04 | Breath / Urge HUD updates during a dive | `tests/e2e/3d-user-stories.mjs` |
| US-3D-05 | Steering input changes dive aim | `tests/e2e/3d-user-stories.mjs` |
| US-3D-06 | Surfacing recovers Breath / Urge | `tests/e2e/3d-user-stories.mjs` |
| US-3D-07 | Blackout shows fail panel | `tests/e2e/3d-user-stories.mjs` |
| US-3D-08 | Retry after blackout starts a new dive | `tests/e2e/3d-user-stories.mjs` |

## 2D game (`/2d` — `tests/e2e/2d-user-stories.mjs`)

| Id | Story | E2E coverage |
| --- | --- | --- |
| US-2D-01 | Title screen shows Depth 2D / Dive affordance | `tests/e2e/2d-user-stories.mjs` |
| US-2D-02 | Pressing Dive starts a dive (title hides, playing) | `tests/e2e/2d-user-stories.mjs` |
| US-2D-03 | Depth increases while kicking | `tests/e2e/2d-user-stories.mjs` |
| US-2D-04 | Breath / Urge HUD updates during a dive | `tests/e2e/2d-user-stories.mjs` |
| US-2D-05 | Steering input changes dive aim | `tests/e2e/2d-user-stories.mjs` |
| US-2D-06 | Surfacing recovers Breath / Urge | `tests/e2e/2d-user-stories.mjs` |
| US-2D-07 | Blackout shows fail panel | `tests/e2e/2d-user-stories.mjs` |
| US-2D-08 | Retry after blackout starts a new dive | `tests/e2e/2d-user-stories.mjs` |
| US-2D-09 | Diver reads as human streamline sprite (stations + skin pixels; mesh-deformed concept art) | `tests/e2e/2d-user-stories.mjs` |
