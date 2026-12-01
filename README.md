# Depth — Freedive prototype

Phone-first freedive game: Laya-like steer + thrust, Slice 2 physiology, Slice 3 atmosphere modules.

**Phone deploy:** Vercel — https://freedivegame.vercel.app/ (auto-deploys from `main`). Do **not** use Cursor `publish-app`.

## Layout

| Path | Owner |
| --- | --- |
| `src/core/` | Core/platform (FG-12) — input, buoyancy, breath/MDR, camera, HUD |
| `src/atmosphere/` | Slice 3 (FG-5) — fog/light/seabed/kelp/snow/audio |
| `src/character/` | Monofin / human diver — CC0 body GLB + Depth monofin + dolphin kick |
| `assets/character/` | Embedded character assets (CC0 male base + license) |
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
- **Monofin (FG-11):** `src/character/` dolphin-kick + kick-math tests
- **Human diver (FG-21):** CC0 male base GLB + Depth-owned monofin; bones driven by kick-math; procedural fallback

## Character license

| Asset | License | Notes |
| --- | --- | --- |
| [`assets/character/male-base.glb`](assets/character/male-base.glb) | **CC0 1.0** | “Male Base Mesh” by [orange-juice-games](https://orange-juice-games.itch.io/male-base-mesh); mirror [BoQsc/Godot-3D-Male-Base-Mesh](https://github.com/BoQsc/Godot-3D-Male-Base-Mesh). Full waiver: [`assets/character/LICENSE-male-base.txt`](assets/character/LICENSE-male-base.txt). ~1.8k tris, Mixamo/Rigify-style bones. |
| Depth monofin blade / foot pocket | Project-authored | Procedural mesh in `src/character/monofin-mesh.js` — not part of the CC0 body. |

No Adobe/Mixamo account or Sketchfab download was required; the GLB is vendored in-repo from the public CC0 GitHub mirror.
