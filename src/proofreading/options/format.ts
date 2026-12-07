import type { TerminologyGroup } from "../../domain/proofreading";
import { OPTION_LIMITS } from "./limits";

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f\u2028\u2029]/u;

/** A single term: trimmed, non-empty, bounded, without control characters. */
export function cleanTerm(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const term = value.trim();
  if (term === "" || term.length > OPTION_LIMITS.maxTermLength || CONTROL_CHARS.test(term)) return undefined;
  return term;
}

/** Trims, drops invalid and duplicate forms, and removes the preferred form from the variants. */
export function cleanGroup(raw: { preferred: unknown; variants: unknown }): TerminologyGroup | undefined {
  const preferred = cleanTerm(raw.preferred);
  if (preferred === undefined || !Array.isArray(raw.variants)) return undefined;
  const variants: string[] = [];
  for (const candidate of raw.variants as unknown[]) {
    const variant = cleanTerm(candidate);
    if (variant !== undefined && variant !== preferred && !variants.includes(variant)) variants.push(variant);
  }
  if (variants.length === 0 || variants.length > OPTION_LIMITS.maxVariantsPerGroup) return undefined;
  return { preferred, variants };
}

export interface LineIssue {
  line: number;
  reason: "missing-separator" | "missing-preferred" | "missing-variants" | "invalid-term" | "too-many-variants" | "too-many-groups";
}

export interface ParsedGroups {
  groups: TerminologyGroup[];
  issues: LineIssue[];
}

/**
 * One group per line: `preferred = variant1, variant2`. Blank lines are skipped. Terms cannot
 * contain "=" or ","; invalid lines are reported and ignored, valid lines are kept.
 */
export function parseTermGroups(text: string): ParsedGroups {
  const groups: TerminologyGroup[] = [];
  const issues: LineIssue[] = [];
  text.split(/\r?\n/u).forEach((rawLine, index) => {
    const line = index + 1;
    if (rawLine.trim() === "") return;
    const separator = rawLine.indexOf("=");
    if (separator === -1) return void issues.push({ line, reason: "missing-separator" });
    const preferredRaw = rawLine.slice(0, separator);
    const variantsRaw = rawLine
      .slice(separator + 1)
      .split(",")
      .map((v) => v.trim())
      .filter((v) => v !== "");
    if (preferredRaw.trim() === "") return void issues.push({ line, reason: "missing-preferred" });
    if (variantsRaw.length === 0) return void issues.push({ line, reason: "missing-variants" });
    if (variantsRaw.length > OPTION_LIMITS.maxVariantsPerGroup) return void issues.push({ line, reason: "too-many-variants" });
    if (groups.length >= OPTION_LIMITS.maxGroups) return void issues.push({ line, reason: "too-many-groups" });
    const group = cleanGroup({ preferred: preferredRaw, variants: variantsRaw });
    if (group) groups.push(group);
    else issues.push({ line, reason: "invalid-term" });
  });
  return { groups, issues };
}

export const formatTermGroups = (groups: readonly TerminologyGroup[]): string =>
  groups.map((group) => `${group.preferred} = ${group.variants.join(", ")}`).join("\n");

/** One word per line; invalid and duplicate lines are dropped. */
export function parseWordList(text: string): string[] {
  const words: string[] = [];
  for (const line of text.split(/\r?\n/u)) {
    const word = cleanTerm(line);
    if (word !== undefined && !words.includes(word) && words.length < OPTION_LIMITS.maxWords) words.push(word);
  }
  return words;
}

export const formatWordList = (words: readonly string[]): string => words.join("\n");
