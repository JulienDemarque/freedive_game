# Parallel file ownership (team kickoff)

| Directory / file | Owner | Notes |
| --- | --- | --- |
| `src/atmosphere/` | **FG-5 Slice 3** | Seabed, kelp, fog/light, snow, audio bed, helpers |
| `src/character/` | **FG-11 Monofin** | Monofin mesh + dolphin-kick animation |
| `src/core/` | **FG-12 Core/platform** | Input, buoyancy/physics, breath/MDR, camera, HUD |
| `src/2d/` + `2d/` | **FG-39 2D side-view** | Canvas2D prototype page; may import core/kick-math/atmosphere helpers only |
| `game.js` | Thin bootstrap | Import + wire only; avoid rewriting systems |
| `tests/` | Owner of code under test | Pure helpers required |
| `index.html` / `style.css` | Shared lightly | Atmosphere may add mute control; core may wire HUD ids; 2D link OK |

**Rule:** PRs touch foreign dirs only for imports. Core stays out of `src/atmosphere/` and `src/character/`. Character stays out of `src/atmosphere/`.
