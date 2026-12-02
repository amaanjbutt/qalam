/* qalam/rune: UTF-8 the way Plan 9 does it. Rob Pike and Ken Thompson designed UTF-8 in 1992
   and wrote it into Plan 9 as libc's rune.c; this is a TypeScript reading of that file's four
   functions (runetochar, chartorune, runelen, fullrune), written from its design, for code points
   up to U+10FFFF. A rune is a code point. */

export const Runeerror = 0xfffd;

/** Bytes needed for a rune: 1 to 4. */
export function runelen(r: number): number {
  if (r < 0x80) return 1;
  if (r < 0x800) return 2;
  if (r < 0x10000) return 3;
  return 4;
}

/** Write rune `r` as UTF-8 into `out` at `at`; returns the number of bytes written.
    One byte: 0xxxxxxx. Two: 110xxxxx 10xxxxxx. Three: 1110xxxx 10xxxxxx 10xxxxxx.
    Four: 11110xxx 10xxxxxx 10xxxxxx 10xxxxxx. */
export function runetochar(out: Uint8Array, at: number, r: number): number {
  if (r < 0 || r > 0x10ffff || (r >= 0xd800 && r <= 0xdfff)) r = Runeerror;
  const n = runelen(r);
  if (n === 1) { out[at] = r; return 1; }
  const lead = [0, 0, 0xc0, 0xe0, 0xf0][n];
  for (let i = n - 1; i > 0; i--) { out[at + i] = 0x80 | (r & 0x3f); r >>= 6; }
  out[at] = lead | r;
  return n;
}

/** Read one rune from `buf` at `at`. Returns the rune and how many bytes it took; a malformed
    sequence yields Runeerror and consumes one byte, as Plan 9 does. */
export function chartorune(buf: Uint8Array, at: number): { rune: number; len: number } {
  const c = buf[at];
  if (c < 0x80) return { rune: c, len: 1 };
  const n = c >= 0xf0 && c < 0xf8 ? 4 : c >= 0xe0 ? 3 : c >= 0xc0 ? 2 : 0;
  if (!n || at + n > buf.length) return { rune: Runeerror, len: 1 };
  let r = c & [0, 0, 0x1f, 0x0f, 0x07][n];
  for (let i = 1; i < n; i++) {
    const k = buf[at + i];
    if ((k & 0xc0) !== 0x80) return { rune: Runeerror, len: 1 };
    r = (r << 6) | (k & 0x3f);
  }
  const min = [0, 0, 0x80, 0x800, 0x10000][n];
  if (r < min || r > 0x10ffff || (r >= 0xd800 && r <= 0xdfff)) return { rune: Runeerror, len: 1 };
  return { rune: r, len: n };
}

/** Is there a whole rune at the start of these bytes? */
export function fullrune(buf: Uint8Array, at = 0): boolean {
  const c = buf[at];
  const n = c < 0x80 ? 1 : c >= 0xf0 ? 4 : c >= 0xe0 ? 3 : c >= 0xc0 ? 2 : 1;
  return buf.length - at >= n;
}

/** A string as UTF-8 bytes, rune by rune. */
export function encode(s: string): Uint8Array {
  const out = new Uint8Array(s.length * 4);
  let n = 0;
  for (const ch of s) n += runetochar(out, n, ch.codePointAt(0)!);
  return out.slice(0, n);
}

/** UTF-8 bytes back to a string. */
export function decode(b: Uint8Array): string {
  let s = "";
  for (let i = 0; i < b.length;) { const { rune, len } = chartorune(b, i); s += String.fromCodePoint(rune); i += len; }
  return s;
}
