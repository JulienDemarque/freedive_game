# Depth — Freedive prototype

Phone-first freedive slice with Laya-like steer + thrust. Aim with the left stick, thrust with the right pad. Breath drains underwater; surface to recover.

**Live:** https://depth-dive.apps.grok.bot

## Play

```bash
python3 -m http.server 8765 --bind 127.0.0.1
```

Open `http://127.0.0.1:8765/`.

## Controls

| Device | Aim | Thrust |
| --- | --- | --- |
| Phone | Left stick | Right pad (drag up) |
| Desktop | WASD / arrows | Space or Shift |

Release thrust to glide. Empty O₂ → blackout.

## Slices

- **v0 / Slice 1:** vertical hold-kick, fog/light feel
- **Slice 1b:** steer + thrust, seabed/kelp/fish presence, stronger shafts
