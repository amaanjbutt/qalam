# Draw a letter from a reed pen's dot

A tutorial for Nuqta (amaanjbutt.pages.dev/work/nuqta), built on qalam (`src/`). You will measure a font in its own dots, reduce a letter to the line a pen would follow, redraw it with a flat nib whose dot is a set fraction of the alif, and save the result as a file a pen plotter can draw.

![Draw a letter from a reed pen's dot, in six steps](reed-pen-six-steps.svg)

## 1. The rule

Cut a reed pen to a flat nib, press it down and pull it its own width: the mark is a rhombus, the **nuqta**. In Ibn Muqla's proportioned script (al-khatt al-mansub, tenth century) the nuqta is the unit. The alif is a fixed number of dots tall, stacked point to point, and the circle whose diameter is the alif holds the other letters' curves. His treatises are lost; those two rules are what the reconstructions agree on (Moustafa and Sperl, *The Cosmic Script*; Osborn, *Letters of Light*).

```ts
import { nuqta, penForUnit, mansub } from "../src/nuqta";

const m = mansub(94, 5);                // a 94-unit dot, five to the alif: { alif: 470, radius: 235 }
const pen = penForUnit(m.unit);         // the nib width that leaves a dot 94 units tall
const dot = nuqta(100, 100, pen);       // the rhombus, as four corners
```

## 2. Measure a font in its own dots

Every Naskh font hides a ruler. Shape the alif and a dotted letter with HarfBuzz, flatten their outlines, and the smallest contour of ب is the font's dot.

```ts
const alif = bbox(contours("ا"));
const dot = bbox([smallest(contours("ب"))]);
alif.h / dot.h;   // Noto Naskh Arabic: 0.671 / 0.138 = 4.86 dots
```

Noto Naskh's alif stands 4.86 of its own dots, close to the five usually given for Naskh. Its ب is 0.97 alifs wide.

## 3. Separate the dots from the body

A contour is a dot if its area is within 45% of the font's own dot and it is about as wide as it is tall. On the 38 letters of the Urdu alphabet this finds exactly the 29 dots on the 17 dotted letters, and correctly leaves the small ط on ٹ, ڈ and ڑ as part of the body.

## 4. Find the line the pen followed

Fill the body into a bitmap, thin it to one pixel, and trace the result into polylines (Lingdong Huang's Skeleton Tracing). Smooth it (two passes of Chaikin), simplify it (Ramer-Douglas-Peucker, 0.0015 em), and throw away spurs shorter than a dot. In the browser, `centrelines(canvas)` in `src/centre.ts` does the same from a canvas.

## 5. Redraw it with the nib

Scale every letter by the same factor, so the alif is the height you chose: relative proportions survive, and a proportioned script is nothing but its relative proportions. Then drag the nib along each polyline. A flat nib at a fixed angle swept along a segment covers a parallelogram; the union of those is the stroke, thick where the pen moves across its edge and thin where it moves along it.

```ts
import { sweep } from "../src/nuqta";
import { clipper, union } from "../src/clip";
import { hatch } from "../src/plot";

const M = await clipper(wasmUrl);
const quads = centreline.flatMap((line) => sweep(line, pen, -Math.PI / 4));
const stroke = union(M, quads);                 // one outline per connected stroke
const fill = hatch(stroke, 3.2, Math.PI / 4);   // plotter hatching, holes respected
```

Now change the 5 to a 3 or a 9 and redraw. The nib is the same, the alif is not, so the whole alphabet turns heavy or light at once. That single number is the difference between scripts more than any change of shape.

## 6. Draw it in dots instead

`atEqualArcLength(line, unit)` returns a point every dot-length along the stroke. Put a nuqta at each and the letter is drawn literally in its own unit. Then do what Vera Molnár did with her grids and let the dots drift: rotate, shift and occasionally drop each one, a little at the top of the sheet and more towards the bottom.

## 7. Plot it

```ts
import { order, plotterSVG } from "../src/plot";

const ink = order([...outline, ...fill]);       // nearest-neighbour, flipping strokes when shorter
const file = plotterSVG({ widthMM: 225, heightMM: 300, viewBox: [0, 0, 900, 1200],
  layers: [{ name: "construction", stroke: "#c8283a", paths: guides }, { name: "ink", stroke: "#2338a0", paths: ink.paths }] });
```

Each layer is one pen. Ordering matters more than it looks: on the A3 alphabet sheet it cuts the pen's travel through the air from 38.8 m to 3.5 m. vpype can take it further: `vpype read nuqta.svg linemerge linesort write out.svg`.

## Credits

Letters: Noto Naskh Arabic (SIL OFL 1.1). HarfBuzz and harfbuzzjs (MIT); Skeleton Tracing (MIT); Clipper2 via clipper2-wasm (Boost Software License). The disorder is after Vera Molnár's *(Des)Ordres*. Code: MIT.
