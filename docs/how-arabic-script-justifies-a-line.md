# How Arabic script justifies a line

A tutorial for the Kashida typesetter (`examples/kashida-engine.ts`), built on qalam (`src/`). By the end you will have shaped an Urdu word, found the one join in it that may be stretched, stretched it to an exact width, and set a whole paragraph with optimal line breaks and kashida as glue. Everything runs in the browser or in Node.

## 1. Why a line can grow inside a word

A justified Latin line can only grow at its spaces. Arabic letters join, so an Arabic-script line can also grow at a join, by drawing it out. The drawn-out join is called **kashida**. A plain-text approximation, the character U+0640 ARABIC TATWEEL (ـ), has a fixed width like any character; a scribe's kashida has whatever width the line needs. We will use the tatweel to get the joining right and then draw it at the width we want.

## 2. Shape a word

HarfBuzz turns characters into positioned glyphs. qalam wraps harfbuzzjs; HarfBuzz reads TrueType, not WOFF2, so load the `.ttf`.

```ts
import { QFont } from "../src/hb";

const naskh = await QFont.load("fonts/NotoNaskhArabic.ttf");
const run = naskh.shape("شبنم", { dir: "rtl" });
console.log(run.width / naskh.upem, "em wide");   // glyphs come back left to right, in font units
```

In Node, read the file yourself: `new QFont(await harfbuzz(), readFileSync(path))`.

## 3. Find the joins, then rank them

A kashida can only sit between two letters that actually connect: the first must join forward (a dual-joining letter such as ب or س) and the second must join backward. Not all joins are equal. The W3C's Arabic layout requirements (ALREQ §7.2.5) ask for preferred joins and at most one kashida a word, but give no order. The order typesetters use is kept in LibreOffice and cites khtt.net:

1. after a tatweel the writer typed
2. after Seen or Sad
3. before a final Teh Marbuta, Heh or Dal
4. before a final Alef, Tah, Lam, Kaf or Gaf
5. before a medial Beh that comes before Reh or Yeh
6. before a final Waw, Ain, Qaf or Feh
7. before the final form of any other letter

```ts
import { kashidaPoints, bestKashida } from "../src/kashida";

kashidaPoints("شبنم");   // [{ at: 1, priority: 2 }, { at: 3, priority: 7 }]
bestKashida("پیالہ");    // { at: 4, priority: 3 }: the final heh beats the alef
```

`at` is a UTF-16 index: the kashida goes between `word[at - 1]` and `word[at]`.

## 4. Stretch it to an exact width

Insert a tatweel at the chosen join and shape again; HarfBuzz now picks the joined forms on both sides. The tatweel is a glyph like any other, so when drawing we give it the extra width the line needs. `runToSVG` stretches any glyph you name.

```ts
import { insertTatweel } from "../src/kashida";
import { runToSVG } from "../src/path";

const k = bestKashida("شبنم")!;
const t = insertTatweel("شبنم", k.at);
const run1 = naskh.shape(t.text, { dir: "rtl" });
const i = run1.glyphs.findIndex((g) => g.cl === t.index);     // the tatweel glyph
const size = 48, extra = 0.5 * size;                          // half an em longer
const d = runToSVG(naskh, run1, { x: 10, y: 60, size, stretch: (g) => (g === i ? extra : 0) });
document.querySelector("svg path")!.setAttribute("d", d);
```

## 5. The Latin cousin: a width axis

Latin has no joins, but a variable font can widen a word. `justifyAxis` is the loop HarfBuzz runs in `hb_shape_justify` (which harfbuzzjs does not export): bisect the axis until the shaped width meets the target.

```ts
import { justifyAxis } from "../src/hb";

const anybody = await QFont.load("fonts/AnybodyStretch.ttf");  // width axis 100 to 150
const target = anybody.width("justification") * 1.15;
const { value } = justifyAxis(anybody, "justification", "wdth", target, 100, 150);
// style.fontVariationSettings = `'wdth' ${value}`
```

## 6. Break the paragraph once, properly

Greedy breaking fills each line and moves on. Knuth and Plass choose all the breaks together, minimising the sum of squared "badness" over the paragraph. Each word becomes a box; a word with a kashida point also carries stretch.

```ts
import { setParagraph } from "../examples/kashida-engine";

const words = "نہ گل سے ہے غرض تیرے، نہ ہے گلزار سے مطلب".split(" ");
const s = setParagraph(naskh, "arabic", words, 14, "kashida");   // 14 ems, Knuth-Plass + kashida
s.lines[0].words;   // each with x, width, its shaped run, and the tatweel to stretch
s.ev;               // the evenness: sd and widest space in ems, rivers
```

Inside, the slack on each line goes to the spaces until they would stretch past half their allowance; then kashidas join, best rank first, none within 1.5 ems of one on the line above (ALREQ: kashidas close together look unnatural). Try `"first"` and `"optimal"` in place of `"kashida"` to see what the breaking alone does.

## 7. Measure, don't admire

`s.ev.sd` is the standard deviation of space widths on justified lines; `s.ev.rivers` counts chains of spaces that overlap from line to line for three lines or more. On Sama's four public-domain poems at ten measures, first fit gave 0.087 em, Knuth-Plass 0.060 em, and Knuth-Plass with kashida 0.020 em, as measured for the [Kashida](https://amaanjbutt.pages.dev/work/kashida/) page. Rivers hardly moved, which is worth knowing before you promise anyone a river-free page.

## 8. Print it

`setVerse(font, words, width)` fills one half-line to an exact width, the way a copyist sets a ghazal in two equal boxes. The Kashida page uses it to draw its A4 specimen, with every glyph as an outline so the file needs no fonts.

## Licence and credits

Code: MIT. HarfBuzz and harfbuzzjs: MIT. Fonts: Noto Naskh Arabic and Anybody, SIL Open Font License 1.1. Ranking after LibreOffice's `kashida.cxx` and khtt.net; rules from W3C ALREQ §7.2.
