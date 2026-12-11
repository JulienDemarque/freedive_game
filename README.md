# Depth — Freedive prototype

Phone-first freedive game: Laya-like steer + thrust, Slice 2 physiology, Slice 3 atmosphere modules.

**Phone deploy:** Vercel — https://freedivegame.vercel.app/ (auto-deploys from `main`). Do **not** use Cursor `publish-app`.

## Layout

| Path | Owner |
| --- | --- |
| `src/sim/` | Core/sim — pure buoyancy, breath, math, constants, physics, kick-math |
| `src/core/` | Core/platform (FG-12) — input, camera, HUD (+ deprecated shims → sim) |
| `src/atmosphere/` | Slice 3 (FG-5) — fog/light/seabed/kelp/snow/audio |
| `src/character/` | Monofin / human diver — CC0 body GLB + Depth monofin + dolphin kick |
| `src/2d/` + `2d/` | Side-view Canvas2D prototype (`/2d/`) — imports `src/sim/` for physics |
| `assets/character/` | Embedded character assets (CC0 male base + license) |
| `assets/vendor/three-0.160.0/` | Vendored Three.js r160 (import maps; CDN is commented fallback only) |
| `game.js` | Thin bootstrap / wiring |
| `tests/` | Pure helper unit tests (vitest) |

See `OWNERSHIP.md`, `.github/CODEOWNERS`, and each package’s `AGENTS.md`. Boundary imports are enforced by `npm run test:boundaries`.

## Docs

| Path | Role |
| --- | --- |
| [`docs/freedive-physics.md`](docs/freedive-physics.md) | Buoyancy / RV / speeds / MDR / gases (cited) |
| [`docs/game-tuning.md`](docs/game-tuning.md) | Target numbers & clamps for Depth |

## Play

```bash
npm run serve
```

Open `http://127.0.0.1:8765/` (3D) or `http://127.0.0.1:8765/2d/` (2D side view).

## Controls

| Device | Aim | Thrust |
| --- | --- | --- |
| Phone | Left stick | Right pad (drag up) |
| Desktop | WASD / arrows | Space or Shift |

Release thrust to glide. Thrust drives a monofin dolphin kick (soft-capped ~1.2 m/s cruise / 2.2 max). Empty O₂ → blackout. Optional soft audio bed (mute toggle).

## Test

```bash
npm ci
npm test
```

Watch mode: `npm run test:watch`. CI runs on every PR (`.github/workflows/test.yml`).

### 2D e2e snapshots (local)

Phone-viewport Playwright captures for `/2d/` (deterministic seed + frozen clock). Needs a system Chromium (`CHROME_PATH` or `/usr/bin/chromium`). Not in CI — browser install / flake risk.

```bash
npm run e2e:2d
```

Writes PNGs + `manifest.json` to [`snapshots/2d/`](snapshots/2d/).

## Slices

- **v0 / Slice 1:** vertical hold-kick, fog/light feel
- **Slice 1b:** steer + thrust, seabed/kelp presence
- **Slice 2:** O₂ + CO₂ + MDR + free-fall buoyancy
- **Slice 3:** modular atmosphere — depth identity at 5 / 25 / 50 m
- **Monofin (FG-11):** `src/character/` dolphin-kick + kick-math tests
- **Human diver (FG-21 / FG-37):** CC0 MakeHuman anatomical GLB + Depth-owned monofin; bones driven by kick-math; procedural fallback

## Character license

| Asset | License | Notes |
| --- | --- | --- |
| [`assets/character/anatomical-human.glb`](assets/character/anatomical-human.glb) | **CC0 1.0** | MakeHuman Community hm08 body + default skeleton/weights; packaged as Schmoove `anatomical.glb`. Full waiver: [`assets/character/LICENSE-anatomical-human.txt`](assets/character/LICENSE-anatomical-human.txt). ~20k tris, 19-bone skin. |
| [`assets/character/male-base.glb`](assets/character/male-base.glb) | **CC0 1.0** | Legacy orange-juice-games male base (~1.8k tris) — unused at runtime after FG-37. |
| Depth monofin blade / foot pocket | Project-authored | Procedural mesh in `src/character/monofin-mesh.js` — not part of the CC0 body. |

No Adobe/Mixamo account required; the anatomical GLB is vendored in-repo from a public CC0 MakeHuman-derived package.
