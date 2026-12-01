# Depth — Freedive prototype

Phone-first freedive game: Laya-like steer + thrust, Slice 2 physiology, Slice 3 atmosphere modules.

**Phone deploy:** Vercel — https://freedivegame.vercel.app/ (auto-deploys from `main`). Do **not** use Cursor `publish-app`.

## Layout

| Path | Owner |
| --- | --- |
| `src/core/` | Core/platform (FG-12) — input, buoyancy, breath/MDR, camera, HUD |
| `src/atmosphere/` | Slice 3 (FG-5) — fog/light/seabed/kelp/snow/audio |
| `src/character/` | Monofin (FG-11) — mesh + dolphin kick |
| `game.js` | Thin bootstrap / wiring |
| `tests/` | Pure helper unit tests (vitest) |

See `OWNERSHIP.md`.

## Docs

| Path | Role |
| --- | --- |
| [`docs/freedive-physics.md`](docs/freedive-physics.md) | Buoyancy / RV / speeds / MDR / gases (cited) |
| [`docs/game-tuning.md`](docs/game-tuning.md) | Target numbers & clamps for Depth |

## Play

```bash
npm run serve
```

Open `http://127.0.0.1:8765/`.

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

## Slices

- **v0 / Slice 1:** vertical hold-kick, fog/light feel
- **Slice 1b:** steer + thrust, seabed/kelp presence
- **Slice 2:** O₂ + CO₂ + MDR + free-fall buoyancy
- **Slice 3:** modular atmosphere — depth identity at 5 / 25 / 50 m
- **Monofin (FG-11):** `src/character/` procedural monofin + dolphin-kick + kick-math tests
