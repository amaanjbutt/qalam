/* qalam/kashida: where an Arabic-script word may be stretched, and how much it matters.

   The rules for *how* to use kashida are W3C ALREQ §7.2.5 to 7.2.7: typographers keep preferred
   joins, avoid several kashidas in one word, long or many kashidas spoil the colour, kashidas
   close together (side by side or one above another) look unnatural, and kashida is combined with
   spacing. ALREQ gives no ranked list of joins. The ranking below is the one LibreOffice uses
   (i18nutil/source/utility/kashida.cxx), which cites khtt.net, "The big kashida secret":

     1 after a tatweel the writer typed
     2 after Seen or Sad (initial or medial)
     3 before a final Teh Marbuta, Heh or Dal
     4 before a final Alef, Tah, Lam, Kaf or Gaf
     5 before a medial Beh-group letter that is followed by Reh or Yeh
     6 before a final Waw, Ain, Qaf or Feh
     7 before the final form of any other joining letter

   This file reimplements that list from its description (no LibreOffice code is used), extended
   with the Urdu and Punjabi letters Sama's texts need (Kaf/Gaf as U+06A9/U+06AF, Heh Goal, Yeh
   Barree, Noon Ghunna and so on). Positions are UTF-16 indices: a kashida at `at` sits between
   text[at-1] and text[at]. */

export const TATWEEL = "ـ";

// Joining types (Unicode ArabicShaping.txt). R: joins only to the letter before it.
const RIGHT_JOINING = new Set([..."آأؤإاةدذرزوٱٲٳٵٶٷڈډڊڋڌڍڎڏڐڑڒړڔڕږڗژڙۀۃۄۅۆۇۈۉۊۋۍۏےۓەۮۯݙݚݛݫݬݱݳݴݸݹ"]);
// Non-joining Arabic characters (hamza, digits, punctuation).
const NON_JOINING = new Set([..."ء،؛؟٪٫٬٭۔۝۞۩"]);
const isTransparent = (c: string) => /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E4\u06E7\u06E8\u06EA-\u06ED\u08D3-\u08E1\u08E3-\u08FF]/.test(c);
const isArabicLetter = (c: string) => /[\u0620-\u064A\u066E-\u06D3\u06D5\u06EE\u06EF\u06FA-\u06FF\u0750-\u077F\u08A0-\u08C9]/.test(c);

/** Can this character join to the one after it (D or C joining type)? */
export function joinsNext(c: string): boolean { return isArabicLetter(c) && !RIGHT_JOINING.has(c) && !NON_JOINING.has(c); }
/** Can this character join to the one before it (D, R or C)? */
export function joinsPrev(c: string): boolean { return isArabicLetter(c) && !NON_JOINING.has(c); }

const SEEN_SAD = new Set([..."سشصضښڛڜڝڞۺۻݜݭݰݽݾ"]);
const TEH_MARBUTA_DAL = new Set([..."ةدذڈډڊڋڌڍڎڏڐۮ"]);
const HEH = new Set([..."هہۂھەۿ"]);
const ALEF = new Set([..."آأإاٱٲٳٵ"]);
const TAH_LAM_KAF_GAF = new Set([..."طظلكکڪګڬڭڮگڰڱڲڳڴڵڶڷڸ"]);
const BEH_GROUP = new Set([..."بتثنيئىٮٹٺٻټٽپٿڀںڻڼڽیێېۑݐݑݒݓݔݕݖ"]);
const REH = new Set([..."رزڑڒړڔڕږڗژڙۯ"]);
const YEH = new Set([..."يئىیۍێېۑےۓ"]);
const WAW = new Set([..."وؤۄۅۆۇۈۉۊۋۏ"]);
const AIN_QAF_FEH = new Set([..."عغقفڡڢڣڤڥڦڧڨڠ"]);

export type KashidaPoint = { at: number; priority: number };

/** Letters of a word with transparent marks skipped: [index, char]. */
function letters(word: string): [number, string][] {
  const out: [number, string][] = [];
  for (let i = 0; i < word.length; i++) if (!isTransparent(word[i])) out.push([i, word[i]]);
  return out;
}

/** Every join in `word` where a kashida may go, ranked 1 (best) to 7. Joins only: a kashida can
    never sit between letters that do not connect. */
export function kashidaPoints(word: string): KashidaPoint[] {
  const L = letters(word);
  const out: KashidaPoint[] = [];
  const n = L.length;
  for (let k = 0; k < n - 1; k++) {
    const [, a] = L[k];
    const [bi, b] = L[k + 1];
    if (!joinsNext(a) || !joinsPrev(b)) continue;
    const bLast = k + 1 === n - 1 || !joinsPrev(L[k + 2]?.[1] ?? " ") || !joinsNext(b);
    const bFinal = bLast; // b takes its final form: nothing joins after it
    const after = L[k + 2]?.[1];
    let p = 0;
    if (a === TATWEEL) p = 1;
    else if (SEEN_SAD.has(a)) p = 2;
    else if (TEH_MARBUTA_DAL.has(b) || (HEH.has(b) && k + 1 === n - 1)) p = 3;
    else if (ALEF.has(b) || (TAH_LAM_KAF_GAF.has(b) && k + 1 === n - 1)) p = 4;
    else if (BEH_GROUP.has(b) && !bFinal && after !== undefined && (REH.has(after) || YEH.has(after))) p = 5;
    else if (WAW.has(b) || (AIN_QAF_FEH.has(b) && k + 1 === n - 1)) p = 6;
    else if (REH.has(b) || (bFinal && k + 1 === n - 1)) p = 7;
    // LibreOffice tdf#65344: no kashida before a final Yeh unless a Seen precedes it
    if (p && YEH.has(b) && k + 1 === n - 1 && !SEEN_SAD.has(a)) p = 0;
    if (p) out.push({ at: bi, priority: p });
  }
  return out;
}

/** The single best place in a word (ALREQ: avoid several kashidas in one word): the highest
    priority, and the later join when two share it. */
export function bestKashida(word: string): KashidaPoint | undefined {
  let best: KashidaPoint | undefined;
  for (const p of kashidaPoints(word)) if (!best || p.priority < best.priority || (p.priority === best.priority && p.at > best.at)) best = p;
  return best;
}

/** Insert one tatweel at `at`; returns the new text and the tatweel's UTF-16 index. */
export function insertTatweel(word: string, at: number): { text: string; index: number } {
  return { text: word.slice(0, at) + TATWEEL + word.slice(at), index: at };
}
