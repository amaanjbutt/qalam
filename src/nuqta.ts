/* qalam/nuqta: the reed pen's dot as a unit of measure.

   A calligrapher presses the reed's flat nib down and draws it a short way along its own width:
   the mark is a rhombus, the nuqta. In Ibn Muqla's proportioned script (al-khatt al-mansub, 10th
   century) the dot measures everything: the alif is a set number of dots tall, stacked point to
   point, and the circle whose diameter is the alif holds the curves of the other letters. His own
   treatises are lost; the two rules used here are the ones the reconstructions agree on
   (Moustafa and Sperl, The Cosmic Script; Osborn, Letters of Light). */
import type { Pt } from "./path";

/** A nuqta centred on (cx, cy): the rhombus a nib of width `pen` leaves when pressed at
    `nibAngle` and pulled the same distance at `pullAngle` (radians, y down). With the classic
    45 degree nib pulled straight down, the dot's vertical diagonal is the unit. */
export function nuqta(cx: number, cy: number, pen: number, nibAngle = -Math.PI / 4, pullAngle = Math.PI / 4): Pt[] {
  const a: Pt = [Math.cos(nibAngle) * pen, Math.sin(nibAngle) * pen];
  const b: Pt = [Math.cos(pullAngle) * pen, Math.sin(pullAngle) * pen];
  const ox = cx - (a[0] + b[0]) / 2, oy = cy - (a[1] + b[1]) / 2;
  return [[ox, oy], [ox + a[0], oy + a[1]], [ox + a[0] + b[0], oy + a[1] + b[1]], [ox + b[0], oy + b[1]]];
}

/** Height of one nuqta (its vertical extent) for a given nib width and angles. */
export function nuqtaHeight(pen: number, nibAngle = -Math.PI / 4, pullAngle = Math.PI / 4): number {
  const ys = nuqta(0, 0, pen, nibAngle, pullAngle).map((p) => p[1]);
  return Math.max(...ys) - Math.min(...ys);
}

/** The nib width that makes a dot exactly `unit` tall. */
export function penForUnit(unit: number, nibAngle = -Math.PI / 4, pullAngle = Math.PI / 4): number {
  return unit / nuqtaHeight(1, nibAngle, pullAngle);
}

/** The scale of a proportioned script: alif height and the circle on it, from the dot. */
export function mansub(unit: number, dotsPerAlif: number) {
  const alif = unit * dotsPerAlif;
  return { unit, dots: dotsPerAlif, alif, radius: alif / 2 };
}

/** The ladder of dots in the margin: `n` nuqtas stacked point to point, top at (x, y). */
export function ladder(x: number, y: number, unit: number, n: number, alternate = true): Pt[][] {
  const pen = penForUnit(unit);
  const out: Pt[][] = [];
  for (let i = 0; i < n; i++) out.push(nuqta(x + (alternate && i % 2 ? unit * 0.5 : 0), y + unit * (i + 0.5), pen));
  return out;
}

/** Sweep a flat nib along a polyline: one parallelogram per segment. Their union is the stroke;
    the nib's angle stays fixed, so thick and thin appear where the reed turns. */
export function sweep(line: Pt[], pen: number, nibAngle = -Math.PI / 4): Pt[][] {
  const hx = (Math.cos(nibAngle) * pen) / 2, hy = (Math.sin(nibAngle) * pen) / 2;
  const out: Pt[][] = [];
  for (let i = 1; i < line.length; i++) {
    const [x0, y0] = line[i - 1], [x1, y1] = line[i];
    const q: Pt[] = [[x0 - hx, y0 - hy], [x0 + hx, y0 + hy], [x1 + hx, y1 + hy], [x1 - hx, y1 - hy]];
    // keep every quad counter-clockwise so a non-zero union treats them alike
    const area = q.reduce((s, p, k) => { const r = q[(k + 1) % 4]; return s + p[0] * r[1] - r[0] * p[1]; }, 0);
    out.push(area < 0 ? q.reverse() : q);
  }
  return out;
}
