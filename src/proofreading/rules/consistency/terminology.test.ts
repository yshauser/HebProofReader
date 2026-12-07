import { describe, expect, it } from "vitest";
import { expectRuleContract, fixAll, makeDocument, rangesOf, runRule } from "../../../../tests/helpers/rules";
import type { ProofreadingRule, TerminologyGroup } from "../../../domain/proofreading";
import { runProofreading } from "../../engine";
import { findTermMatches } from "../shared/terminology";
import { cons001 } from "./cons001";
import { cons003 } from "./cons003";
import { spell001 } from "./spell001";
import { term001 } from "./term001";

const EMAIL: TerminologyGroup = { preferred: 'דוא"ל', variants: ["דוא״ל", "מייל", "אימייל", "e-mail"] };

const run = (rule: ProofreadingRule, text: string, options: Record<string, unknown> = {}) =>
  runRule(rule, text, { groups: [EMAIL], ...options });

describe("HEB-CONS-001 terminology inconsistency", () => {
  it("flags non-preferred forms only when two or more forms of the group occur", () => {
    const issues = run(cons001, 'שלחו דוא"ל או מייל');
    expect(rangesOf(issues)).toEqual([[14, 18]]);
    expect(issues[0]).toMatchObject({ ruleId: "HEB-CONS-001", originalText: "מייל", suggestion: 'דוא"ל', autoFixable: false, category: "consistency" });
    expect(issues[0]?.fix).toBeUndefined();
  });

  it("does not flag a single, consistently used form (that is HEB-TERM-001's job)", () => {
    expect(run(cons001, "שלחו מייל. קבלו מייל")).toHaveLength(0);
    expect(run(cons001, 'דוא"ל ושוב דוא"ל')).toHaveLength(0);
  });

  it("flags every form when the preferred one is absent but two others are used", () => {
    expect(rangesOf(run(cons001, "מייל, אימייל"))).toEqual([[0, 4], [6, 12]]);
  });

  it("treats gershayim and ASCII quote as different forms", () => {
    const issues = run(cons001, 'דוא"ל ו-דוא״ל');
    expect(rangesOf(issues)).toEqual([[8, 13]]);
    expect(issues[0]?.originalText).toBe("דוא״ל");
  });

  it("ignores niqqud in the text and includes it in the range", () => {
    const issues = run(cons001, 'דוא"ל מַיְיל');
    expect(rangesOf(issues)).toEqual([[6, 12]]);
    expect(issues[0]?.originalText).toBe("מַיְיל");
  });

  it("is case-insensitive for Latin forms and works next to Hebrew", () => {
    const issues = run(cons001, 'דוא"ל ו-E-mail');
    expect(rangesOf(issues)).toEqual([[8, 14]]);
    expect(issues[0]?.originalText).toBe("E-mail");
  });

  it("matches whole words only", () => {
    expect(run(cons001, 'דוא"ל אימייל', { groups: [{ preferred: 'דוא"ל', variants: ["מייל"] }] })).toHaveLength(0);
    expect(run(cons001, 'דוא"ל מיילים')).toHaveLength(0);
    expect(run(cons001, "don't", { groups: [{ preferred: "do", variants: ["don"] }] })).toHaveLength(0);
  });

  it("works across lines, at text boundaries and with punctuation next to the term", () => {
    expect(rangesOf(run(cons001, 'דוא"ל\nמייל'))).toEqual([[6, 10]]);
    expect(rangesOf(run(cons001, '(דוא"ל) "מייל"'))).toEqual([[9, 13]]);
    expect(rangesOf(run(cons001, 'מייל דוא"ל'))).toEqual([[0, 4]]);
  });

  it("prefers the longest form and never overlaps matches", () => {
    const group: TerminologyGroup = { preferred: "כתובת דואר", variants: ["דואר", "מייל"] };
    const issues = run(cons001, "כתובת דואר, מייל", { groups: [group] });
    expect(rangesOf(issues)).toEqual([[12, 16]]);
  });

  it("keeps groups independent", () => {
    const groups = [EMAIL, { preferred: "לקוח", variants: ["צרכן"] }];
    expect(rangesOf(run(cons001, 'דוא"ל מייל לקוח', { groups }))).toEqual([[6, 10]]);
  });

  it("reports nothing without configuration, for empty text and with default options", () => {
    expect(runRule(cons001, 'דוא"ל מייל')).toHaveLength(0);
    expect(run(cons001, "")).toHaveLength(0);
  });

  it("opt-in auto-fix replaces only the matched form and is idempotent", () => {
    const text = 'דוא"ל מייל ו-אימייל';
    const issues = run(cons001, text, { autoFix: true });
    expect(issues.every((i) => i.autoFixable)).toBe(true);
    const fixed = fixAll(text, issues);
    expect(fixed).toBe('דוא"ל דוא"ל ו-דוא"ל');
    expect(run(cons001, fixed, { autoFix: true })).toHaveLength(0);
  });

  it("allowlisted words are never flagged and do not count as a second form", () => {
    expect(run(cons001, 'דוא"ל מייל', { allowlist: ["מייל"] })).toHaveLength(0);
    expect(run(cons001, 'דוא"ל מִייל', { allowlist: ["מייל"] })).toHaveLength(0);
  });

  it("is deterministic, valid and does not mutate its input", () => {
    const contract = expectRuleContract(cons001, "x");
    expect(contract.deterministic).toBe(true);
    const options = { groups: [EMAIL] };
    const frozen = JSON.stringify(options);
    run(cons001, 'דוא"ל מייל');
    expect(JSON.stringify(options)).toBe(frozen);
  });
});

describe("opt-in Hebrew prefix matching", () => {
  const options = { groups: [EMAIL], matchPrefixes: true };

  it("matches a form after clitic prefixes and reports only the form", () => {
    const issues = runRule(cons001, 'דוא"ל ובמייל', options);
    expect(rangesOf(issues)).toEqual([[8, 12]]);
    expect(issues[0]?.originalText).toBe("מייל");
  });

  it("does not match prefixes by default", () => {
    expect(runRule(cons001, 'דוא"ל ובמייל', { groups: [EMAIL] })).toHaveLength(0);
  });

  it("never auto-fixes prefixed matches", () => {
    const issues = runRule(cons001, 'דוא"ל ובמייל', { ...options, autoFix: true });
    expect(issues).toHaveLength(1);
    expect(issues[0]?.autoFixable).toBe(false);
    expect(issues[0]?.fix).toBeUndefined();
  });

  it("does not treat arbitrary letters as prefixes", () => {
    expect(runRule(cons001, 'דוא"ל גמייל', options)).toHaveLength(0);
  });
});

describe("HEB-CONS-003 mixed spelling variants", () => {
  const groups = [{ preferred: "מיידי", variants: ["מידי"] }];

  it("flags the non-preferred spelling when both are used", () => {
    const issues = runRule(cons003, "מיידי, מידי", { groups });
    expect(rangesOf(issues)).toEqual([[7, 11]]);
    expect(issues[0]).toMatchObject({ ruleId: "HEB-CONS-003", severity: "info", suggestion: "מיידי", autoFixable: false });
  });

  it("does not flag consistent use or empty configuration", () => {
    expect(runRule(cons003, "מידי ושוב מידי", { groups })).toHaveLength(0);
    expect(runRule(cons003, "מיידי, מידי")).toHaveLength(0);
  });
});

describe("HEB-TERM-001 organization terminology", () => {
  const groups = [{ preferred: "לקוח", variants: ["קליינט", "צרכן"] }];

  it("flags every non-preferred term, even when used consistently", () => {
    const issues = runRule(term001, "צרכן קיבל מוצר. צרכן שילם", { groups });
    expect(rangesOf(issues)).toEqual([[0, 4], [16, 20]]);
    expect(issues[0]).toMatchObject({ ruleId: "HEB-TERM-001", category: "style", suggestion: "לקוח" });
  });

  it("does not flag the preferred term or unrelated words", () => {
    expect(runRule(term001, "הלקוח שילם", { groups })).toHaveLength(0);
    expect(runRule(term001, "לקוח צרכני", { groups })).toHaveLength(0);
  });

  it("supports prefixes, allowlists and opt-in auto-fix", () => {
    const text = "הצרכן קיבל קליינט";
    expect(rangesOf(runRule(term001, text, { groups, matchPrefixes: true }))).toEqual([[1, 5], [11, 17]]);
    expect(rangesOf(runRule(term001, text, { groups, matchPrefixes: true, allowlist: ["קליינט"] }))).toEqual([[1, 5]]);
    const issues = runRule(term001, text, { groups, matchPrefixes: true, autoFix: true });
    expect(issues.map((i) => i.autoFixable)).toEqual([false, true]);
    expect(fixAll(text, issues)).toBe("הצרכן קיבל לקוח");
  });
});

describe("HEB-SPELL-001 known misspellings", () => {
  const groups = [{ preferred: "אולי", variants: ["אולאי", "אוליי"] }];

  it("flags listed misspellings with the correct spelling as the suggestion", () => {
    const issues = runRule(spell001, "אולאי יבוא, אוליי לא", { groups });
    expect(rangesOf(issues)).toEqual([[0, 5], [12, 17]]);
    expect(issues[0]).toMatchObject({ ruleId: "HEB-SPELL-001", category: "spelling", suggestion: "אולי", autoFixable: false });
  });

  it("is a list lookup: without configuration nothing is reported", () => {
    expect(runRule(spell001, "אולאי")).toHaveLength(0);
    expect(runRule(spell001, "אולי יבוא", { groups })).toHaveLength(0);
  });
});

describe("findTermMatches", () => {
  it("extends the range over trailing niqqud of the last letter", () => {
    const [match] = findTermMatches("אבָ", [{ preferred: "אב", variants: ["x"] }], { matchPrefixes: false });
    expect(match?.range).toEqual({ start: 0, end: 3 });
  });

  it("is fast for a large configuration on a large text", () => {
    const groups: TerminologyGroup[] = Array.from({ length: 500 }, (_, g) => ({
      preferred: `מונח${g}`,
      variants: Array.from({ length: 10 }, (_, v) => `חלופה${g}x${v}`),
    }));
    const text = "שלום עולם, זהו טקסט ארוך עם מונח7 וחלופה7x3 ועוד. ".repeat(2000);
    const started = performance.now();
    const matches = findTermMatches(text, groups, { matchPrefixes: true });
    expect(performance.now() - started).toBeLessThan(5000);
    expect(matches.length).toBe(4000);
  });
});

describe("option validation by the engine", () => {
  it("isolates invalid options as a rule failure without document text", () => {
    const result = runProofreading({
      document: makeDocument("סודי מייל"),
      rules: [cons001],
      ruleOptions: { "HEB-CONS-001": { groups: "not an array" } },
    });
    expect(result.issues).toEqual([]);
    expect(result.errors).toEqual([{ ruleId: "HEB-CONS-001", kind: "exception", message: "ZodError" }]);
  });
});
