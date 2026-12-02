/* Kashida's typesetter: the engine behind amaanjbutt.pages.dev/work/kashida, built on qalam. All lengths are in font units until they are turned into ems.

   Three settings of the same words:
     first   first-fit line breaking; the spaces take all the slack (what word processors do)
     optimal Knuth-Plass line breaking; the spaces take all the slack
     kashida Knuth-Plass line breaking with kashida as glue inside words; the slack is shared
             between the spaces and as few kashidas as possible, chosen by rank (qalam/kashida)
   For Latin text the "kashida" is the width axis of Anybody Stretch: one word gets wider.
   For Nastaliq (Gulzar) there is no tatweel at all: the font stretches a word by swapping its
   final be, te or kaf for an elongated form through the OpenType feature jalt (justification
   alternates). That is a step of about one em, not a glue, so the slack is met by choosing which
   alternates to take, and the spaces take what is left. */
import { QFont, type Shaped } from "../src/hb";
import { bestKashida, insertTatweel, TATWEEL } from "../src/kashida";
import { knuthPlass, greedy, evenness, type Word, type Line, type Evenness } from "../src/linebreak";

export type Mode = "first" | "optimal" | "kashida";
export type Script = "arabic" | "latin" | "nastaliq";
const rtl = (s: Script) => s !== "latin";
export const PARAMS = {
  /** TeX's defaults for interword glue: stretch 1/2 and shrink 1/3 of the space */
  spaceStretch: 0.5, spaceShrink: 1 / 3,
  /** longest kashida, in ems: ALREQ 7.2.5, long kashidas spoil the colour */
  kashidaMaxEm: 0.75,
  /** a kashida may not sit within this many ems of one on the line above (ALREQ 7.2.5) */
  stackEm: 1.5,
  /** Latin: how far the width axis may go (100 is the normal width) */
  wdthMax: 125,
  /** Latin: words shorter than this do not stretch */
  latinMinLetters: 5,
  tolerance: 2,
  /** kashidas join in once the spaces would stretch past this ratio (ALREQ 7.2.5: kashida
      changes the colour less than spacing does) */
  kashidaAt: 0.5,
};

export type SetWord = {
  text: string; x: number; w: number;
  run: Shaped;
  /** glyph index of the stretched tatweel (Arabic), or the width-axis value (Latin) */
  tatweel?: number; extra: number; wdth?: number;
  /** Nastaliq: glyph indices that changed to their elongated alternates */
  alt?: number[];
  priority?: number;
};
export type SetLine = { words: SetWord[]; gaps: [number, number][]; last: boolean; ratio: number };
export type Setting = { lines: SetLine[]; ev: Evenness; kashidas: number; loose: number; width: number; em: number };

type Prepared = {
  text: string; w: number;
  /** kashida or stretch capacity, font units; 0 if the word cannot stretch */ cap: number;
  priority: number;
  run0: Shaped; run1?: Shaped; base1?: number; tatIndex?: number; alt?: number[];
};

const prepCache = new WeakMap<QFont, Map<string, Prepared>>();

function prepArabic(f: QFont, word: string): Prepared {
  const run0 = f.shape(word, { dir: "rtl" });
  const k = bestKashida(word);
  if (!k) return { text: word, w: run0.width, cap: 0, priority: 99, run0 };
  const t = insertTatweel(word, k.at);
  const run1 = f.shape(t.text, { dir: "rtl" });
  const tg = f.gid(TATWEEL.codePointAt(0)!);
  const tatIndex = run1.glyphs.findIndex((g) => g.g === tg && g.cl === t.index);
  if (tatIndex < 0) return { text: word, w: run0.width, cap: 0, priority: 99, run0 };
  const base1 = run1.width - run1.glyphs[tatIndex].ax;
  return { text: word, w: run0.width, cap: PARAMS.kashidaMaxEm * f.upem, priority: k.priority, run0, run1, base1, tatIndex };
}

function prepLatin(f: QFont, word: string): Prepared {
  f.setAxes({ wdth: 100 });
  const run0 = f.shape(word);
  const letters = word.replace(/[^A-Za-z]/g, "").length;
  if (letters < PARAMS.latinMinLetters) return { text: word, w: run0.width, cap: 0, priority: 99, run0 };
  const wide = f.setAxes({ wdth: PARAMS.wdthMax }).width(word);
  f.setAxes({ wdth: 100 });
  // rank: longer words first, since they spread the stretch over more letters
  return { text: word, w: run0.width, cap: wide - run0.width, priority: 100 - letters, run0 };
}

function prepNastaliq(f: QFont, word: string): Prepared {
  const run0 = f.shape(word, { dir: "rtl" });
  const run1 = f.shape(word, { dir: "rtl", features: ["jalt"] });
  const gain = run1.width - run0.width;
  if (gain <= 1) return { text: word, w: run0.width, cap: 0, priority: 99, run0 };
  const alt = run1.glyphs.map((g, i) => (run0.glyphs[i]?.g !== g.g ? i : -1)).filter((i) => i >= 0);
  return { text: word, w: run0.width, cap: gain, priority: 1, run0, run1, alt };
}

function prepared(f: QFont, script: Script, word: string): Prepared {
  let m = prepCache.get(f);
  if (!m) { m = new Map(); prepCache.set(f, m); }
  const key = script + "|" + word;
  let p = m.get(key);
  if (!p) { p = script === "arabic" ? prepArabic(f, word) : script === "nastaliq" ? prepNastaliq(f, word) : prepLatin(f, word); m.set(key, p); }
  return p;
}

/** Set a paragraph. `measure` is the column width in ems. */
export function setParagraph(f: QFont, script: Script, words: string[], measure: number, mode: Mode): Setting {
  const em = f.upem;
  const W = measure * em;
  const sp = rtl(script) ? f.shape(" ", { dir: "rtl" }).width : (f.setAxes({ wdth: 100 }), f.width(" "));
  const space = { w: sp, stretch: sp * PARAMS.spaceStretch, shrink: sp * PARAMS.spaceShrink };
  const preps = words.map((w) => prepared(f, script, w));
  const boxes: Word[] = preps.map((p) => ({ w: p.w, stretch: mode === "kashida" ? p.cap : 0 }));
  const opts = { width: W, space, tolerance: PARAMS.tolerance };
  const lines: Line[] = mode === "first" ? greedy(boxes, opts) : knuthPlass(boxes, opts);
  const out: SetLine[] = [];
  let prevCentres: number[] = [];
  let kashidas = 0, loose = 0;
  for (const L of lines) {
    const ws = preps.slice(L.from, L.to);
    const gapsN = ws.length - 1;
    const natural = ws.reduce((s, p) => s + p.w, 0) + gapsN * sp;
    const slack = L.last ? 0 : W - natural;
    // natural left-to-right centres, for the no-stacking rule (RTL lines run from the right)
    const centres: number[] = [];
    { let x = 0; for (const p of ws) { centres.push(rtl(script) ? W - x - p.w / 2 : x + p.w / 2); x += p.w + sp; } }
    const chosen = new Set<number>();
    let ratio = 0;
    if (slack > 0) {
      const sStretch = gapsN * space.stretch;
      if (mode === "kashida" && script === "nastaliq") {
        // whole alternates only: take each (latest first, none stacked) if it brings the
        // spaces closer to their natural width than leaving it out would
        const pool = ws.map((p, i) => ({ i, p })).filter((c) => c.p.cap > 0).sort((a, b) => b.i - a.i);
        const clear = pool.filter((c) => !prevCentres.some((x) => Math.abs(x - centres[c.i]) < PARAMS.stackEm * em));
        let left = slack;
        for (const c of [...clear, ...pool.filter((c) => !clear.includes(c))]) {
          if (Math.abs(left - c.p.cap) < Math.abs(left)) { chosen.add(c.i); left -= c.p.cap; }
        }
        ratio = sStretch > 0 ? left / sStretch : left > 0 ? Infinity : 0;
      } else if (mode === "kashida") {
        // as few kashidas as possible, best rank first, later in the line on a tie,
        // skipping any that would sit right under one on the line above (unless needed)
        const pool = ws.map((p, i) => ({ i, p })).filter((c) => c.p.cap > 0)
          .sort((a, b) => a.p.priority - b.p.priority || b.i - a.i);
        const clear = pool.filter((c) => !prevCentres.some((x) => Math.abs(x - centres[c.i]) < PARAMS.stackEm * em));
        const order = [...clear, ...pool.filter((c) => !clear.includes(c))];
        let cap = sStretch;
        for (const c of order) {
          if (cap * PARAMS.kashidaAt >= slack && (sStretch > 0 || chosen.size)) break;
          chosen.add(c.i); cap += c.p.cap;
        }
        ratio = cap > 0 ? slack / cap : Infinity;
      } else ratio = sStretch > 0 ? slack / sStretch : Infinity;
    } else if (slack < 0) ratio = gapsN > 0 ? slack / (gapsN * space.shrink) : -1;
    if (!L.last && ratio > 1) loose++;
    // place the words
    const taken = script === "nastaliq" ? [...chosen].reduce((s, i) => s + ws[i].cap, 0)
      : [...chosen].reduce((s, i) => s + ws[i].cap * Math.min(ratio, mode === "kashida" ? 1 : 0), 0);
    const gapW = gapsN > 0 ? sp + (slack - taken) / gapsN : sp;
    const set: SetWord[] = [];
    const gaps: [number, number][] = [];
    let x = 0;
    ws.forEach((p, i) => {
      let w = p.w, extra = 0, run = p.run0, tatweel: number | undefined, wdth: number | undefined, alt: number[] | undefined;
      if (chosen.has(i) && script === "nastaliq" && p.run1) {
        run = p.run1; w = p.run1.width; alt = p.alt; kashidas++;
      } else if (chosen.has(i) && isFinite(ratio)) {
        const add = p.cap * Math.min(ratio, 1);
        if (script === "arabic" && p.run1) {
          run = p.run1; tatweel = p.tatIndex;
          extra = Math.max(0, p.w + add - p.base1!);   // the tatweel's drawn length
          w = p.base1! + extra;
        } else {
          // Latin: search the width axis for the target width (qalam justifyAxis, inlined to keep the run)
          const target = p.w + add;
          let lo = 100, hi = PARAMS.wdthMax;
          for (let k = 0; k < 20; k++) { const mid = (lo + hi) / 2; if (f.setAxes({ wdth: mid }).width(p.text) < target) lo = mid; else hi = mid; }
          wdth = (lo + hi) / 2;
          run = f.setAxes({ wdth }).shape(p.text);
          w = run.width; f.setAxes({ wdth: 100 });
        }
        if (extra > 0 || wdth) kashidas++;
      }
      set.push({ text: p.text, x, w, run, tatweel, extra, wdth, alt, priority: chosen.has(i) ? p.priority : undefined });
      x += w;
      if (i < gapsN) { gaps.push([x / em, (x + gapW) / em]); x += gapW; }
    });
    // RTL: mirror x so word 0 sits at the right edge
    if (rtl(script)) {
      for (const s of set) s.x = W - s.x - s.w;
      for (const g of gaps) { const a = measure - g[1], b = measure - g[0]; g[0] = a; g[1] = b; }
    }
    prevCentres = set.filter((s) => s.extra > 0 || s.wdth || s.alt).map((s) => s.x + s.w / 2);
    out.push({ words: set, gaps, last: L.last, ratio });
  }
  return { lines: out, ev: evenness(out), kashidas, loose, width: W, em };
}

export function tokens(text: string): string[] { return text.trim().split(/\s+/).filter(Boolean); }

/** Verse: one misra filled exactly to `width` font units, as a manuscript sets each half-line in
    its own box. Kashidas join in by rank until the spaces need stretch no further than
    PARAMS.kashidaAt; in verse a kashida may run to `maxEm`. Returns the words placed right to left. */
export function setVerse(f: QFont, words: string[], width: number, maxEm = 1.5): { words: SetWord[]; spaceEm: number; kashidas: number } {
  const em = f.upem;
  const sp = f.shape(" ", { dir: "rtl" }).width;
  const preps = words.map((w) => prepared(f, "arabic", w));
  const gapsN = words.length - 1;
  const natural = preps.reduce((s, p) => s + p.w, 0) + gapsN * sp;
  const slack = Math.max(0, width - natural);
  const sStretch = gapsN * sp * PARAMS.spaceStretch;
  const cap = (p: Prepared) => (p.cap ? maxEm * em : 0);
  const pool = preps.map((p, i) => ({ i, p })).filter((c) => c.p.cap > 0).sort((a, b) => a.p.priority - b.p.priority || b.i - a.i);
  const chosen = new Set<number>();
  let total = sStretch;
  for (const c of pool) { if (total * PARAMS.kashidaAt >= slack) break; chosen.add(c.i); total += cap(c.p); }
  const r = total > 0 ? Math.min(1, slack / total) : 0;
  const kUsed = [...chosen].reduce((s, i) => s + cap(preps[i]) * r, 0);
  const gapW = gapsN ? sp + (slack - kUsed) / gapsN : 0;
  const out: SetWord[] = [];
  let x = 0;
  preps.forEach((p, i) => {
    let w = p.w, run = p.run0, extra = 0, tatweel: number | undefined;
    if (chosen.has(i) && p.run1) { run = p.run1; tatweel = p.tatIndex; extra = Math.max(0, p.w + cap(p) * r - p.base1!); w = p.base1! + extra; }
    out.push({ text: p.text, x: width - x - w, w, run, tatweel, extra, priority: chosen.has(i) ? p.priority : undefined });
    x += w + gapW;
  });
  return { words: out, spaceEm: gapW / em, kashidas: chosen.size };
}
