# `src/core/` — Core (transitional)

**Owner:** Core/sim

## Owns

Today’s mixed core: pure buoyancy / breath / math / physics tunables **and** browser glue (input, HUD DOM, OTS camera). This folder is the stand-in for future `src/sim/` + `src/platform/` (phases 4–5). Prefer not to grow new view logic here.

## Public barrel (`index.js`)

- Pure: `math`, `constants`, `buoyancy`, `breath`, `physics`
- Platform-ish: `input`, `camera`, `hud`

Import from `./src/core/index.js` outside this package.

## May import

- Own internals only (no Three in pure modules; camera/HUD may use DOM)
- Future consumers will import `sim` / `platform` instead

## Must not import

- `src/character/**`
- `src/atmosphere/**`
- `src/2d/**` or `2d/**`
- Foreign package internals

After phase 5, treat imports of `src/core/` as deprecated in favor of `sim` + `platform`.
