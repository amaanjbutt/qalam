/* qalam: a small toolkit for creative coding with Nastaliq and Naskh. See README.md. */
export { harfbuzz, QFont, justifyAxis } from "./hb";
export type { Glyph, Shaped, ShapeOpts, Cmd } from "./hb";
export { runToSVG, runToCanvas, runWidth, flatten, atEqualArcLength, polylineLength } from "./path";
export type { Pt, DrawOpts } from "./path";
export { kashidaPoints, bestKashida, insertTatweel, joinsNext, joinsPrev, TATWEEL } from "./kashida";
export type { KashidaPoint } from "./kashida";
export { knuthPlass, greedy, evenness } from "./linebreak";
export type { Word, Space, Line, GapLine, Evenness } from "./linebreak";
export { nuqta, nuqtaHeight, penForUnit, mansub, ladder, sweep } from "./nuqta";
export { hatch, order, pathD, plotterSVG, inkLength } from "./plot";
export type { Layer } from "./plot";
