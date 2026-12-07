import { z } from "zod";
import type { ProofreadingRule } from "../../domain/proofreading";
import { sanitizeRuleOptions } from "../../proofreading/options";

export const PROFILE_KIND = "heb-proofreader-rule-profile";
export const PROFILE_SCHEMA_VERSION = 1;
export const MAX_PROFILE_CHARS = 1_000_000;
export const MAX_PROFILE_NAME_LENGTH = 80;

/** Shareable rule configuration. Contains no document text. */
export interface RuleProfile {
  kind: typeof PROFILE_KIND;
  schemaVersion: typeof PROFILE_SCHEMA_VERSION;
  name: string;
  /** Explicit on/off state per rule ID. Rules that are not listed keep their default. */
  enabledRules: Record<string, boolean>;
  /** Option overrides per rule ID; only keys that differ from the defaults need to be present. */
  ruleOptions: Record<string, Record<string, unknown>>;
}

const envelopeSchema = z.object({
  kind: z.literal(PROFILE_KIND),
  schemaVersion: z.number().int(),
  name: z.string().default(""),
  enabledRules: z.record(z.string(), z.unknown()).default({}),
  ruleOptions: z.record(z.string(), z.unknown()).default({}),
});

export interface BuildProfileInput {
  name: string;
  rules: readonly ProofreadingRule[];
  enabled: Readonly<Record<string, boolean>>;
  ruleOptions: unknown;
}

export function buildProfile({ name, rules, enabled, ruleOptions }: BuildProfileInput): RuleProfile {
  return {
    kind: PROFILE_KIND,
    schemaVersion: PROFILE_SCHEMA_VERSION,
    name: name.trim().slice(0, MAX_PROFILE_NAME_LENGTH),
    enabledRules: Object.fromEntries(rules.map((rule) => [rule.id, Boolean(enabled[rule.id])])),
    ruleOptions: sanitizeRuleOptions(rules, ruleOptions),
  };
}

export const serializeProfile = (profile: RuleProfile): string => JSON.stringify(profile, null, 2);

export interface ProfileWarnings {
  /** Rule IDs in the file that this version does not know. */
  unknownRules: string[];
  /** Number of option values that were ignored because they were unknown or invalid. */
  droppedOptions: number;
}

export interface AppliedProfile {
  name: string;
  enabled: Record<string, boolean>;
  ruleOptions: Record<string, Record<string, unknown>>;
  warnings: ProfileWarnings;
}

export type ProfileParseFailure = "too-large" | "invalid-json" | "invalid-format" | "unsupported-version";

export type ProfileParseResult = ({ ok: true } & AppliedProfile) | { ok: false; reason: ProfileParseFailure };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Validates untrusted profile JSON against the known rules and returns the resulting state.
 * Unknown rules and invalid values are dropped and counted; rules not mentioned keep their default.
 */
export function parseProfile(text: string, rules: readonly ProofreadingRule[]): ProfileParseResult {
  if (text.length > MAX_PROFILE_CHARS) return { ok: false, reason: "too-large" };
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, reason: "invalid-json" };
  }
  const parsed = envelopeSchema.safeParse(json);
  if (!parsed.success) return { ok: false, reason: "invalid-format" };
  if (parsed.data.schemaVersion !== PROFILE_SCHEMA_VERSION) return { ok: false, reason: "unsupported-version" };

  const known = new Set(rules.map((rule) => rule.id));
  const { enabledRules, ruleOptions, name } = parsed.data;

  const unknownRules = [...new Set([...Object.keys(enabledRules), ...Object.keys(ruleOptions)])].filter((id) => !known.has(id)).sort();

  const enabled = Object.fromEntries(rules.map((rule) => [rule.id, rule.enabledByDefault]));
  for (const rule of rules) {
    const value = Object.hasOwn(enabledRules, rule.id) ? enabledRules[rule.id] : undefined;
    if (typeof value === "boolean") enabled[rule.id] = value;
  }

  const clean = sanitizeRuleOptions(rules, ruleOptions);
  const offered = rules.reduce((sum, rule) => {
    const raw = Object.hasOwn(ruleOptions, rule.id) ? ruleOptions[rule.id] : undefined;
    return sum + (isRecord(raw) ? Object.keys(raw).length : raw === undefined ? 0 : 1);
  }, 0);
  const kept = Object.values(clean).reduce((sum, values) => sum + Object.keys(values).length, 0);

  return {
    ok: true,
    name: name.trim().slice(0, MAX_PROFILE_NAME_LENGTH),
    enabled,
    ruleOptions: clean,
    warnings: { unknownRules, droppedOptions: Math.max(0, offered - kept) },
  };
}
