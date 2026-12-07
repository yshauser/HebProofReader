import { describe, expect, it } from "vitest";
import { makeDocument } from "../../../tests/helpers/rules";
import type { ProofreadingRule } from "../../domain/proofreading";
import { runProofreading } from "../engine";
import { initialRules } from "../rules";
import { cleanGroup, formatTermGroups, parseTermGroups, parseWordList } from "./format";
import { OPTION_LIMITS } from "./limits";
import { sanitizeOptionValue, sanitizeRuleOptions } from "./sanitize";

const rule = (id: string): ProofreadingRule => {
  const found = initialRules.find((r) => r.id === id);
  if (!found) throw new Error(`missing ${id}`);
  return found;
};

describe("parseTermGroups", () => {
  it("parses one group per line and round-trips through formatTermGroups", () => {
    const text = 'דוא"ל = דוא״ל, מייל, e-mail\nלקוח = צרכן';
    const { groups, issues } = parseTermGroups(text);
    expect(issues).toEqual([]);
    expect(groups).toEqual([
      { preferred: 'דוא"ל', variants: ["דוא״ל", "מייל", "e-mail"] },
      { preferred: "לקוח", variants: ["צרכן"] },
    ]);
    expect(formatTermGroups(groups)).toBe('דוא"ל = דוא״ל, מייל, e-mail\nלקוח = צרכן');
  });

  it("skips blank lines, handles CRLF and trims", () => {
    expect(parseTermGroups("  א  =  ב ,  ג \r\n\r\n").groups).toEqual([{ preferred: "א", variants: ["ב", "ג"] }]);
  });

  it("reports invalid lines with the line number and keeps the valid ones", () => {
    const { groups, issues } = parseTermGroups("אין מפריד\n= ב\nא =\nג = ד");
    expect(groups).toEqual([{ preferred: "ג", variants: ["ד"] }]);
    expect(issues).toEqual([
      { line: 1, reason: "missing-separator" },
      { line: 2, reason: "missing-preferred" },
      { line: 3, reason: "missing-variants" },
    ]);
  });

  it("drops duplicate variants and the preferred form itself", () => {
    expect(parseTermGroups("א = א, ב, ב, ג").groups).toEqual([{ preferred: "א", variants: ["ב", "ג"] }]);
    expect(parseTermGroups("א = א").issues).toEqual([{ line: 1, reason: "invalid-term" }]);
  });

  it("enforces the limits", () => {
    const tooLong = "x".repeat(OPTION_LIMITS.maxTermLength + 1);
    expect(parseTermGroups(`${tooLong} = a`).issues).toEqual([{ line: 1, reason: "invalid-term" }]);
    const manyVariants = Array.from({ length: OPTION_LIMITS.maxVariantsPerGroup + 1 }, (_, i) => `v${i}`).join(",");
    expect(parseTermGroups(`a = ${manyVariants}`).issues).toEqual([{ line: 1, reason: "too-many-variants" }]);
    const manyGroups = Array.from({ length: OPTION_LIMITS.maxGroups + 2 }, (_, i) => `p${i} = v${i}`).join("\n");
    const parsed = parseTermGroups(manyGroups);
    expect(parsed.groups).toHaveLength(OPTION_LIMITS.maxGroups);
    expect(parsed.issues).toHaveLength(2);
  });

  it("rejects control characters", () => {
    expect(cleanGroup({ preferred: "a\u0000b", variants: ["c"] })).toBeUndefined();
  });
});

describe("parseWordList", () => {
  it("keeps valid unique words in order", () => {
    expect(parseWordList(" א \n\nב\nא\r\nג ")).toEqual(["א", "ב", "ג"]);
  });
});

describe("sanitizeOptionValue", () => {
  const boolean = { key: "k", kind: "boolean", label: "", default: false } as const;
  const integer = { key: "k", kind: "integer", label: "", default: 1, min: 1, max: 5 } as const;

  it("accepts only well-typed scalars", () => {
    expect(sanitizeOptionValue(boolean, true)).toBe(true);
    expect(sanitizeOptionValue(boolean, "true")).toBeUndefined();
    expect(sanitizeOptionValue(integer, 3)).toBe(3);
    expect(sanitizeOptionValue(integer, 0)).toBeUndefined();
    expect(sanitizeOptionValue(integer, 6)).toBeUndefined();
    expect(sanitizeOptionValue(integer, 2.5)).toBeUndefined();
    expect(sanitizeOptionValue(integer, Number.NaN)).toBeUndefined();
  });

  it("cleans lists entry by entry", () => {
    const groups = { key: "k", kind: "term-groups", label: "", default: [] } as const;
    expect(sanitizeOptionValue(groups, [{ preferred: "א", variants: ["ב", 3, ""] }, { preferred: 7 }, null, "x"])).toEqual([{ preferred: "א", variants: ["ב"] }]);
    expect(sanitizeOptionValue(groups, "nope")).toBeUndefined();
    const words = { key: "k", kind: "word-list", label: "", default: [] } as const;
    expect(sanitizeOptionValue(words, ["א", "א", 5, " ב "])).toEqual(["א", "ב"]);
  });
});

describe("sanitizeRuleOptions", () => {
  it("keeps known rules and keys with valid values and drops everything else", () => {
    const clean = sanitizeRuleOptions(initialRules, {
      "HEB-SPACE-001": { allowLeadingIndentation: true, bogus: 1 },
      "HEB-PUNC-002": { maxConsecutiveQuestionMarks: "3", maxConsecutiveExclamationMarks: 3 },
      "HEB-UNKNOWN-001": { a: 1 },
      "HEB-SPACE-002": { anything: true },
      "HEB-TERM-001": "nope",
    });
    expect(clean).toEqual({
      "HEB-SPACE-001": { allowLeadingIndentation: true },
      "HEB-PUNC-002": { maxConsecutiveExclamationMarks: 3 },
    });
  });

  it("is safe against prototype pollution keys", () => {
    const hostile = JSON.parse('{"__proto__": {"polluted": true}, "HEB-SPACE-001": {"__proto__": {"x": 1}, "allowLeadingIndentation": true}}');
    expect(sanitizeRuleOptions(initialRules, hostile)).toEqual({ "HEB-SPACE-001": { allowLeadingIndentation: true } });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("accepts non-object input", () => {
    expect(sanitizeRuleOptions(initialRules, null)).toEqual({});
    expect(sanitizeRuleOptions(initialRules, "x")).toEqual({});
    expect(sanitizeRuleOptions(initialRules, [])).toEqual({});
  });
});

describe("rule option descriptors", () => {
  const withOptions = initialRules.filter((r) => r.options && r.options.length > 0);

  it("exist for every rule that reads options", () => {
    expect(withOptions.map((r) => r.id)).toEqual([
      "HEB-SPACE-001",
      "HEB-PUNC-002",
      "HEB-CONS-001",
      "HEB-CONS-003",
      "HEB-TERM-001",
      "HEB-SPELL-001",
      "HEB-TYPO-003",
    ]);
  });

  it.each(withOptions.map((r) => r.id))("%s: descriptor defaults are accepted by the rule and equal its behaviour without options", (id) => {
    const r = rule(id);
    const defaults = Object.fromEntries((r.options ?? []).map((d) => [d.key, d.default]));
    const text = "שלום  ,עולם!!  מייל\u00A0 (";
    const document = makeDocument(text);
    const viaDefaults = runProofreading({ document, rules: [r], ruleOptions: { [id]: defaults } });
    const viaNothing = runProofreading({ document, rules: [r] });
    expect(viaDefaults.errors).toEqual([]);
    expect(viaDefaults.issues).toEqual(viaNothing.issues);
  });

  it.each(withOptions.map((r) => r.id))("%s: every default survives sanitization", (id) => {
    const r = rule(id);
    for (const descriptor of r.options ?? []) expect(sanitizeOptionValue(descriptor, descriptor.default)).toEqual(descriptor.default);
  });

  it("has unique keys and Hebrew labels", () => {
    for (const r of withOptions) {
      const keys = (r.options ?? []).map((d) => d.key);
      expect(new Set(keys).size).toBe(keys.length);
      for (const d of r.options ?? []) expect(d.label).toMatch(/[\u0590-\u05FF]/);
    }
  });
});
