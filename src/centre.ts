/* qalam/centre: centrelines of shaped text, for single-stroke plotting. The run is drawn into a
   bitmap, thinned and traced with Lingdong Huang's Skeleton Tracing (MIT). Nastaliq's hairlines
   and swells survive as one line each; the width that was lost is returned as the nib estimate. */
import TraceSkeleton from "skeleton-tracing-js";
import type { Pt } from "./path";

/** Trace the ink of a canvas (dark on light) into polylines, in canvas pixels. */
export function centrelines(canvas: HTMLCanvasElement, threshold = 128, chunk = 10): Pt[][] {
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const { width: w, height: h } = canvas;
  const d = ctx.getImageData(0, 0, w, h).data;
  const im: number[] = new Array(w * h);
  for (let i = 0; i < w * h; i++) im[i] = d[i * 4] < threshold && d[i * 4 + 3] > 0 ? 1 : 0;
  const r = TraceSkeleton.trace(im, w, h, chunk) as { polylines: number[][][] };
  return r.polylines.map((l) => l.map(([x, y]) => [x, y] as Pt));
}
