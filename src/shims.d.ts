declare module "skeleton-tracing-js" {
  const TraceSkeleton: { trace(im: number[], w: number, h: number, csize: number): { polylines: number[][][]; rects: number[][] } };
  export default TraceSkeleton;
}
declare module "clipper2-wasm/dist/es/clipper2z.js" {
  const factory: (o?: object) => Promise<unknown>;
  export default factory;
}
