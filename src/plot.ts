/* qalam/plot: from shapes to a file a pen plotter can draw. Hatching, path ordering and an SVG
   whose groups are Inkscape layers, so vpype (github.com/abey79/vpype) reads one pen per layer:
     vpype read print.svg linemerge linesort write out.svg   */
import type { Pt } from "./path";

/** Even-odd scanline hatching of a set of closed polygons (holes allowed): parallel lines
    `spacing` apart at `angle` radians. */
export function hatch(polys: Pt[][], spacing: number, angle = 0, phase = 0): Pt[][] {
  const c = Math.cos(-angle), s = Math.sin(-angle);
  const rot = (p: Pt): Pt => [p[0] * c - p[1] * s, p[0] * s + p[1] * c];
  const back = (p: Pt): Pt => [p[0] * c + p[1] * s, -p[0] * s + p[1] * c];
  const rp = polys.map((poly) => poly.map(rot));
  let lo = Infinity, hi = -Infinity;
  for (const poly of rp) for (const p of poly) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); }
  const out: Pt[][] = [];
  if (!isFinite(lo)) return out;
  let row = 0;
  for (let y = Math.ceil((lo - phase) / spacing) * spacing + phase; y <= hi; y += spacing, row++) {
    const xs: number[] = [];
    for (const poly of rp) for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
    }
    xs.sort((m, n) => m - n);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const seg: Pt[] = [back([xs[k], y]), back([xs[k + 1], y])];
      out.push(row % 2 ? seg.reverse() : seg); // boustrophedon: the pen comes back the way it went
    }
  }
  return out;
}

/** Greedy nearest-neighbour ordering, reversing paths when that is shorter: vpype's linesort,
    roughly. Returns the paths and the pen-up travel before and after. */
export function order(paths: Pt[][]): { paths: Pt[][]; before: number; after: number } {
  const travel = (ps: Pt[][]) => ps.reduce((s, p, i) => (i ? s + dist(ps[i - 1][ps[i - 1].length - 1], p[0]) : s), 0);
  const before = travel(paths);
  const left = paths.slice();
  const out: Pt[][] = [];
  let at: Pt = [0, 0];
  while (left.length) {
    let bi = 0, rev = false, bd = Infinity;
    for (let i = 0; i < left.length; i++) {
      const p = left[i], d0 = dist(at, p[0]), d1 = dist(at, p[p.length - 1]);
      if (d0 < bd) { bd = d0; bi = i; rev = false; }
      if (d1 < bd) { bd = d1; bi = i; rev = true; }
    }
    const p = left.splice(bi, 1)[0];
    const q = rev ? p.slice().reverse() : p;
    out.push(q); at = q[q.length - 1];
  }
  return { paths: out, before, after: travel(out) };
}
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function pathD(paths: Pt[][], closed = false, dp = 2): string {
  const k = 10 ** dp, r = (v: number) => Math.round(v * k) / k;
  return paths.map((p) => "M" + p.map(([x, y]) => `${r(x)} ${r(y)}`).join("L") + (closed ? "Z" : "")).join("");
}

export type Layer = { name: string; stroke: string; paths: Pt[][]; closed?: boolean; width?: number };

/** A plotter SVG: physical size in millimetres, one Inkscape layer per pen, strokes only. */
export function plotterSVG(o: { widthMM: number; heightMM: number; viewBox: [number, number, number, number]; layers: Layer[]; title?: string }): string {
  const [x, y, w, h] = o.viewBox;
  const layers = o.layers.map((l, i) =>
    `<g inkscape:groupmode="layer" inkscape:label="${i + 1}-${l.name}" id="layer${i + 1}" fill="none" stroke="${l.stroke}" stroke-width="${l.width ?? 1}" stroke-linecap="round" stroke-linejoin="round">` +
    `<path d="${pathD(l.paths, l.closed)}"/></g>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="${o.widthMM}mm" height="${o.heightMM}mm" viewBox="${x} ${y} ${w} ${h}">
${o.title ? `<title>${o.title.replace(/[<&]/g, "")}</title>\n` : ""}${layers}
</svg>`;
}

/** Total pen-down length of a set of paths. */
export function inkLength(paths: Pt[][]): number {
  let s = 0;
  for (const p of paths) for (let i = 1; i < p.length; i++) s += dist(p[i - 1], p[i]);
  return s;
}
