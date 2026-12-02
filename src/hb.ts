/* qalam/hb: HarfBuzz shaping and outlines for Nastaliq, Naskh and Latin.
   harfbuzzjs uses top-level await, so in the browser it is loaded at run time from /qalam/hb/
   (a copy of node_modules/harfbuzzjs/dist), and in Node from the package itself. */
import type * as HBNS from "harfbuzzjs";

export type HB = typeof HBNS;
export type Cmd = { type: string; values: number[] };
export type Glyph = {
  /** glyph id */ g: number;
  /** cluster: index of the first UTF-16 code unit this glyph came from */ cl: number;
  /** advance, offsets: font units */ ax: number; dx: number; dy: number;
};
export type Shaped = { glyphs: Glyph[]; width: number; dir: "ltr" | "rtl" };
/** A feature: "liga", "-liga" (off), "jalt=2" (alternate 2), or a ranged one applying only to
    the range [start, end) of the text in UTF-16 code units, as clusters are counted here. */
export type FeatureSpec = string | { tag: string; value?: number; start?: number; end?: number };
export type ShapeOpts = { dir?: "ltr" | "rtl"; script?: string; lang?: string; features?: FeatureSpec[] };

let hbp: Promise<HB> | null = null;
/** Load HarfBuzz once. In the browser the module URL can be changed with globalThis.QALAM_HB_URL. */
export function harfbuzz(): Promise<HB> {
  if (!hbp) {
    const g = globalThis as { QALAM_HB_URL?: string; window?: unknown; location?: Location };
    // an absolute URL, so Vite's dev server serves the public file untouched
    const spec = typeof g.window === "undefined" ? "harfbuzzjs" : new URL(g.QALAM_HB_URL ?? "/qalam/hb/index.mjs", g.location!.href).href;
    hbp = import(/* @vite-ignore */ spec) as Promise<HB>;
  }
  return hbp;
}

const fontCache = new Map<string, Promise<QFont>>();

export class QFont {
  readonly hb: HB;
  readonly upem: number;
  readonly axes: Record<string, { min: number; default: number; max: number }>;
  private face: HBNS.Face;
  private font: HBNS.Font;
  private vars = "";
  private outlines = new Map<string, Cmd[]>();
  private gidCache = new Map<number, number>();

  constructor(hb: HB, bytes: ArrayBuffer | Uint8Array) {
    this.hb = hb;
    this.face = new hb.Face(new hb.Blob(bytes));
    this.font = new hb.Font(this.face);
    this.upem = this.face.upem;
    const info = this.face.getAxisInfos();
    this.axes = {};
    for (const [tag, a] of Object.entries(info)) this.axes[tag] = { min: a.min, default: a.default, max: a.max };
  }

  /** Fetch a TrueType font (HarfBuzz cannot read WOFF2) and wrap it. Cached per URL. */
  static load(url: string): Promise<QFont> {
    let p = fontCache.get(url);
    if (!p) {
      p = Promise.all([harfbuzz(), fetch(url).then((r) => {
        if (!r.ok) throw new Error(`qalam: ${url} ${r.status}`);
        return r.arrayBuffer();
      })]).then(([hb, buf]) => new QFont(hb, buf));
      fontCache.set(url, p);
    }
    return p;
  }

  /** Set variable-font axes, e.g. { wdth: 130 }. Values are clamped to the font's range. */
  setAxes(values: Record<string, number>): this {
    const parts: string[] = [];
    const list: HBNS.Variation[] = [];
    for (const [tag, v] of Object.entries(values)) {
      const a = this.axes[tag];
      if (!a) continue;
      const c = Math.min(a.max, Math.max(a.min, v));
      parts.push(`${tag}=${c.toFixed(3)}`);
      list.push(new this.hb.Variation(tag, c));
    }
    const key = parts.join(",");
    if (key !== this.vars) { this.font.setVariations(list); this.vars = key; }
    return this;
  }

  /** Shape a run of text. Glyphs come back in visual order (left to right), in font units. */
  shape(text: string, o: ShapeOpts = {}): Shaped {
    const hb = this.hb;
    const buf = new hb.Buffer();
    buf.addText(text);
    if (o.dir) buf.setDirection(o.dir === "rtl" ? hb.Direction.RTL : hb.Direction.LTR);
    if (o.script) buf.setScript(o.script);
    if (o.lang) buf.setLanguage(o.lang);
    buf.guessSegmentProperties();
    const feats = (o.features ?? []).map((f) => {
      if (typeof f !== "string") return new hb.Feature(f.tag, f.value ?? 1, f.start, f.end);
      const [tag, v] = f.replace(/^[-+]/, "").split("=");
      return new hb.Feature(tag, f.startsWith("-") ? 0 : v !== undefined ? Number(v) : 1);
    });
    hb.shape(this.font, buf, feats);
    const info = buf.getGlyphInfos();
    const pos = buf.getGlyphPositions();
    const glyphs: Glyph[] = info.map((g, i) => ({ g: g.codepoint, cl: g.cluster, ax: pos[i].xAdvance, dx: pos[i].xOffset, dy: pos[i].yOffset }));
    const width = glyphs.reduce((s, g) => s + g.ax, 0);
    return { glyphs, width, dir: o.dir ?? "ltr" };
  }

  /** Advance width of a run, in font units. */
  width(text: string, o: ShapeOpts = {}): number { return this.shape(text, o).width; }

  /** Glyph id for a code point, or 0. */
  gid(cp: number): number {
    let g = this.gidCache.get(cp);
    if (g === undefined) { g = this.font.glyph(cp) ?? 0; this.gidCache.set(cp, g); }
    return g;
  }

  /** The glyph's outline as path commands (font units, y up), drawn through HarfBuzz's draw API. */
  outline(gid: number): Cmd[] {
    const key = `${gid}|${this.vars}`;
    let o = this.outlines.get(key);
    if (!o) { o = this.font.glyphToJson(gid) as Cmd[]; this.outlines.set(key, o); }
    return o;
  }

  extents(gid: number) { return this.font.glyphExtents(gid); }
  hExtents() { return this.font.hExtents(); }
}

/** Find the axis value at which `text` shapes to `target` font units wide: a bisection on the
    axis, the loop hb_shape_justify runs in C (harfbuzzjs does not export it). Assumes width grows
    with the axis value, which holds for wdth. Returns the value and the width reached. */
export function justifyAxis(f: QFont, text: string, axis: string, target: number, lo: number, hi: number, o: ShapeOpts = {}, iters = 24) {
  const at = (v: number) => f.setAxes({ [axis]: v }).width(text, o);
  let wLo = at(lo), wHi = at(hi);
  if (target <= wLo) return { value: lo, width: wLo, iterations: 0 };
  if (target >= wHi) return { value: hi, width: wHi, iterations: 0 };
  let i = 0;
  for (; i < iters && hi - lo > 1e-3; i++) {
    const mid = (lo + hi) / 2, w = at(mid);
    if (w < target) { lo = mid; wLo = w; } else { hi = mid; wHi = w; }
  }
  const t = (target - wLo) / Math.max(1e-9, wHi - wLo);
  const value = lo + (hi - lo) * t;
  return { value, width: at(value), iterations: i };
}
