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

## Tests

- [ ] `npm test` (unit) green
- [ ] `npm run test:boundaries` green (or covered by `npm test`)
- [ ] New/changed pure math has unit coverage in the same PR
