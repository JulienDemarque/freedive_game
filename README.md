# Depth — Freedive prototype

Phone-first freedive slice with Laya-like steer + thrust. Aim with the left stick, thrust with the right pad. Breath drains underwater; surface to recover.

**Phone deploy:** Vercel static from `main` (not Cursor publish-app).

## Layout

| Path | Owner |
| --- | --- |
| `src/core/` | Input, buoyancy/physics helpers, breath/MDR, camera, HUD |
| `src/character/` | Monofin mesh + dolphin kick (parallel worker) |
| `src/atmosphere/` | Seabed / kelp / fog / light (parallel worker) |
| `game.js` | Thin bootstrap — scene wiring + loop |
| `tests/` | Vitest unit tests for pure systems |

World/diver meshes still live in `game.js` until character / atmosphere PRs land; do not rewrite those workers' directories here.

## Play

```bash
npm run serve
# or: python3 -m http.server 8765 --bind 127.0.0.1
```

Open `http://127.0.0.1:8765/`.

## Tests

```bash
npm install
npm test
```

Watch mode: `npm run test:watch`.

CI runs `npm ci` + `npm test` on every PR (see `.github/workflows/ci.yml`).

## Controls

| Device | Aim | Thrust |
| --- | --- | --- |
| Phone | Left stick | Right pad (drag up) |
| Desktop | WASD / arrows | Space or Shift |

Release thrust to glide. Empty O₂ → blackout.

## Slices

- **v0 / Slice 1:** vertical hold-kick, fog/light feel
- **Slice 1b:** steer + thrust, seabed/kelp/fish presence, stronger shafts
- **Slice 2:** O₂ / CO₂ / MDR physiology on steer-thrust locomotion
