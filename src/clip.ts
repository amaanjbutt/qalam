/* qalam/clip: unions and offsets through Clipper2 (Angus Johnson; now PolyClipping/Clipper2),
   compiled to WebAssembly by Erik Sombroek (clipper2-wasm, BSL-1.0). In the browser pass the URL
   of clipper2z.wasm (Vite: import url from "clipper2-wasm/dist/es/clipper2z.wasm?url"). */
import Clipper2Z from "clipper2-wasm/dist/es/clipper2z.js";
import type { Pt } from "./path";

type PathD = { size(): number; get(i: number): { x: number; y: number }; delete(): void };
type PathsD = { size(): number; get(i: number): PathD; push_back(p: PathD): void; delete(): void };
type Enum = { value: number };
type Module = {
  PathsD: new () => PathsD;
  MakePathD(xy: number[]): PathD;
  UnionSelfD(p: PathsD, fill: Enum, precision: number): PathsD;
  InflatePathsD(p: PathsD, delta: number, join: Enum, end: Enum, miter: number, precision: number, arcTol: number): PathsD;
  SimplifyPathsD(p: PathsD, eps: number, closed: boolean): PathsD;
  FillRule: { NonZero: Enum; EvenOdd: Enum };
  JoinType: { Round: Enum; Miter: Enum; Square: Enum };
  EndType: { Polygon: Enum; Round: Enum; Butt: Enum };
};

let mod: Promise<Module> | null = null;
export function clipper(wasmUrl?: string): Promise<Module> {
  if (!mod) {
    const factory = Clipper2Z as unknown as (o: object) => Promise<Module>;
    mod = factory(wasmUrl ? { locateFile: () => wasmUrl } : {});
  }
  return mod;
}

function toPaths(m: Module, polys: Pt[][]): PathsD {
  const ps = new m.PathsD();
  for (const poly of polys) {
    if (poly.length < 3) continue;
    const p = m.MakePathD(poly.flatMap(([x, y]) => [x, y]));
    ps.push_back(p); p.delete();
  }
  return ps;
}
function fromPaths(ps: PathsD): Pt[][] {
  const out: Pt[][] = [];
  for (let i = 0; i < ps.size(); i++) {
    const p = ps.get(i), poly: Pt[] = [];
    for (let k = 0; k < p.size(); k++) { const q = p.get(k); poly.push([q.x, q.y]); }
    out.push(poly);
  }
  return out;
}

/** Union of many polygons (non-zero fill): one outline per connected shape, holes included. */
export function union(m: Module, polys: Pt[][], precision = 3): Pt[][] {
  const ps = toPaths(m, polys);
  const u = m.UnionSelfD(ps, m.FillRule.NonZero, precision);
  const out = fromPaths(u);
  ps.delete(); u.delete();
  return out;
}

/** Grow (positive) or shrink (negative) closed polygons by `delta`, with round joins. */
export function offset(m: Module, polys: Pt[][], delta: number, precision = 3): Pt[][] {
  const ps = toPaths(m, polys);
  const r = m.InflatePathsD(ps, delta, m.JoinType.Round, m.EndType.Polygon, 2, precision, 0.25);
  const out = fromPaths(r);
  ps.delete(); r.delete();
  return out;
}

/** Concentric offsets inward until nothing is left: a contour fill for the pen. */
export function contourFill(m: Module, polys: Pt[][], step: number, max = 200): Pt[][] {
  const out: Pt[][] = [];
  let cur = offset(m, polys, -step / 2);
  for (let i = 0; i < max && cur.length; i++) { out.push(...cur.map((p) => [...p, p[0]])); cur = offset(m, cur, -step); }
  return out;
}
