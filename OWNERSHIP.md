# Parallel file ownership (team kickoff)

| Directory / file | Owner | Notes |
| --- | --- | --- |
| `src/atmosphere/` | **FG-5 Slice 3** | Seabed, kelp, fog/light, snow, audio bed, helpers |
| `src/character/` | **FG-11 Monofin** | Monofin mesh + dolphin-kick animation |
| `src/core/` | Shared later | Input, physics, breath, camera, HUD |
| `game.js` | Thin bootstrap | Import + wire only; avoid rewriting systems |
| `tests/` | Owner of code under test | Pure helpers required |
| `index.html` / `style.css` | Shared lightly | Atmosphere may add mute control |

**Rule:** PRs touch foreign dirs only for imports. Character work stays out of `src/atmosphere/`.
