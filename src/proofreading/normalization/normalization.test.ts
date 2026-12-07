import { describe, expect, it } from "vitest";
import { foldForMatching, HEBREW_PREFIXES, isHebrewMark, MAX_HEBREW_PREFIX_LENGTH, normalizeWordForComparison, stripHebrewMarks } from "./index";

describe("normalization", () => {
  it("strips niqqud and cantillation but keeps maqaf and letters", () => {
    expect(stripHebrewMarks("שָׁלוֹם")).toBe("שלום");
    expect(stripHebrewMarks("בית־ספר")).toBe("בית־ספר");
    expect(normalizeWordForComparison("HeLLo")).toBe("hello");
  });

  it("recognizes marks and not punctuation", () => {
    expect(isHebrewMark("\u05B7")).toBe(true);
    expect(isHebrewMark("\u05BE")).toBe(false);
    expect(isHebrewMark("א")).toBe(false);
  });
});

describe("foldForMatching", () => {
  it("removes marks and lower-cases while mapping every folded character to its original offset", () => {
    const text = "שָׁלוֹם Ab";
    const { folded, starts } = foldForMatching(text);
    expect(folded).toBe("שלום ab");
    expect(folded).toHaveLength(starts.length);
    folded.split("").forEach((ch, k) => {
      const original = text.charAt(starts[k] ?? -1);
      expect(original.toLowerCase()).toBe(ch);
    });
    expect(starts[0]).toBe(0);
    expect(starts.at(-1)).toBe(text.length - 1);
  });

  it("is the identity for text without marks or capitals", () => {
    const { folded, starts } = foldForMatching("abc שלום");
    expect(folded).toBe("abc שלום");
    expect(starts).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it("handles empty text and characters that lower-case to several units", () => {
    expect(foldForMatching("")).toEqual({ folded: "", starts: [] });
    const { folded, starts } = foldForMatching("İx");
    expect(folded).toHaveLength(starts.length);
    expect(starts.at(-1)).toBe(1);
  });
});

describe("HEBREW_PREFIXES", () => {
  it("contains single clitics and common sequences within the maximum length", () => {
    for (const prefix of ["ו", "ה", "ב", "כ", "ל", "מ", "ש", "וה", "שב", "כש", "לכש", "ולכש"]) expect(HEBREW_PREFIXES.has(prefix)).toBe(true);
    for (const prefix of HEBREW_PREFIXES) expect(prefix.length).toBeLessThanOrEqual(MAX_HEBREW_PREFIX_LENGTH);
  });

  it("does not contain arbitrary letters or pairs", () => {
    for (const prefix of ["א", "ג", "הו", "בב", ""]) expect(HEBREW_PREFIXES.has(prefix)).toBe(false);
  });
});
