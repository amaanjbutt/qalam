/* qalam/path: shaped runs to SVG paths, canvas paths and polylines. Font units are y-up;
   everything returned here is y-down screen space. */
import type { Cmd, QFont, Shaped } from "./hb";

export type Pt = [number, number];
export type DrawOpts = {
  /** left edge and baseline, in output units */ x?: number; y?: number;
  /** output units per em */ size?: number;
  /** extra width (output units) given to glyph i; the glyph is stretched horizontally to absorb it.
      This is how a kashida (a tatweel glyph) becomes glue of any length. */
  stretch?: (i: number) => number;
  /** draw only the glyphs for which this is true (the others still advance the pen) */
  only?: (i: number) => boolean;
};

const f2 = (n: number) => (Math.round(n * 1000) / 1000).toString();

/** One SVG path `d` string for a whole shaped run. */
export function runToSVG(f: QFont, run: Shaped, o: DrawOpts = {}): string {
  const out: string[] = [];
  eachGlyph(f, run, o, (cmds, tx) => {
    for (const c of cmds) {
      const v = c.values;
      if (c.type === "Z") { out.push("Z"); continue; }
      const p: string[] = [];
      for (let k = 0; k < v.length; k += 2) { const [x, y] = tx(v[k], v[k + 1]); p.push(f2(x), f2(y)); }
      out.push(c.type + p.join(" "));
    }
  });
  return out.join("");
}

/** Draw a shaped run into a canvas 2D context (fill or stroke is left to the caller). */
export function runToCanvas(ctx: CanvasRenderingContext2D | Path2D, f: QFont, run: Shaped, o: DrawOpts = {}) {
  eachGlyph(f, run, o, (cmds, tx) => {
    for (const c of cmds) {
      const v = c.values;
      if (c.type === "M") ctx.moveTo(...tx(v[0], v[1]));
      else if (c.type === "L") ctx.lineTo(...tx(v[0], v[1]));
      else if (c.type === "Q") { const [a, b] = tx(v[0], v[1]); const [x, y] = tx(v[2], v[3]); ctx.quadraticCurveTo(a, b, x, y); }
      else if (c.type === "C") { const [a, b] = tx(v[0], v[1]); const [c2, d] = tx(v[2], v[3]); const [x, y] = tx(v[4], v[5]); ctx.bezierCurveTo(a, b, c2, d, x, y); }
      else if (c.type === "Z") ctx.closePath();
    }
  });
}

/** Total drawn width of a run, in output units, including any stretch. */
export function runWidth(f: QFont, run: Shaped, o: DrawOpts = {}): number {
  const k = (o.size ?? f.upem) / f.upem;
  return run.glyphs.reduce((s, g, i) => s + g.ax * k + (o.stretch?.(i) ?? 0), 0);
}

function eachGlyph(f: QFont, run: Shaped, o: DrawOpts, fn: (cmds: Cmd[], tx: (x: number, y: number) => Pt) => void) {
  const k = (o.size ?? f.upem) / f.upem;
  let pen = o.x ?? 0;
  const base = o.y ?? 0;
  run.glyphs.forEach((g, i) => {
    const extra = o.stretch?.(i) ?? 0;
    const sx = extra && g.ax > 0 ? (g.ax * k + extra) / (g.ax * k) : 1;
    const ox = pen + g.dx * k, oy = base - g.dy * k;
    if (!o.only || o.only(i)) fn(f.outline(g.g), (x, y) => [ox + x * k * sx, oy - y * k]);
    pen += g.ax * k + extra;
  });
}

/** Flatten path commands into polylines (one per contour), for plotting and arc-length work. */
export function flatten(cmds: Cmd[], tol = 0.5): Pt[][] {
  const out: Pt[][] = [];
  let cur: Pt[] = [];
  let p: Pt = [0, 0];
  const steps = (len: number) => Math.max(2, Math.min(64, Math.ceil(len / tol / 4)));
  for (const c of cmds) {
    const v = c.values;
    if (c.type === "M") { if (cur.length > 1) out.push(cur); p = [v[0], v[1]]; cur = [p]; }
    else if (c.type === "L") { p = [v[0], v[1]]; cur.push(p); }
    else if (c.type === "Q") {
      const n = steps(Math.hypot(v[2] - p[0], v[3] - p[1]) + Math.hypot(v[0] - p[0], v[1] - p[1]));
      const [x0, y0] = p;
      for (let i = 1; i <= n; i++) { const t = i / n, u = 1 - t; cur.push([u * u * x0 + 2 * u * t * v[0] + t * t * v[2], u * u * y0 + 2 * u * t * v[1] + t * t * v[3]]); }
      p = [v[2], v[3]];
    } else if (c.type === "C") {
      const n = steps(Math.hypot(v[4] - p[0], v[5] - p[1]) + Math.hypot(v[0] - p[0], v[1] - p[1]));
      const [x0, y0] = p;
      for (let i = 1; i <= n; i++) {
        const t = i / n, u = 1 - t;
        cur.push([u * u * u * x0 + 3 * u * u * t * v[0] + 3 * u * t * t * v[2] + t * t * t * v[4], u * u * u * y0 + 3 * u * u * t * v[1] + 3 * u * t * t * v[3] + t * t * t * v[5]]);
      }
      p = [v[4], v[5]];
    } else if (c.type === "Z") { if (cur.length > 1) { cur.push(cur[0]); out.push(cur); } cur = []; }
  }
  if (cur.length > 1) out.push(cur);
  return out;
}

/** Points at equal arc length along a polyline: the reed pen's dots, evenly spaced. */
export function atEqualArcLength(line: Pt[], step: number): { p: Pt; angle: number }[] {
  const out: { p: Pt; angle: number }[] = [];
  if (line.length < 2) return out;
  let carry = 0;
  for (let i = 1; i < line.length; i++) {
    const [x0, y0] = line[i - 1], [x1, y1] = line[i];
    const seg = Math.hypot(x1 - x0, y1 - y0);
    if (seg === 0) continue;
    const ang = Math.atan2(y1 - y0, x1 - x0);
    let d = carry === 0 && out.length === 0 ? 0 : step - carry;
    while (d <= seg) { const t = d / seg; out.push({ p: [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t], angle: ang }); d += step; }
    carry = seg - (d - step);
  }
  return out;
}

export function polylineLength(line: Pt[]): number {
  let s = 0;
  for (let i = 1; i < line.length; i++) s += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
  return s;
}

/** Shaped runs as <use> references to one <path> per glyph: the compact way to put outlined
    text in an SVG. Call run() for each run, then defs() once for the <defs> block. */
export class SVGGlyphs {
  private used = new Map<number, string>();
  constructor(private f: QFont, private prefix = "g") {}
  run(run: Shaped, o: DrawOpts = {}): string {
    const k = (o.size ?? this.f.upem) / this.f.upem;
    let pen = o.x ?? 0;
    const base = o.y ?? 0;
    const out: string[] = [];
    run.glyphs.forEach((g, i) => {
      const extra = o.stretch?.(i) ?? 0;
      const sx = extra && g.ax > 0 ? (g.ax * k + extra) / (g.ax * k) : 1;
      if ((!o.only || o.only(i)) && this.f.outline(g.g).length) {
        if (!this.used.has(g.g)) this.used.set(g.g, runToSVG(this.f, { glyphs: [{ ...g, ax: 0, dx: 0, dy: 0 }], width: 0, dir: "ltr" }, { size: this.f.upem }));
        out.push(`<use href="#${this.prefix}${g.g}" transform="matrix(${f2(k * sx)} 0 0 ${f2(k)} ${f2(pen + g.dx * k)} ${f2(base - g.dy * k)})"/>`);
      }
      pen += g.ax * k + extra;
    });
    return out.join("");
  }
  defs(): string {
    return `<defs>${[...this.used].map(([g, d]) => `<path id="${this.prefix}${g}" d="${d}"/>`).join("")}</defs>`;
  }
}
