# Parallel file ownership (team kickoff)

| Directory / file | Owner | Notes |
| --- | --- | --- |
| `src/atmosphere/` | **FG-5 Slice 3** | Seabed, kelp, fog/light, snow, audio bed, helpers |
| `src/character/` | **FG-11 Monofin** | Monofin mesh + dolphin-kick animation |
| `src/core/` | **FG-12 Core/platform** | Input, buoyancy/physics, breath/MDR, camera, HUD |
| `game.js` | Thin bootstrap | Import + wire only; avoid rewriting systems |
| `tests/` | Owner of code under test | Pure helpers required |
| `index.html` / `style.css` | Shared lightly | Atmosphere may add mute control; core may wire HUD ids |

**Rule:** PRs touch foreign dirs only for imports. Atmosphere stays out of `src/core/` / `src/character/`; core stays out of `src/atmosphere/` / `src/character/`.

**Merge order:** Prefer core platform PR first, then rebase atmosphere onto `main`.
