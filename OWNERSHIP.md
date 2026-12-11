# Parallel file ownership

Path-level rules so agents / humans can ship parallel PRs without fighting over hot files. Mirrors the architecture ownership matrix.

| Path | Owner label | Notes |
| --- | --- | --- |
| `src/sim/` | **Core/sim** | Live (phase 4). Pure physiology / locomotion / kick-math. Prefer this over shims. Highest care; tests mandatory. |
| `src/platform/` | **Core/sim** | Reserved (phase 5). Input, HUD DOM bind, telemetry, save I/O. HUD ids coordinated with Visual. |
| `src/core/` | **Core/sim** | Input, camera, HUD; pure modules are **deprecated shims** → `src/sim/`. No character / atmosphere / 2d edits. |
| `src/character/` | **Character** | 3D meshes, bones, kick **pose**. `kick-math.js` is a deprecated shim → `src/sim/`. No atmosphere / 2d edits. |
| `src/atmosphere/` | **Atmosphere** | 3D column look, surface, kelp, audio. No character / 2d edits. |
| `src/2d/` + `2d/` | **2D view** | Canvas2D presentation (live). Import `src/sim/` for physics (not core/character internals). |
| `style.css` / title chrome | **Visual** | One owner at a time. |
| `game.js` | **Bootstrap** | Wire-only; feature work goes into packages. |
| `index.html` | **Bootstrap** / Visual | Import map + shell; coordinate if changing. |
| `assets/character/` | **Character** | License files travel with GLBs. |
| `assets/vendor/` | **Bootstrap** | Vendored engines (Three). Do not edit binary/vendor sources in feature PRs. |
| `src/data/sites/` | **Design/content** or Core | Reserved. Schema changes need sim review. |
| `tests/` | Owner of code under test | Pure helpers required; update tests in the same PR. |
| `tests/e2e/3d-user-stories.mjs` | **Bootstrap** | 3D user-story Playwright coverage (`US-3D-*`). |
| `tests/e2e/2d-user-stories.mjs` | **2D view** | 2D user-story Playwright coverage (`US-2D-*`). |
| `docs/USER_STORIES.md` | Coordinator / slice owner | Story ids must stay mapped to e2e tests. |
| `OWNERSHIP.md` / `.github/CODEOWNERS` | Coordinator | |

## Rules that prevent conflicts

1. **Import-only across packages** — no drive-by refactors in foreign dirs.
2. **Barrels are the API** — import `src/<pkg>/index.js` (or documented pure helpers). Do not reach into another package’s private files.
3. **Hot-file lock** — if a PR must touch `game.js` / `index.html` / `style.css`, say so in the PR title; prefer stacking after the visual/bootstrap owner merges.
4. **Sim / core changes are vertical** — math change + unit tests; views adapt in follow-up if signatures break.
5. **No new god-file** — if a bootstrap grows past ~200 lines of logic, extract to `src/app/` or the owning package.
6. **Allowed dependency direction** (arrows point toward sim): views → sim; platform → sim; never view ↔ view; never sim → views/platform/DOM/Three.
7. **User stories + e2e** — every new user story or user-facing change must add/update its entry in `docs/USER_STORIES.md` and e2e coverage under `tests/e2e/` (owning area). CI fails when a listed `US-*` id has no e2e reference (`npm run test:user-stories`). Browser e2e lives in `.github/workflows/e2e.yml` (separate from unit/security).

See each package’s `AGENTS.md` for public exports and forbidden imports. CI enforces boundaries via `npm run test:boundaries`.
