import type { ProofreadingRule, RuleOptionDescriptor, TerminologyGroup } from "../../domain/proofreading";
import { cleanGroup, cleanTerm } from "./format";
import { OPTION_LIMITS } from "./limits";

export type RuleOptionValues = Readonly<Record<string, unknown>>;
export type RuleOptionOverrides = Readonly<Record<string, RuleOptionValues>>;

/**
 * Validates one option value against its descriptor (values may come from an imported file).
 * Returns undefined when the value is unusable; callers then fall back to the default.
 * Lists drop invalid entries instead of failing, so one bad entry never discards the rest.
 */
export function sanitizeOptionValue(descriptor: RuleOptionDescriptor, value: unknown): unknown {
  switch (descriptor.kind) {
    case "boolean":
      return typeof value === "boolean" ? value : undefined;
    case "integer":
      return typeof value === "number" && Number.isInteger(value) && value >= descriptor.min && value <= descriptor.max ? value : undefined;
    case "term-groups": {
      if (!Array.isArray(value)) return undefined;
      const groups: TerminologyGroup[] = [];
      for (const entry of (value as unknown[]).slice(0, OPTION_LIMITS.maxGroups)) {
        if (typeof entry !== "object" || entry === null) continue;
        const group = cleanGroup(entry as { preferred: unknown; variants: unknown });
        if (group) groups.push(group);
      }
      return groups;
    }
    case "word-list": {
      if (!Array.isArray(value)) return undefined;
      const words: string[] = [];
      for (const entry of (value as unknown[]).slice(0, OPTION_LIMITS.maxWords)) {
        const word = cleanTerm(entry);
        if (word !== undefined && !words.includes(word)) words.push(word);
      }
      return words;
    }
  }
}

/** Overrides reduced to known, valid options. Unknown rules, unknown keys and invalid values are dropped. */
export function sanitizeRuleOptions(rules: readonly ProofreadingRule[], overrides: unknown): Record<string, Record<string, unknown>> {
  const result: Record<string, Record<string, unknown>> = {};
  if (typeof overrides !== "object" || overrides === null) return result;
  for (const rule of rules) {
    const raw = Object.hasOwn(overrides, rule.id) ? (overrides as Record<string, unknown>)[rule.id] : undefined;
    if (!rule.options || typeof raw !== "object" || raw === null) continue;
    const values: Record<string, unknown> = {};
    for (const descriptor of rule.options) {
      if (!Object.hasOwn(raw, descriptor.key)) continue;
      const clean = sanitizeOptionValue(descriptor, (raw as Record<string, unknown>)[descriptor.key]);
      if (clean !== undefined) values[descriptor.key] = clean;
    }
    if (Object.keys(values).length > 0) result[rule.id] = values;
  }
  return result;
}

/** Options passed to the engine: sanitized overrides only; the rules apply their own (tested) defaults. */
export const resolveRuleOptions = sanitizeRuleOptions;
