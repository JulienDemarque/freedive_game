# Depth — Freedive prototype (v0)

Phone-first vertical freedive slice. Hold to kick down, release to float/ascend. Breath drains underwater.

## Play

Open `index.html` via a local static server (ES modules require HTTP), or use the published Cursor app URL.

```bash
python3 -m http.server 8765 --bind 127.0.0.1
```

Then open `http://127.0.0.1:8765/`.

## Controls

- **Hold** anywhere (or Space / ↓) — kick / glide down
- **Release** — slow and float / drift up
- Surface near 0 m to recover O₂; empty O₂ = blackout

See project notes in the Freedive game store docs for simulated vs placeholder detail.
