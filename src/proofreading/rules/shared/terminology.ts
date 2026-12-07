import { z } from "zod";
import type { TextRange } from "../../../domain/document";
import type {
  IssueSeverity,
  ProofreadingIssue,
  ProofreadingRule,
  RuleCategory,
  RuleContext,
  RuleOptionDescriptor,
  TerminologyGroup,
} from "../../../domain/proofreading";
import { createIssue } from "../../engine/createIssue";
import { foldForMatching, HEBREW_PREFIXES, isHebrewMark, MAX_HEBREW_PREFIX_LENGTH } from "../../normalization";
import { OPTION_LIMITS } from "../../options/limits";

const ALNUM = /[\p{L}\p{Nd}]/u;
const APOSTROPHES = new Set(["\u05F3", "\u05F4", "'", "\u2019"]);

const isAlnum = (ch: string): boolean => ch !== "" && ALNUM.test(ch);

/** True when `folded[index]` is part of a word: a letter/digit, or an inner geresh/gershayim/apostrophe. */
function continuesWord(folded: string, index: number): boolean {
  const ch = folded.charAt(index);
  if (isAlnum(ch)) return true;
  return APOSTROPHES.has(ch) && isAlnum(folded.charAt(index - 1)) && isAlnum(folded.charAt(index + 1));
}

export interface TermMatch {
  /** Range of the matched form in the original text (a Hebrew prefix is not included). */
  range: TextRange;
  groupIndex: number;
  /** Folded form that matched; two matches are the "same form" when this is equal. */
  form: string;
  isPreferred: boolean;
  /** Matched after a Hebrew clitic prefix; such matches are never auto-fixed. */
  prefixed: boolean;
}

interface Form {
  folded: string;
  groupIndex: number;
  isPreferred: boolean;
  startsAlnum: boolean;
  endsAlnum: boolean;
}

const foldForm = (form: string) => foldForMatching(form).folded;

/**
 * Finds whole-word occurrences of every form of every group. Niqqud in the text is ignored, Latin is
 * case-insensitive, longer forms win over shorter ones and matches never overlap. With
 * `matchPrefixes`, a form may also follow a Hebrew clitic prefix (ו, ה, ב, כ, ל, מ, ש, ...).
 * A form that occurs in several groups belongs to the first one.
 */
export function findTermMatches(text: string, groups: readonly TerminologyGroup[], options: { matchPrefixes: boolean }): TermMatch[] {
  const byFirstChar = new Map<string, Form[]>();
  const seen = new Set<string>();
  groups.forEach((group, groupIndex) => {
    [group.preferred, ...group.variants].forEach((form, formIndex) => {
      const folded = foldForm(form);
      if (folded === "" || seen.has(folded)) return;
      seen.add(folded);
      const entry: Form = {
        folded,
        groupIndex,
        isPreferred: formIndex === 0,
        startsAlnum: isAlnum(folded.charAt(0)),
        endsAlnum: isAlnum(folded.charAt(folded.length - 1)),
      };
      const list = byFirstChar.get(folded.charAt(0)) ?? [];
      list.push(entry);
      byFirstChar.set(folded.charAt(0), list);
    });
  });
  for (const list of byFirstChar.values()) list.sort((a, b) => b.folded.length - a.folded.length);

  const { folded, starts } = foldForMatching(text);
  const matches: TermMatch[] = [];

  const tryAt = (index: number, atBoundary: boolean, prefixed: boolean): TermMatch | undefined => {
    for (const form of byFirstChar.get(folded.charAt(index)) ?? []) {
      if (form.startsAlnum && !atBoundary) continue;
      if (!folded.startsWith(form.folded, index)) continue;
      const end = index + form.folded.length;
      if (form.endsAlnum && continuesWord(folded, end)) continue;
      let originalEnd = (starts[end - 1] ?? 0) + 1;
      while (originalEnd < text.length && isHebrewMark(text.charAt(originalEnd))) originalEnd++;
      return {
        range: { start: starts[index] ?? 0, end: originalEnd },
        groupIndex: form.groupIndex,
        form: form.folded,
        isPreferred: form.isPreferred,
        prefixed,
      };
    }
    return undefined;
  };

  let i = 0;
  while (i < folded.length) {
    const atWordStart = isAlnum(folded.charAt(i)) && !continuesWord(folded, i - 1);
    let match = tryAt(i, atWordStart, false);
    if (!match && options.matchPrefixes && atWordStart) {
      for (let p = 1; p <= MAX_HEBREW_PREFIX_LENGTH && !match; p++) {
        if (HEBREW_PREFIXES.has(folded.slice(i, i + p))) match = tryAt(i + p, true, true);
      }
    }
    if (match) {
      matches.push(match);
      let next = i;
      while (next < folded.length && (starts[next] ?? 0) < match.range.end) next++;
      i = Math.max(next, i + 1);
    } else i++;
  }
  return matches;
}

const termSchema = z.string().min(1).max(OPTION_LIMITS.maxTermLength);

const optionsSchema = z.object({
  groups: z
    .array(z.object({ preferred: termSchema, variants: z.array(termSchema).max(OPTION_LIMITS.maxVariantsPerGroup) }))
    .max(OPTION_LIMITS.maxGroups)
    .default([]),
  matchPrefixes: z.boolean().default(false),
  autoFix: z.boolean().default(false),
  allowlist: z.array(z.string().max(OPTION_LIMITS.maxTermLength)).max(OPTION_LIMITS.maxWords).default([]),
});

export interface TermRuleSpec {
  id: string;
  name: string;
  description: string;
  category: RuleCategory;
  defaultSeverity: IssueSeverity;
  /** "consistency": report only when 2+ different forms of a group occur. "always": report every non-preferred form. */
  mode: "consistency" | "always";
  groupsLabel: string;
  groupsHelp: string;
  message: string;
  explain: (preferred: string) => string;
}

export function termOptionDescriptors(spec: Pick<TermRuleSpec, "groupsLabel" | "groupsHelp">): readonly RuleOptionDescriptor[] {
  return [
    { key: "groups", kind: "term-groups", label: spec.groupsLabel, help: spec.groupsHelp, default: [] },
    {
      key: "matchPrefixes",
      kind: "boolean",
      label: "התאמה גם עם אותיות שימוש (ו, ה, ב, כ, ל, מ, ש)",
      help: "ללא תיקון אוטומטי להתאמות כאלה, כי מילים כמו ״הדף״ עלולות להיות מילה אחרת.",
      default: false,
    },
    { key: "autoFix", kind: "boolean", label: "תיקון אוטומטי לניסוח המועדף", default: false },
    { key: "allowlist", kind: "word-list", label: "מילים מותרות (לא יסומנו), אחת בכל שורה", default: [] },
  ];
}

/**
 * Builds a rule that reports non-preferred forms of configured terminology groups. With no
 * configured groups it reports nothing. Auto-fix is opt-in and never applied to prefixed matches.
 */
export function createTermRule(spec: TermRuleSpec): ProofreadingRule {
  const meta = { id: spec.id, category: spec.category, defaultSeverity: spec.defaultSeverity } as const;
  return {
    id: spec.id,
    name: spec.name,
    description: spec.description,
    category: spec.category,
    defaultSeverity: spec.defaultSeverity,
    enabledByDefault: true,
    options: termOptionDescriptors(spec),
    check(context: RuleContext): readonly ProofreadingIssue[] {
      const { groups, matchPrefixes, autoFix, allowlist } = optionsSchema.parse(context.options);
      if (groups.length === 0) return [];
      const allowed = new Set(allowlist.map(foldForm));
      const matches = findTermMatches(context.text, groups, { matchPrefixes }).filter(
        (m) => !allowed.has(foldForm(context.text.slice(m.range.start, m.range.end))),
      );

      const formsByGroup = new Map<number, Set<string>>();
      for (const m of matches) formsByGroup.set(m.groupIndex, (formsByGroup.get(m.groupIndex) ?? new Set<string>()).add(m.form));

      const issues: ProofreadingIssue[] = [];
      for (const m of matches) {
        if (m.isPreferred) continue;
        if (spec.mode === "consistency" && (formsByGroup.get(m.groupIndex)?.size ?? 0) < 2) continue;
        const preferred = groups[m.groupIndex]?.preferred;
        if (preferred === undefined) continue;
        const fixable = autoFix && !m.prefixed;
        issues.push(
          createIssue({
            rule: meta,
            document: context.document,
            range: m.range,
            message: spec.message,
            explanation: spec.explain(preferred),
            suggestion: preferred,
            ...(fixable ? { fix: { range: m.range, replacement: preferred } } : {}),
            autoFixable: fixable,
          }),
        );
      }
      return issues;
    },
  };
}
