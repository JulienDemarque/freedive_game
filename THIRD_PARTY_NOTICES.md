# Third-party notices

Depth includes original code plus small adaptations of MIT-licensed techniques.
Runtime Three.js is vendored under `assets/vendor/three-0.160.0/` with its own LICENSE.

## IanCadle / Ultra-Water

- Source: https://github.com/IanCadle/Ultra-Water
- License: MIT (Copyright (c) 2026 Humpalumps)
- Used as: cookbook for Snell's window underside shading (roughness-blurred critical edge, deep TIR colour, sun transmission lobe), wave-coupled caustic look, caustic-modulated light shafts, and a phone quality / resolution profile.
- Adapted into: `src/atmosphere/water-surface.js`, `src/atmosphere/light-shafts.js`, `src/atmosphere/quality.js` (ideas + equations rewritten for Depth's single-pass phone path — **not** a fork or vendored copy of Ultra-Water's FFT / RT pipeline).

## CaffeineViking / osgw (Gerstner)

- Source: https://github.com/CaffeineViking/osgw (gerstner.glsl)
- License: MIT
- Used in: Gerstner displacement helpers mirrored in `src/atmosphere/water-surface.js` / `water-surface-math.js` (GPU Gems Ch.1 math).

## Hash without Sine (Dave Hoskins)

- Source: https://www.shadertoy.com/view/4djSRW
- License: MIT (Copyright (c) 2014 David Hoskins)
- Pattern used for compact `hash21` sparkles in atmosphere shaders (same family as Ultra-Water notices).

## Optional look references (ideas only — no code copied)

- Noniv/abyssal-garden (MIT) — depth falloff / ray presence
- gianfrancobarone/atoll-outer-reef (MIT) — depth-dependent light

## MIT License (applies to the MIT works above)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
