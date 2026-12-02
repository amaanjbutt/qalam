# qalam: Nastaliq for creative coders

qalam (قلم, the reed pen) is a small TypeScript toolkit for drawing with Arabic-script type: Nastaliq and Naskh shaped properly, turned into outlines you can bend, measured in the calligrapher's own unit, and sent to a pen plotter. It sits under three pieces at [amaanjbutt.pages.dev](https://amaanjbutt.pages.dev): [Kashida](https://amaanjbutt.pages.dev/work/kashida/) (justification), [Nuqta](https://amaanjbutt.pages.dev/work/nuqta/) (Ibn Muqla's proportioned letters) and [.nfo](https://amaanjbutt.pages.dev/work/nfo/) (Urdu in text mode).

The browser's text engine shapes Urdu beautifully and then hands you a sealed envelope: you can draw the text, but you cannot ask where a letter is, stretch one join, or plot a single stroke. qalam opens the envelope. This tutorial goes from one shaped word to a file a plotter can draw.

| File | What it does |
|---|---|
| `hb.ts` | HarfBuzz shaping, variable axes, glyph outlines; `justifyAxis` |
| `path.ts` | runs to SVG and canvas; flattening; points at equal arc length; `SVGGlyphs` |
| `nuqta.ts` | the reed pen's dot as a unit; Ibn Muqla's alif and circle; nib sweeps |
| `kashida.ts` | where a word may stretch, ranked |
| `linebreak.ts` | Knuth-Plass and greedy breaking; evenness and rivers |
| `clip.ts` | unions, offsets and contour fills (Clipper2) |
| `centre.ts` | centrelines for single-stroke plotting (Skeleton Tracing) |
| `plot.ts` | hatching, path ordering, layered plotter SVG |
| `rune.ts`, `cp437.ts` | UTF-8 after Plan 9's `rune.c`; code page 437 |

## Two more tutorials

- [How Arabic script justifies a line](docs/how-arabic-script-justifies-a-line.md): kashida ranked and stretched, Knuth-Plass, and a fair measure of the result.
- [Draw a letter from a reed pen's dot](docs/draw-a-letter-from-a-reed-pens-dot.md): Ibn Muqla's alif and circle, centrelines, a flat nib, a plotter file.

## Install

```
npm install github:amaanjbutt/qalam harfbuzzjs clipper2-wasm skeleton-tracing-js
```

The fonts are not included. Gulzar and Noto Naskh Arabic are in the [google/fonts](https://github.com/google/fonts) repository under the SIL Open Font License; keep TrueType copies for HarfBuzz.

## 1. Load a font that HarfBuzz can read

HarfBuzz reads TrueType and OpenType, not WOFF2, so keep a `.ttf` beside the `.woff2` you give CSS. Gulzar is a free Nastaliq (The Gulzar Project Authors, SIL OFL); Noto Naskh Arabic is the Naskh.

```ts
import { QFont } from "./hb";

const gulzar = await QFont.load("fonts/Gulzar.ttf");
const naskh = await QFont.load("fonts/NotoNaskhArabic.ttf");
```

qalam loads harfbuzzjs on first use. In the browser it imports `/qalam/hb/index.mjs` (a copy of `harfbuzzjs/dist`), because harfbuzzjs uses top-level await and Vite's default build target refuses to bundle it; in Node it imports the package. Set `globalThis.QALAM_HB_URL` to load it from elsewhere.

## 2. Shape a word, and watch Nastaliq step downhill

```ts
const run = gulzar.shape("نستعلیق", { dir: "rtl" });
run.glyphs;   // [{ g, cl, ax, dx, dy }, ...] in visual order, left to right, font units
run.width;    // advance of the whole word
```

`g` is the glyph id, `cl` the index of the character it came from, `ax` the advance, `dx` and `dy` the offsets. Naskh sits on its baseline; Nastaliq does not. The same word, نستعلیق, is 2.25 em wide in Gulzar and 2.96 em in Noto Naskh, and its glyph offsets span 1.65 em vertically in Gulzar against 0.44 em in Naskh: the word walks down a staircase into the baseline and its dots follow it. Any creative code that assumes one baseline will put Nastaliq's dots in the wrong postcode.

## 3. Draw it

Outlines come from HarfBuzz's draw API (`hb_font_draw_glyph`), already positioned:

```ts
import { runToCanvas, runToSVG, SVGGlyphs } from "./path";

ctx.beginPath();
runToCanvas(ctx, gulzar, run, { x: 40, y: 180, size: 96 });   // size: output units per em
ctx.fill();

const d = runToSVG(gulzar, run, { x: 40, y: 180, size: 96 });  // one path for the word

const glyphs = new SVGGlyphs(gulzar, "q");                     // or <use> one path per glyph
const body = glyphs.run(run, { x: 40, y: 180, size: 96 });
const svg = `<svg viewBox="0 0 400 300">${glyphs.defs()}${body}</svg>`;
```

`stretch: (i) => extra` widens glyph `i` by `extra` output units, which is how a kashida becomes glue (see the Kashida tutorial, "How Arabic script justifies a line"). `only: (i) => boolean` draws some glyphs and skips the rest without losing their advance, which is how the dots can be drawn in red and the letters in black.

## 4. Measure in dots

A calligrapher does not measure in millimetres. Press the reed's flat nib down and pull it its own width: the mark is a rhombus, the nuqta, and it is the ruler. In Ibn Muqla's proportioned script (al-khatt al-mansub, tenth century) the alif is a set number of dots tall, stacked point to point, and a circle whose diameter is the alif holds the other letters' curves.

```ts
import { nuqta, penForUnit, mansub, ladder, sweep } from "./nuqta";

const unit = 24;                       // one dot is 24 px tall
const pen = penForUnit(unit);          // the nib width that makes it so
const dot = nuqta(100, 100, pen);      // four corners of the rhombus
const m = mansub(unit, 5);             // { alif: 120, radius: 60 }: a five-dot alif and its circle
const rule = ladder(20, 40, unit, 5);  // the five dots, stacked, for the margin
const stroke = sweep([[0, 0], [0, m.alif]], pen);  // a nib dragged down the alif: one quad per segment
```

Change the 5 and everything drawn from `m` re-proportions. That one number is the whole style; Nuqta shows what happens when you turn it.

## 5. Walk along a letter

```ts
import { flatten, atEqualArcLength } from "./path";

const contours = flatten(gulzar.outline(run.glyphs[1].g));   // polylines, font units, y up
const beads = atEqualArcLength(contours[0], 40);             // a point every 40 units, with its angle
```

Equal arc length is what a plotter's pen respects and a parametric curve does not: Bézier parameters bunch up on tight curves. Put a nuqta at each bead and the letter is drawn in its own unit.

## 6. One line per stroke

Plotters draw lines, not fills, and Nastaliq's hairlines are thinner than most pens. `centrelines` draws the run into a canvas, thins it, and traces the skeleton (Lingdong Huang's Skeleton Tracing):

```ts
import { centrelines } from "./centre";

const c = document.createElement("canvas"); c.width = 800; c.height = 300;
const x = c.getContext("2d")!;
x.fillStyle = "#fff"; x.fillRect(0, 0, 800, 300); x.fillStyle = "#000";
x.beginPath(); runToCanvas(x, gulzar, run, { x: 40, y: 200, size: 160 }); x.fill();
const lines = centrelines(c);   // polylines, canvas pixels
```

Thick-thin strokes leave small spurs at the swells; trim polylines shorter than a dot.

## 7. Union, offset, fill

```ts
import { clipper, union, offset, contourFill } from "./clip";
import wasm from "clipper2-wasm/dist/es/clipper2z.wasm?url";   // Vite; omit in Node

const m2 = await clipper(wasm);
const shape = union(m2, stroke);              // the nib's quads become one outline
const fat = offset(m2, shape, 2);             // grow by 2 units, round joins
const rings = contourFill(m2, shape, 1.2);    // concentric passes for the pen
```

## 8. Send it to a plotter

```ts
import { hatch, order, plotterSVG } from "./plot";

const fill = hatch(shape, 1.2, Math.PI / 4);   // even-odd, so holes stay holes
const { paths } = order(fill);                  // nearest-neighbour, flipping paths when shorter
const file = plotterSVG({
  widthMM: 210, heightMM: 297, viewBox: [0, 0, 2100, 2970],
  layers: [{ name: "ink", stroke: "#1d1a16", paths, width: 3 }],
});
```

Each layer is an Inkscape layer, so one pen per layer survives into vpype: `vpype read letter.svg linemerge linesort write out.svg`.

## Credits and licences

- HarfBuzz (Behdad Esfahbod and contributors) and harfbuzzjs: MIT.
- Clipper2 (Angus Johnson; now PolyClipping/Clipper2), compiled by Erik Sombroek as clipper2-wasm: Boost Software License 1.0.
- Skeleton Tracing (Lingdong Huang), skeleton-tracing-js: MIT.
- Gulzar (The Gulzar Project Authors) and Noto Naskh Arabic (The Noto Project Authors): SIL Open Font License 1.1.
- Ibn Muqla's rules after the reconstructions in Ahmed Moustafa and Stefan Sperl, *The Cosmic Script*, and J. R. Osborn, *Letters of Light*.
- qalam: MIT licence (see `LICENSE`).
