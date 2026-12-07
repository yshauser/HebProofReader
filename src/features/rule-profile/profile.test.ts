import { describe, expect, it } from "vitest";
import { initialRules } from "../../proofreading/rules";
import { profileFailureMessage, profileWarningMessage } from "./messages";
import { buildProfile, MAX_PROFILE_CHARS, parseProfile, PROFILE_KIND, serializeProfile } from "./profile";
import type { ProfileParseFailure } from "./profile";

const defaults = Object.fromEntries(initialRules.map((rule) => [rule.id, rule.enabledByDefault]));

const TERM_OPTIONS = { groups: [{ preferred: "לקוח", variants: ["צרכן", "קליינט"] }], matchPrefixes: true, allowlist: ["קליינט"] };

describe("buildProfile / parseProfile", () => {
  it("round-trips enabled state and options", () => {
    const enabled = { ...defaults, "HEB-SPACE-005": false };
    const profile = buildProfile({
      name: "  פרופיל ארגוני  ",
      rules: initialRules,
      enabled,
      ruleOptions: { "HEB-TERM-001": TERM_OPTIONS, "HEB-SPACE-001": { allowLeadingIndentation: true } },
    });
    expect(profile).toMatchObject({ kind: PROFILE_KIND, schemaVersion: 1, name: "פרופיל ארגוני" });
    expect(Object.keys(profile.enabledRules)).toHaveLength(initialRules.length);

    const parsed = parseProfile(serializeProfile(profile), initialRules);
    if (!parsed.ok) throw new Error(parsed.reason);
    expect(parsed.name).toBe("פרופיל ארגוני");
    expect(parsed.enabled).toEqual(enabled);
    expect(parsed.ruleOptions).toEqual({ "HEB-TERM-001": TERM_OPTIONS, "HEB-SPACE-001": { allowLeadingIndentation: true } });
    expect(parsed.warnings).toEqual({ unknownRules: [], droppedOptions: 0 });
  });

  it("contains no document text, only configuration", () => {
    const text = serializeProfile(buildProfile({ name: "x", rules: initialRules, enabled: defaults, ruleOptions: {} }));
    expect(Object.keys(JSON.parse(text)).sort()).toEqual(["enabledRules", "kind", "name", "ruleOptions", "schemaVersion"]);
  });

  it("only exports valid options", () => {
    const profile = buildProfile({ name: "", rules: initialRules, enabled: defaults, ruleOptions: { "HEB-SPACE-001": { allowLeadingIndentation: "yes" }, "HEB-NOPE-001": { a: 1 } } });
    expect(profile.ruleOptions).toEqual({});
  });

  it("keeps defaults for rules that the file does not mention", () => {
    const parsed = parseProfile(JSON.stringify({ kind: PROFILE_KIND, schemaVersion: 1, enabledRules: { "HEB-SPACE-001": false } }), initialRules);
    if (!parsed.ok) throw new Error(parsed.reason);
    expect(parsed.enabled).toEqual({ ...defaults, "HEB-SPACE-001": false });
    expect(parsed.name).toBe("");
    expect(parsed.ruleOptions).toEqual({});
  });

  it("drops and reports unknown rules and invalid option values", () => {
    const parsed = parseProfile(
      JSON.stringify({
        kind: PROFILE_KIND,
        schemaVersion: 1,
        enabledRules: { "HEB-FUTURE-009": true, "HEB-SPACE-002": "yes" },
        ruleOptions: {
          "HEB-FUTURE-009": { x: 1 },
          "HEB-PUNC-002": { maxConsecutiveQuestionMarks: 0, maxConsecutiveExclamationMarks: 2, nope: true },
          "HEB-TYPO-003": 5,
        },
      }),
      initialRules,
    );
    if (!parsed.ok) throw new Error(parsed.reason);
    expect(parsed.enabled["HEB-SPACE-002"]).toBe(true);
    expect(parsed.enabled).not.toHaveProperty("HEB-FUTURE-009");
    expect(parsed.ruleOptions).toEqual({ "HEB-PUNC-002": { maxConsecutiveExclamationMarks: 2 } });
    expect(parsed.warnings).toEqual({ unknownRules: ["HEB-FUTURE-009"], droppedOptions: 3 });
  });

  it("is safe against prototype pollution", () => {
    const parsed = parseProfile(
      '{"kind":"heb-proofreader-rule-profile","schemaVersion":1,"enabledRules":{"__proto__":true,"constructor":true},"ruleOptions":{"__proto__":{"polluted":true}}}',
      initialRules,
    );
    if (!parsed.ok) throw new Error(parsed.reason);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.keys(parsed.enabled).sort()).toEqual(initialRules.map((r) => r.id).sort());
    expect(parsed.warnings.unknownRules).not.toContain("polluted");
    expect(parsed.warnings.unknownRules).toContain("constructor");
  });

  it.each<[string, string, ProfileParseFailure]>([
    ["not JSON", "{oops", "invalid-json"],
    ["an array", "[]", "invalid-format"],
    ["another kind of file", JSON.stringify({ kind: "something-else", schemaVersion: 1 }), "invalid-format"],
    ["a missing kind", JSON.stringify({ schemaVersion: 1 }), "invalid-format"],
    ["a future version", JSON.stringify({ kind: PROFILE_KIND, schemaVersion: 2 }), "unsupported-version"],
    ["a non-object rule map", JSON.stringify({ kind: PROFILE_KIND, schemaVersion: 1, enabledRules: [] }), "invalid-format"],
    ["an oversized file", `{"kind":"${"x".repeat(MAX_PROFILE_CHARS)}"}`, "too-large"],
  ])("rejects %s", (_name, text, reason) => {
    expect(parseProfile(text, initialRules)).toEqual({ ok: false, reason });
  });

  it("limits imported lists", () => {
    const groups = Array.from({ length: 600 }, (_, i) => ({ preferred: `p${i}`, variants: [`v${i}`] }));
    const parsed = parseProfile(JSON.stringify({ kind: PROFILE_KIND, schemaVersion: 1, ruleOptions: { "HEB-TERM-001": { groups } } }), initialRules);
    if (!parsed.ok) throw new Error(parsed.reason);
    expect((parsed.ruleOptions["HEB-TERM-001"]?.groups as unknown[]).length).toBe(500);
  });
});

describe("profile messages", () => {
  it("has a Hebrew message per failure", () => {
    for (const reason of ["too-large", "invalid-json", "invalid-format", "unsupported-version"] as const) {
      expect(profileFailureMessage(reason)).toMatch(/[\u0590-\u05FF]/);
    }
  });

  it("reports ignored content only when there is some", () => {
    expect(profileWarningMessage({ unknownRules: [], droppedOptions: 0 })).toBe("");
    expect(profileWarningMessage({ unknownRules: ["A", "B"], droppedOptions: 2 })).toContain("A, B");
    expect(profileWarningMessage({ unknownRules: ["A", "B"], droppedOptions: 2 })).toContain("2 ערכי");
  });
});
