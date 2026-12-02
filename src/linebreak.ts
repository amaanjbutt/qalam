/* qalam/linebreak: Knuth and Plass's optimal line breaking (Software: Practice and Experience
   11, 1981), in the form TeX uses: boxes, glue that stretches and shrinks, badness 100|r|^3,
   demerits (linepenalty + badness)^2, four fitness classes and a penalty for jumping between
   them. Here a "word" is a box that may also carry stretch of its own: a kashida (Arabic) or a
   width axis (Latin). Plus the greedy first-fit breaker word processors use, for comparison,
   and the evenness measures the Kashida page reports. */

export type Word = { w: number; stretch?: number; shrink?: number };
export type Space = { w: number; stretch: number; shrink: number };
export type BreakOpts = {
  width: number;
  space: Space;
  /** largest adjustment ratio a line may have before it counts as infeasible (TeX's tolerance
      200 is r = 1.26) */
  tolerance?: number;
  linePenalty?: number;
  fitnessDemerits?: number;
};
export type Line = { from: number; to: number; ratio: number; last: boolean };

const fitness = (r: number) => (r < -0.5 ? 0 : r <= 0.5 ? 1 : r <= 1 ? 2 : 3);

function lineStats(words: Word[], i: number, j: number, sp: Space) {
  let nat = 0, st = 0, sh = 0;
  for (let k = i; k < j; k++) { nat += words[k].w; st += words[k].stretch ?? 0; sh += words[k].shrink ?? 0; }
  const gaps = j - i - 1;
  return { nat: nat + gaps * sp.w, st: st + gaps * sp.stretch, sh: sh + gaps * sp.shrink };
}

function ratioOf(nat: number, st: number, sh: number, W: number): number {
  const d = W - nat;
  if (d === 0) return 0;
  if (d > 0) return st > 0 ? d / st : Infinity;
  return sh > 0 ? d / sh : -Infinity;
}

/** Optimal breaks for the whole paragraph. Returns lines as [from, to) word ranges. */
export function knuthPlass(words: Word[], o: BreakOpts): Line[] {
  const n = words.length;
  if (!n) return [];
  const tol = o.tolerance ?? 2, lp = o.linePenalty ?? 10, fd = o.fitnessDemerits ?? 100;
  const run = (tolerance: number): Line[] | null => {
    // best[j][c]: least demerits for a paragraph prefix ending before word j, last line in class c
    const best: { d: number; prev: number; pc: number; r: number }[][] = Array.from({ length: n + 1 }, () => []);
    best[0][1] = { d: 0, prev: -1, pc: -1, r: 0 };
    for (let i = 0; i < n; i++) {
      const starts = best[i];
      if (!starts.some(Boolean)) continue;
      for (let j = i + 1; j <= n; j++) {
        const { nat, st, sh } = lineStats(words, i, j, o.space);
        const last = j === n;
        let r = last && nat <= o.width ? 0 : ratioOf(nat, st, sh, o.width);
        let bad: number;
        if (r < -1) {
          if (j - i > 1) break; // too long already, and only grows
          bad = 10000; r = -1;  // a single word wider than the measure: allow, at a price
        } else if (r > tolerance) {
          if (!last) continue;
          bad = 10000;
        } else bad = 100 * Math.abs(r) ** 3;
        const c = last ? 1 : fitness(r);
        for (let pc = 0; pc < 4; pc++) {
          const s = starts[pc];
          if (!s) continue;
          const d = s.d + (lp + bad) ** 2 + (pc >= 0 && Math.abs(c - pc) > 1 && i > 0 ? fd : 0);
          const cur = best[j][c];
          if (!cur || d < cur.d) best[j][c] = { d, prev: i, pc, r };
        }
      }
    }
    let c = -1;
    for (let k = 0; k < 4; k++) if (best[n][k] && (c < 0 || best[n][k].d < best[n][c].d)) c = k;
    if (c < 0) return null;
    const lines: Line[] = [];
    let j = n;
    while (j > 0) {
      const b = best[j][c];
      lines.unshift({ from: b.prev, to: j, ratio: b.r, last: j === n });
      j = b.prev; c = b.pc;
    }
    return lines;
  };
  return run(tol) ?? run(Infinity)!;
}

/** First fit: fill each line with as many words as fit at their natural spacing. */
export function greedy(words: Word[], o: BreakOpts): Line[] {
  const lines: Line[] = [];
  let i = 0;
  while (i < words.length) {
    let j = i + 1;
    while (j < words.length && lineStats(words, i, j + 1, o.space).nat <= o.width) j++;
    const { nat, st, sh } = lineStats(words, i, j, o.space);
    const last = j === words.length;
    lines.push({ from: i, to: j, ratio: last ? 0 : ratioOf(nat, st, sh, o.width), last });
    i = j;
  }
  return lines;
}

/* ---------- evenness ---------- */
export type GapLine = { gaps: [number, number][]; last: boolean };
export type Evenness = {
  /** inter-word spaces measured (justified lines only) */ n: number;
  mean: number; sd: number; max: number;
  /** maximal chains of gaps that overlap from one line to the next, three lines or longer */ rivers: number;
  /** the longest such chain, in lines */ longest: number;
};

/** Space widths and rivers for a set paragraph. Gaps are [left, right] in ems. The last line is
    left out: it is set at natural spacing, so it says nothing about the justification. */
export function evenness(lines: GapLine[], minRiver = 3): Evenness {
  const widths: number[] = [];
  const set = lines.filter((l) => !l.last);
  for (const l of set) for (const [a, b] of l.gaps) widths.push(b - a);
  const n = widths.length;
  const mean = n ? widths.reduce((s, v) => s + v, 0) / n : 0;
  const sd = n > 1 ? Math.sqrt(widths.reduce((s, v) => s + (v - mean) ** 2, 0) / (n - 1)) : 0;
  const max = n ? Math.max(...widths) : 0;
  // chain length ending at each gap
  let prev: { g: [number, number]; len: number; extended: boolean }[] = [];
  let rivers = 0, longest = 0;
  const close = (row: typeof prev) => { for (const p of row) if (!p.extended && p.len >= minRiver) rivers++; };
  for (const l of set) {
    const row = l.gaps.map((g) => {
      let len = 1;
      for (const p of prev) if (g[0] < p.g[1] && p.g[0] < g[1]) { len = Math.max(len, p.len + 1); p.extended = true; }
      longest = Math.max(longest, len);
      return { g, len, extended: false };
    });
    close(prev);
    prev = row;
  }
  close(prev);
  return { n, mean, sd, max, rivers, longest: longest >= minRiver ? longest : 0 };
}

/** For drawing: which gaps belong to a river (a chain of overlapping gaps `minRiver` lines or longer). */
export function riverMarks(lines: GapLine[], minRiver = 3): boolean[][] {
  const set = lines.map((l) => (l.last ? [] : l.gaps));
  const len: number[][] = set.map((g) => g.map(() => 1));
  const from: number[][][] = set.map((g) => g.map(() => []));
  for (let i = 1; i < set.length; i++) set[i].forEach((g, a) => set[i - 1].forEach((p, b) => {
    if (g[0] < p[1] && p[0] < g[1]) { len[i][a] = Math.max(len[i][a], len[i - 1][b] + 1); from[i][a].push(b); }
  }));
  const mark: boolean[][] = set.map((g) => g.map(() => false));
  const paint = (i: number, a: number) => { if (mark[i][a]) return; mark[i][a] = true; for (const b of from[i][a]) if (i > 0) paint(i - 1, b); };
  for (let i = 0; i < set.length; i++) set[i].forEach((_, a) => { if (len[i][a] >= minRiver) paint(i, a); });
  return mark;
}
