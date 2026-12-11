## Summary

<!-- What does this PR change, and why? -->

## Ownership

- [ ] Touches only directories I own (see `OWNERSHIP.md`), or import-only in foreign dirs
- [ ] Package barrel (`index.js`) exports unchanged, or breaking change is called out

## Hot-file checklist

If this PR touches any of these conflict magnets, check the box and name the reason in the title (e.g. `[hot: game.js]`):

- [ ] `game.js` — bootstrap / wire only; no new physics
- [ ] `index.html` — shell / import map
- [ ] `style.css` — HUD / title chrome (one Visual owner at a time)

## User stories & e2e

Every new user story or user-facing change must update story + coverage in the same PR:

- [ ] `docs/USER_STORIES.md` entry added/updated (ids `US-3D-*` / `US-2D-*`)
- [ ] Owning e2e test updated (`tests/e2e/3d-user-stories.mjs` or `tests/e2e/2d-user-stories.mjs`)
- [ ] `npm run test:user-stories` green (mapping check)

## Tests

- [ ] `npm test` (unit + boundaries + csp + user-story mapping) green
- [ ] `npm run test:boundaries` green (or covered by `npm test`)
- [ ] New/changed pure math has unit coverage in the same PR
- [ ] User-facing changes: `npm run e2e:stories` green locally or via `e2e.yml`
