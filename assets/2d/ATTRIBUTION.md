# 2D sprite attribution

| | |
| --- | --- |
| **Files** | `diver-body.png`, `monofin.png` |
| **Origin** | AI-generated concept art commissioned for Depth (Julien Demarque / project store concept sheets) |
| **Source sheets** | Project media `concept/freediver-2d-streamline.jpg`, `concept/freediver-2d-kick-cycle.jpg`; cropped sprites under `concept/sprites/` |
| **Processing** | White-background keyed to transparent PNG, horizontally oriented for local +X (fingertips → feet), cropped and resized for phone (~2× CSS display); alpha fringe softened (2× upsample + edge blur + defringe) for monofin/body AA |
| **License** | Project-owned for Depth. Not third-party stock. No external license obligations. |
| **NOTICE** | See [`NOTICE`](./NOTICE) |

Procedural kick-math spine deformation and depth tint live in `src/2d/diver.js` and are not part of the painted art.
