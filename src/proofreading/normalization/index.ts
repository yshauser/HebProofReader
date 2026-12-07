// Hebrew points and cantillation (U+0591–U+05C7) excluding maqaf (05BE), paseq (05C0),
// sof pasuq (05C3) and nun hafukha (05C6), which are punctuation rather than marks.
const HEBREW_MARKS = /[\u0591-\u05BD\u05BF\u05C1\u05C2\u05C4\u05C5\u05C7]/gu;

/** Removes niqqud and cantillation marks. Used only for comparison, never to alter source text. */
export function stripHebrewMarks(value: string): string {
  return value.replace(HEBREW_MARKS, "");
}

/** Comparison key: marks stripped, Latin case-folded. */
export function normalizeWordForComparison(value: string): string {
  return stripHebrewMarks(value).toLowerCase();
}

const SINGLE_MARK = /[\u0591-\u05BD\u05BF\u05C1\u05C2\u05C4\u05C5\u05C7]/u;

/** True for a niqqud/cantillation mark (see stripHebrewMarks). */
export const isHebrewMark = (ch: string): boolean => SINGLE_MARK.test(ch);

export interface FoldedText {
  /** Text without Hebrew marks and with Latin letters lower-cased. */
  folded: string;
  /** `starts[k]` is the UTF-16 offset in the original text of the character that produced `folded[k]`. */
  starts: number[];
}

/** Matching view of a text that still maps every position back to the original offsets. */
export function foldForMatching(text: string): FoldedText {
  let folded = "";
  const starts: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const ch = text.charAt(i);
    if (isHebrewMark(ch)) continue;
    const lower = ch.toLowerCase();
    folded += lower;
    for (let k = 0; k < lower.length; k++) starts.push(i);
  }
  return { folded, starts };
}

/**
 * Hebrew one-letter clitics that attach to the following word (and their common sequences:
 * ו+ה, ש+ה, כש, לכש ...). A heuristic list used only for opt-in prefix-aware term matching.
 */
export const HEBREW_PREFIXES: ReadonlySet<string> = new Set([
  "ו", "ה", "ב", "כ", "ל", "מ", "ש",
  "וה", "וב", "וכ", "ול", "ומ", "וש", "שה", "שב", "של", "שכ", "שמ", "כש", "מש",
  "לכש", "ושה", "ושב", "ושל", "ושמ", "וכש", "ומש", "ולכש",
]);

export const MAX_HEBREW_PREFIX_LENGTH = 4;
