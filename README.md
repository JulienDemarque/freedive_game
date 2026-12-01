# Depth — Freedive prototype

Phone-first freedive game: Laya-like steer + thrust, Slice 2 physiology, modular core + Slice 3 atmosphere.

**Phone deploy:** Vercel (static from repo root / `main`). Do **not** use Cursor `publish-app`.

## Layout

| Path | Owner |
| --- | --- |
| `src/core/` | FG-12 — input, buoyancy/physics, breath/MDR, camera, HUD |
| `src/atmosphere/` | FG-5 Slice 3 — fog/light/seabed/kelp/snow/audio |
| `src/character/` | FG-11 Monofin — mesh + dolphin kick |
| `game.js` | Thin bootstrap / wiring |
| `tests/` | Vitest unit tests for pure systems |

See `OWNERSHIP.md`.

## Play

```bash
npm run serve
# or: python3 -m http.server 8765 --bind 127.0.0.1
```

Open `http://127.0.0.1:8765/`.

## Controls

| Device | Aim | Thrust |
| --- | --- | --- |
| Phone | Left stick | Right pad (drag up) |
| Desktop | WASD / arrows | Space or Shift |

Release thrust to glide. Empty O₂ → blackout. Optional soft audio bed (mute toggle).

## Test

```bash
npm ci
npm test
```

Watch mode: `npm run test:watch`.

CI runs `npm ci` + `npm test` on every PR (`.github/workflows/test.yml`).

## Slices

- **v0 / Slice 1:** vertical hold-kick, fog/light feel
- **Slice 1b:** steer + thrust, seabed/kelp presence
- **Slice 2:** O₂ + CO₂ + MDR + free-fall buoyancy
- **Slice 3:** modular atmosphere — depth identity at 5 / 25 / 50 m
