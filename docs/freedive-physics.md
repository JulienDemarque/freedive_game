# Freedive physics & physiology (for Depth)

Reference for tuning locomotion, buoyancy, and breath systems. **Not medical advice.** Prefer game-feel clamps from [`game-tuning.md`](./game-tuning.md).

Julien bugs this doc addresses:

1. Character cruise ~**6 m/s** — far too fast for monofin.
2. Buoyancy that **keeps getting more negative past residual volume (RV)** — physically wrong; compressible volume floors.

---

## 1. Pressure and Boyle’s law

Absolute pressure in seawater (approx.):

\[
P_\mathrm{ATA} = 1 + \frac{d}{10}
\]

where \(d\) is depth in meters. Every +10 m ≈ +1 atmosphere.

**Boyle (isothermal, closed gas):** \(P_1 V_1 = P_2 V_2\), so gas volume:

\[
V(d) = \frac{V_0}{1 + d/10}
\]

| Depth | \(P\) | Relative gas volume |
| --- | --- | --- |
| 0 m | 1 ATA | 1.00 |
| 10 m | 2 | 0.50 |
| 20 m | 3 | 0.33 |
| 30 m | 4 | 0.25 |
| 40 m | 5 | 0.20 |

Sources: standard diving physics; [Kaizen Freediving — Physics](https://kaizenfreediving.com/freediving-book/physics-for-freediving/); [Diving and oxygen (PMC)](https://pmc.ncbi.nlm.nih.gov/articles/PMC1114047/).

---

## 2. Buoyancy vs depth (lungs, RV, suit, weights)

### Forces

Net vertical force (up positive):

\[
F_\mathrm{net} = \underbrace{\rho g V_\mathrm{displaced}}_{\text{buoyant}} - \underbrace{mg}_{\text{weight}}
\]

Only **compressible** displaced volume shrinks with depth: lung gas + neoprene bubble cells. Tissue, bone, blood, and lead weights are essentially incompressible.

### Dive phases (CWT-style)

Typical weighted freediver on a full breath ([AIDA 3](https://www.nucsubaquatique.com/wp-content/uploads/go-x/u/88fb099f-3f1b-43ef-b7e3-65d5ff7dae7e/Manuel-AIDA-3.pdf), [WSF Freediver Management](https://gofreediving.co.uk/wp-content/uploads/2017/02/WSF-FD-4-Management_ENG_v1.01.pdf)):

| Phase | Rough depth | Net buoyancy | Behavior |
| --- | --- | --- | --- |
| Positive | 0 → ~10–15 m | Up | Must kick/duck-dive against float |
| Neutral | ~10–25 m (session-dependent) | ~0 | Glide; weight for ~⅓ target depth, never shallower than ~10 m for safety |
| Negative / free-fall | Below neutral | Down | Stop kicking; sink |

Rule of thumb: **neutral ≈ one third of planned depth**, floored at ~10 m ([AIDA 3](https://www.nucsubaquatique.com/wp-content/uploads/go-x/u/88fb099f-3f1b-43ef-b7e3-65d5ff7dae7e/Manuel-AIDA-3.pdf)). Depth’s soft band around **~22 m** matches a mid-session CWT feel.

### Residual volume (RV)

- **RV** ≈ air left after a maximal exhale; often ~20–25% of TLC ([AIDA 3](https://www.nucsubaquatique.com/wp-content/uploads/go-x/u/88fb099f-3f1b-43ef-b7e3-65d5ff7dae7e/Manuel-AIDA-3.pdf)).
- Example: TLC 6 L, RV 1.5 L → Boyle reaches RV at \(P = 6/1.5 = 4\) ATA → **~30 m**.
- Elite / large TLC:RV ratios push the simple RV-depth deeper; blood shift goes deeper still.

### What happens *past* RV (critical for the game)

Naïve \(V = V_0 / P\) forever is **wrong for buoyancy**:

1. Chest wall + airways resist further collapse; volume reduction becomes nonlinear and much slower past ~RV ([Tetzlaff et al. 2024](https://www.germanjournalsportsmedicine.com/archive/archive-2024/issue-6/physiological-challenges-and-adaptations-in-competitive-freediving)).
2. **Thoracic blood shift** (~0.75–1.2 L) replaces gas space with incompressible blood, allowing depth beyond the TLC/RV ratio without the thorax continuing to shrink like a free balloon ([Schaefer et al.; reviews in](https://pmc.ncbi.nlm.nih.gov/articles/PMC8299524/) [PMC8299524](https://pmc.ncbi.nlm.nih.gov/articles/PMC8299524/), [PMC8176094](https://pmc.ncbi.nlm.nih.gov/articles/PMC8176094/)).
3. Neoprene compression also **asymptotes** (closed cells crush toward a floor).

**Buoyancy implication:** after neutral, net downward force increases for a while, then **plateaus**. From ~30–40 m onward, further Boyle shrinkage of remaining gas is tiny, so sink rate barely rises. Forum/coach reports: buoyancy change from ~30 m on is slight; terminal freefall ~1–1.5 m/s when streamlining ([DeeperBlue freefall thread](https://forums.deeperblue.com/threads/cwt-what-happened-to-gravity-during-freefall.83918/), [DeeperBlue freefall guide](https://www.deeperblue.com/guide-to-freefalling-in-freediving/)).

**Game clamp (do this):**

```text
V_lung(d) = max(V_boyle(d), V_RV_eff)   // floor at effective RV (optionally lowered by blood-shift)
V_suit(d) = V_suit0 / (1 + k·d/10) → asymptote to V_suit_min
F_buoy_net(d) → BUOYANCY_DEEP_CLAMP   // never more negative past RV_DEPTH
```

Do **not** let `lerp(surface, deep, depth/∞)` or unbounded `1/P` make sink force diverge.

`src/core/buoyancy.js` already floors Boyle lung volume at `RV_FRACTION` and clamps compression depth at `RV_DEPTH_M` (~40 m). Keep that property: **never let net buoyancy keep diving past RV**.

---

## 3. Speeds — monofin / dolphin kick

| Context | Typical speed | Notes |
| --- | --- | --- |
| DYN monofin (horizontal) | **~1.0–1.2 m/s** | Efficient cruise; bifins ~0.8–1.0 ([Ocean Hunter DYN notes](https://www.oceanhunter.co.nz/resources/Articles/Dynamic+Apnea.html)) |
| CWT kick phase (vertical) | **~1.2–1.5 m/s** | Fighting positive buoyancy early ([FreedivingForAll CWT](https://freedivingforall.com/blog/cwt-vs-free-immersion-freediving)) |
| Efficient free-fall | **~1.0 m/s** target | Coach rule of thumb ([DeeperBlue](https://www.deeperblue.com/guide-to-freefalling-in-freediving/), [Freefall Academy](https://www.freefallacademy.net/freefall-in-freediving/)) |
| Deep streamlined freefall | **~1.5 m/s** | Reported with deep negative buoyancy ([DeeperBlue forum](https://forums.deeperblue.com/threads/cwt-what-happened-to-gravity-during-freefall.83918/)) |
| Elite CWT overall | **~1 m/s** average | e.g. 130 m in ~130 s descent ([InDEPTH](https://indepthmag.com/how-do-competitive-freedivers-stay-safe/)) |
| Olympic underwater dolphin kick | **~1.1–1.85 m/s** | Pool undulation study ([PubMed 18986721](https://pubmed.ncbi.nlm.nih.gov/18986721/)) |

**~6 m/s is unrealistic** (sprint-boat territory relative to human monofin). Depth HUD showing ~6 with `MAX_SPEED = 12` / `THRUST_FORCE = 14` is the bug: clamp cruise and freefall into the **1–2 m/s** band (see tuning doc).

---

## 4. Mammalian dive response (MDR), O₂ / CO₂, blackout

### MDR (game-usable)

Triggered by apnea + (especially) facial immersion / cool water ([Lindholm & Lundgren, J Appl Physiol 2009](https://journals.physiology.org/doi/full/10.1152/japplphysiol.90991.2008); [Patrician et al. PMC8176094](https://pmc.ncbi.nlm.nih.gov/articles/PMC8176094/)):

| Effect | Feel in-game |
| --- | --- |
| Bradycardia | HR falls over depth + dive time (mild floor, not medical) |
| Peripheral vasoconstriction | Preferential O₂ for brain/heart → slower O₂ drain |
| Splenic contraction | Small delayed O₂ “bonus” / hematocrit bump (~few %) |

Depth’s Slice 2 pattern (`mdr` from depth+time → O₂ spare + HR floor) is directionally right.

### O₂ / CO₂ during a depth dive

- Surface breath-hold: \(p_a\mathrm{O}_2\) falls, \(p_a\mathrm{CO}_2\) rises roughly with time.
- **Descent:** alveolar \(p\mathrm{O}_2\) and \(p\mathrm{CO}_2\) **rise** with ambient pressure (compression); O₂ can look “fine” deep even late in the dive ([Tetzlaff 2024](https://www.germanjournalsportsmedicine.com/archive/archive-2024/issue-6/physiological-challenges-and-adaptations-in-competitive-freediving)).
- **Ascent:** decompression drops alveolar \(p\mathrm{O}_2\) fast; O₂ can diffuse **blood → lung** (reverse) → arterial hypoxia spikes in the last ~10–15 m ([PMC8176094](https://pmc.ncbi.nlm.nih.gov/articles/PMC8176094/); [RAID OW Freediver Rescue](https://gofreediving.co.uk/wp-content/uploads/2024/04/5.-RAID-Open-Water-Freediver-%E2%80%93-Rescue_15-Dec23.pdf)).

CO₂ is the usual **urge-to-breathe** signal. **Hyperventilation** lowers CO₂ without adding much O₂ → delayed urge → higher blackout risk ([AIDA 2](https://img1.wsimg.com/blobby/go/3317b3ab-c286-4ce0-ab1d-fd539c7b1a93/downloads/5bffa901-6fec-4d13-92b4-8129cc50a0ca/AIDA2%20-%20Manual%20v2.2%202026.pdf?ver=1790165473346)).

### Blackout types (teachable, not clinical)

| Type | When | Mechanism (simplified) |
| --- | --- | --- |
| Deep | Near bottom / deep | O₂ exhausted under load |
| Shallow-water | Last ~10–15 m ascent | Rapid \(p\mathrm{O}_2\) drop on decompression |
| Surface | At/just after surfacing | Same + gravity/BP; monitor ≥~30–45 s |

Approximate hypoxia guide (inspired \(P\mathrm{pO}_2\) ATA, teaching tables — [RAID](https://gofreediving.co.uk/wp-content/uploads/2024/04/5.-RAID-Open-Water-Freediver-%E2%80%93-Rescue_15-Dec23.pdf)):

| \(P\mathrm{pO}_2\) | Rough meaning |
| --- | --- |
| 0.21 | Air at surface |
| ~0.16 | Hypoxic feel |
| ~0.12 | Blackout likely |
| ~0.10 | Consciousness limit (teaching) |

Lab/apnea: loss of motor control near end-tidal \(P\mathrm{O}_2\) ~20–23 mmHg ([Lindholm & Lundgren 2006](https://pmc.ncbi.nlm.nih.gov/articles/PMC8176094/)).

**Game tip:** optional “ascent risk” multiplier on O₂ drain / blackout chance in the last 10–15 m even if the deep segment looked safe.

---

## 5. Partial pressures (simple formulas)

**Dalton:** \(P_\mathrm{total} = \sum p_i\), and for dry air fractions:

\[
p\mathrm{O}_2 = 0.21 \cdot P_\mathrm{ATA},\quad p\mathrm{N}_2 \approx 0.78 \cdot P_\mathrm{ATA}
\]

Examples (inspired air, ignoring metabolism):

| Depth | \(P\) | \(p\mathrm{O}_2\) | \(p\mathrm{N}_2\) |
| --- | --- | --- | --- |
| 0 m | 1 ATA | 0.21 | 0.78 |
| 10 m | 2 | 0.42 | 1.56 |
| 20 m | 3 | 0.63 | 2.34 |
| 30 m | 4 | 0.84 | 3.12 |

Breath-hold metabolism + reverse O₂ diffusion on ascent break the “fraction fixed” picture — use pressure scaling for *feel*, not as a medical sim.

mmHg convenience: surface dry \(p\mathrm{O}_2 \approx 0.21 \times 760 \approx 160\) mmHg alveolar lower (~100 mmHg arterial).

---

## 6. Recommended simulation shape (Depth)

### Buoyancy

```text
neutralDepth ≈ 22 m          // match FREEFALL_DEPTH
rvDepth      ≈ 30–35 m       // TLC/RV toy athlete; blood-shift allows deeper safely in lore
lungVol(d)   = max(TLC / (1+d/10), RV_eff)
suitVol(d)   = lerp toward suitMin by ~40 m
buoyNet(d)   = weightTerms + ρg*(lungVol+suitVol+bodyIncomp)
             → clamp to [BUOY_MIN, BUOY_MAX] with BUOY_MIN = BUOYANCY_DEEP (no diverge past RV)
```

### Speed

```text
cruiseTarget     ≈ 1.1–1.3 m/s   // monofin thrust cruise
freefallTerminal ≈ 1.0–1.5 m/s // drag balances deep negative buoyancy
MAX_SPEED        ≈ 2.0–2.5 m/s // hard clamp (sprint / short burst ceiling)
```

Never leave `MAX_SPEED` at 12–14 if the HUD is in real m/s.

### Breath

Keep distinct O₂ (fuel) vs CO₂ (urge). MDR mildly slows O₂ use and lowers HR with depth/time. Optional: boost blackout probability on ascent when O₂ already low.

---

## 7. Sources (reputable / teaching)

| Topic | Source |
| --- | --- |
| Boyle / Dalton | [Kaizen Physics for Freediving](https://kaizenfreediving.com/freediving-book/physics-for-freediving/); [Diving and oxygen, PMC](https://pmc.ncbi.nlm.nih.gov/articles/PMC1114047/) |
| Buoyancy / NB / freefall | [AIDA 3 manual](https://www.nucsubaquatique.com/wp-content/uploads/go-x/u/88fb099f-3f1b-43ef-b7e3-65d5ff7dae7e/Manuel-AIDA-3.pdf); [WSF Management](https://gofreediving.co.uk/wp-content/uploads/2017/02/WSF-FD-4-Management_ENG_v1.01.pdf); [DeeperBlue freefall](https://www.deeperblue.com/guide-to-freefalling-in-freediving/) |
| RV, blood shift, gases | [Tetzlaff et al. 2024](https://www.germanjournalsportsmedicine.com/archive/archive-2024/issue-6/physiological-challenges-and-adaptations-in-competitive-freediving); [PMC8299524](https://pmc.ncbi.nlm.nih.gov/articles/PMC8299524/); [PMC8176094](https://pmc.ncbi.nlm.nih.gov/articles/PMC8176094/) |
| Diving response | [Lindholm & Lundgren 2009](https://journals.physiology.org/doi/full/10.1152/japplphysiol.90991.2008) |
| Speeds | [Ocean Hunter DYN](https://www.oceanhunter.co.nz/resources/Articles/Dynamic+Apnea.html); [FreedivingForAll CWT](https://freedivingforall.com/blog/cwt-vs-free-immersion-freediving); [InDEPTH](https://indepthmag.com/how-do-competitive-freedivers-stay-safe/); [PubMed 18986721](https://pubmed.ncbi.nlm.nih.gov/18986721/) |
| Blackout teaching | [RAID OW Freediver Rescue](https://gofreediving.co.uk/wp-content/uploads/2024/04/5.-RAID-Open-Water-Freediver-%E2%80%93-Rescue_15-Dec23.pdf); [AIDA 2](https://img1.wsimg.com/blobby/go/3317b3ab-c286-4ce0-ab1d-fd539c7b1a93/downloads/5bffa901-6fec-4d13-92b4-8129cc50a0ca/AIDA2%20-%20Manual%20v2.2%202026.pdf?ver=1790165473346) |

---

## 8. Mapping to current `src/core`

| Constant / fn | Today | Physics note |
| --- | --- | --- |
| `FREEFALL_DEPTH = 22` (`constants.js`) | OK | Neutral band midpoint |
| `buoyancyAt()` + `lungVolumeRatio()` (`buoyancy.js`) | Boyle + **RV floor** | Correct shape — do not remove the clamp |
| `THRUST_FORCE = 14`, `MAX_SPEED = 12` | Too hot | Yields ~6 m/s HUD — retune per [`game-tuning.md`](./game-tuning.md) |
| Breath / MDR (`breath.js` + `profiles.js`) | Profiled stores + MDR + depth pO₂ / SWB bump | Beginner ≥60 s glide; pro ~130 m / 3.5–4.5 min budget |
