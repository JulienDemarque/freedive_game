# Agent rules (Depth)

Path ownership and conflict rules live in [`OWNERSHIP.md`](./OWNERSHIP.md). Package barrels and forbidden imports are in each `src/*/AGENTS.md`.

## User stories & e2e (required)

- Canonical story list: [`docs/USER_STORIES.md`](./docs/USER_STORIES.md) (`US-3D-*`, `US-2D-*`).
- E2E tests live in the owning area:
  - 3D / bootstrap → `tests/e2e/3d-user-stories.mjs`
  - 2D view → `tests/e2e/2d-user-stories.mjs`
- **Every new user story or user-facing change** must update the story entry and its e2e coverage in the same PR.
- Mapping gate: `npm run test:user-stories` (also part of `npm test`). Browser run: `npm run e2e:stories` via `.github/workflows/e2e.yml`.
- Fail the e2e run on real page errors / console errors (favicon 404s excluded). Upload screenshots as CI artifacts.

## Hot files

Prefer not to touch `game.js`, `index.html`, or `style.css` unless the PR is explicitly the bootstrap/visual owner. Call out `[hot: …]` in the PR title when you must.
