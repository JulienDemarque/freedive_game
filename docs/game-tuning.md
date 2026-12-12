# Depth — game tuning targets

Short targets derived from [`freedive-physics.md`](./freedive-physics.md). Units are **real m/s and meters** as shown on the HUD.

## Julien bugs → clamps

| Bug | Fix |
| --- | --- |
| Cruise ~**6 m/s** | Cap monofin cruise ~**1.2 m/s**; hard `MAX_SPEED` **≤ 2.5** |
| Buoyancy more negative forever past RV | Floor lung volume at **RV**; clamp net buoyancy to **`BUOYANCY_DEEP`** after ~**30 m** (no further dive) |

## Speed targets

| Mode | Target | Hard clamp |
| --- | --- | --- |
| Monofin cruise (steady thrust) | **1.1–1.3 m/s** | — |
| Short kick burst | **≤ 1.8 m/s** | — |
| Free-fall terminal (glide, nose down) | **1.0–1.5 m/s** | — |
| Absolute velocity cap | — | **`MAX_SPEED = 2.0–2.5`** (never 12+) |

Suggested starting retune (feel pass; verify in play):

```text
THRUST_FORCE   3.5–5.0     # was 14 — scale so cruise ≈ 1.2 with current drag
DRAG           1.1–1.4     # keep quadratic-ish; terminal freefall ≈ 1.2
MAX_SPEED      2.2         # was 12
```

## Buoyancy / free-fall

| Depth | Net vertical accel feel | Constant |
| --- | --- | --- |
| 0–12 m | Clearly positive (must thrust down) | `BUOYANCY_SURFACE ≈ +2.5…+3.5` |
| ~18–25 m | Near neutral | `BUOYANCY_NEUTRAL ≈ 0` · `FREEFALL_DEPTH = 22` |
| 28–35 m | Clearly negative | Ramp to `BUOYANCY_DEEP ≈ −2.5…−4.0` |
| **> RV (~30–35 m)** | **Hold** deep value | **Clamp** — do not keep decreasing |

If modeling lungs with Boyle:

```text
lungVol = max(TLC / (1 + depth/10), RV_eff)   # RV_eff ~ 0.2–0.25 * TLC (toy)
buoyNet = f(lungVol, suitVol, weights) → clamp(_, BUOYANCY_DEEP, BUOYANCY_SURFACE)
```

## Breath / MDR (profiled physiology)

Profiles live in `src/sim/profiles.js` (beginner / intermediate / pro). `stepBreath` models lung+blood+muscle store scale, glide vs kick metabolism, MDR O₂ sparing, spleen unlock, and depth pO₂ / shallow-ascent risk — not a single constant multiply.

| Knob | Target feel |
| --- | --- |
| Beginner glide | **≥60 s** usable; comfortable **~60–90 s** / **~15–25 m** play |
| Pro CWT budget | **~130 m** round-trip in **~3.5–4.5 min** within O₂ |
| Heavy thrust | Markedly higher drain than glide (kickEfficiency modulates) |
| MDR at depth | O₂ spare **~35–50%** by profile; HR toward **~45–55 bpm** floor |
| CO₂ urge | High urge before blackout on a sane glide; thrust raises both |
| Blackout | Still possible when overdoing kick / staying too long |
| Ascent risk | Soft drain bump last **~15 m** when O₂ already low |

## Sanity checks in play

1. HUD speed while cruising mid-water: **~1.2**, not 4–6.
2. Stop thrusting past ~25 m, nose down: settle near **~1–1.5 m/s**, not keep accelerating.
3. Deeper than ~35 m: sink force **unchanged** vs 30 m (RV floor).
4. Surface: still floats without thrust.
