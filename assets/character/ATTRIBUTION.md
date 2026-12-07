# Character asset attribution

## anatomical-human.glb (primary)

| | |
| --- | --- |
| **Title** | Anatomical human (MakeHuman hm08) |
| **Author** | MakeHuman Community (core hm08 body + default skeleton/weights); packaged as Schmoove `anatomical.glb` |
| **License** | [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/) (public domain dedication) |
| **MakeHuman license** | https://www.makehumancommunity.org/about/license.html |
| **Body source** | https://github.com/makehumancommunity/makehuman/blob/master/makehuman/data/3dobjs/base.obj |
| **Packaged download** | https://www.ronakpai.com/schmoove/models/human/anatomical.glb |
| **Waiver text** | [`LICENSE-anatomical-human.txt`](./LICENSE-anatomical-human.txt) |
| **Budget** | ~20 290 triangles, ~631 KB GLB, 19-bone skinned skeleton |

CC0: no attribution required; recorded here for Depth provenance.

Packaging notes (Schmoove): body-only geometry, height normalized, closed head, rounded hands, skin weights consolidated to 19 animated bones. Depth does not include MakeHuman application code.

## male-base.glb (legacy, unused at runtime)

| | |
| --- | --- |
| **Title** | Male Base Mesh |
| **Author** | orange-juice-games |
| **License** | [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/) |
| **Source** | https://orange-juice-games.itch.io/male-base-mesh |
| **Mirror** | https://github.com/BoQsc/Godot-3D-Male-Base-Mesh |
| **Waiver text** | [`LICENSE-male-base.txt`](./LICENSE-male-base.txt) |
| **Budget** | ~1 804 triangles — superseded for silhouette by anatomical-human.glb |

## Depth-owned additions

Procedural monofin blade, foot pocket, tip joint, dive mask / hood overlays, and kick-math bone drive live in `src/character/` and are **not** part of the CC0 body.
