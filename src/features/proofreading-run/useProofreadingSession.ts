import { useMemo, useState } from "react";
import { createPlainTextDocument, DEFAULT_DOCUMENT_ID } from "../../adapters/plain-text";
import type { ProofreadingResult, RuleCategory } from "../../domain/proofreading";
import { countByStatus } from "../../domain/review";
import type { ReviewedIssue, ReviewStatus } from "../../domain/review";
import { applyIssueFix, applySafeFixes, runProofreading } from "../../proofreading/engine";
import type { RuleRegistry } from "../../proofreading/registry/registry";
import { resolveRuleOptions } from "../../proofreading/options";
import { defaultRegistry } from "../../proofreading/rules";
import { loadDocxFile } from "../docx-import/loadDocx";
import type { LoadedDocx } from "../docx-import/loadDocx";
import { DEFAULT_FILTERS, filterReviewed } from "../findings-panel/model";
import { profileFailureMessage, profileWarningMessage } from "../rule-profile/messages";
import { buildProfile, parseProfile } from "../rule-profile/profile";
import type { RuleProfile } from "../rule-profile/profile";
import type { FindingFilters } from "../findings-panel/model";

export interface SessionNotice {
  kind: "info" | "success" | "error";
  text: string;
}

interface RunSnapshot {
  text: string;
  enabledKey: string;
  result: ProofreadingResult;
}

const stableStringify = (value: unknown): string =>
  Array.isArray(value)
    ? `[${value.map(stableStringify).join(",")}]`
    : typeof value === "object" && value !== null
      ? `{${Object.keys(value)
          .sort()
          .map((key) => `${JSON.stringify(key)}:${stableStringify((value as Record<string, unknown>)[key])}`)
          .join(",")}}`
      : JSON.stringify(value);

/** Identifies the rule configuration (enabled rules and their options) a result was computed with. */
const configKeyOf = (enabled: Readonly<Record<string, boolean>>, ruleOptions: unknown) =>
  `${Object.keys(enabled)
    .filter((id) => enabled[id])
    .sort()
    .join(",")}|${stableStringify(ruleOptions)}`;

/** Application-layer session state. Contains no proofreading logic: it only calls the engine. */
export function useProofreadingSession(registry: RuleRegistry = defaultRegistry) {
  const rules = registry.list();
  const [typedText, setText] = useState("");
  const [docx, setDocx] = useState<LoadedDocx | null>(null);
  const [docxLoading, setDocxLoading] = useState(false);
  const text = docx ? docx.document.text : typedText;
  const [enabled, setEnabled] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(rules.map((rule) => [rule.id, rule.enabledByDefault])),
  );
  const [ruleOptions, setRuleOptions] = useState<Record<string, Record<string, unknown>>>({});
  const [profileName, setProfileName] = useState("");
  /** Changes whenever the configuration is replaced as a whole (import, reset) so editors remount. */
  const [profileVersion, setProfileVersion] = useState(0);
  const [snapshot, setSnapshot] = useState<RunSnapshot | null>(null);
  const [review, setReview] = useState<Record<string, ReviewStatus>>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filters, setFilters] = useState<FindingFilters>(DEFAULT_FILTERS);
  const [notice, setNotice] = useState<SessionNotice | null>(null);

  function runOn(nextText: string): ProofreadingResult {
    const document = docx ? docx.document : createPlainTextDocument(nextText, { id: DEFAULT_DOCUMENT_ID });
    const enabledRuleIds = new Set(rules.filter((rule) => enabled[rule.id]).map((rule) => rule.id));
    const result = runProofreading({ document, rules, enabledRuleIds, ruleOptions: resolveRuleOptions(rules, ruleOptions) });
    const ids = new Set(result.issues.map((issue) => issue.id));
    setSnapshot({ text: nextText, enabledKey: configKeyOf(enabled, ruleOptions), result });
    setReview((current) => Object.fromEntries(Object.entries(current).filter(([id]) => ids.has(id))));
    setSelectedId((current) => (current && ids.has(current) ? current : null));
    return result;
  }

  function resetResults() {
    setSnapshot(null);
    setReview({});
    setSelectedId(null);
    setFilters(DEFAULT_FILTERS);
  }

  const textIsStale = snapshot !== null && snapshot.text !== text;
  const rulesChanged = snapshot !== null && snapshot.enabledKey !== configKeyOf(enabled, ruleOptions);
  const result = snapshot && !textIsStale ? snapshot.result : null;

  const reviewed: ReviewedIssue[] = useMemo(
    () => (result ? result.issues.map((issue) => ({ issue, status: review[issue.id] ?? "open" })) : []),
    [result, review],
  );
  const filtered = useMemo(() => filterReviewed(reviewed, filters), [reviewed, filters]);
  const counts = useMemo(() => countByStatus(reviewed), [reviewed]);
  const overlappingIds = useMemo(
    () => new Set((result?.overlaps ?? []).flatMap((o) => [o.firstId, o.secondId])),
    [result],
  );
  const selectedIssue = reviewed.find(({ issue }) => issue.id === selectedId)?.issue ?? null;

  return {
    rules,
    text,
    setText,
    isDocx: docx !== null,
    docx,
    docxLoading,
    enabled,
    ruleOptions,
    profileName,
    setProfileName,
    profileVersion,
    result,
    reviewed,
    filtered,
    counts,
    overlappingIds,
    filters,
    setFilters,
    selectedId,
    selectedIssue,
    notice,
    hasRun: snapshot !== null,
    textIsStale,
    rulesChanged,
    clearNotice: () => setNotice(null),

    run() {
      const outcome = runOn(text);
      setNotice(
        outcome.errors.length > 0
          ? { kind: "error", text: `חלק מהחוקים נכשלו ולא נבדקו: ${[...new Set(outcome.errors.map((e) => e.ruleId))].join(", ")}` }
          : { kind: "info", text: outcome.issues.length === 0 ? "לא נמצאו ממצאים." : `נמצאו ${outcome.issues.length} ממצאים.` },
      );
    },

    toggleRule(ruleId: string) {
      setEnabled((current) => ({ ...current, [ruleId]: !current[ruleId] }));
    },

    setCategoryEnabled(category: RuleCategory, value: boolean) {
      setEnabled((current) => ({
        ...current,
        ...Object.fromEntries(rules.filter((rule) => rule.category === category).map((rule) => [rule.id, value])),
      }));
    },

    /** Sets one option of a rule; `undefined` removes the override (the rule default applies again). */
    setRuleOption(ruleId: string, key: string, value: unknown) {
      setRuleOptions((current) => {
        const values = { ...(current[ruleId] ?? {}) };
        if (value === undefined) delete values[key];
        else values[key] = value;
        const next = { ...current };
        if (Object.keys(values).length > 0) next[ruleId] = values;
        else delete next[ruleId];
        return next;
      });
    },

    exportProfile(): RuleProfile {
      return buildProfile({ name: profileName, rules, enabled, ruleOptions });
    },

    importProfile(text: string): boolean {
      const parsed = parseProfile(text, rules);
      if (!parsed.ok) {
        setNotice({ kind: "error", text: profileFailureMessage(parsed.reason) });
        return false;
      }
      setEnabled(parsed.enabled);
      setRuleOptions(parsed.ruleOptions);
      setProfileName(parsed.name);
      setProfileVersion((version) => version + 1);
      setNotice({ kind: "success", text: `הפרופיל נטען.${profileWarningMessage(parsed.warnings)}` });
      return true;
    },

    resetProfile() {
      setEnabled(Object.fromEntries(rules.map((rule) => [rule.id, rule.enabledByDefault])));
      setRuleOptions({});
      setProfileName("");
      setProfileVersion((version) => version + 1);
      setNotice({ kind: "info", text: "הגדרות החוקים אופסו לברירת המחדל." });
    },

    select(id: string | null) {
      setSelectedId(id);
    },

    step(delta: 1 | -1) {
      if (filtered.length === 0) return;
      const index = filtered.findIndex(({ issue }) => issue.id === selectedId);
      const next = index === -1 ? (delta === 1 ? 0 : filtered.length - 1) : (index + delta + filtered.length) % filtered.length;
      setSelectedId(filtered[next]?.issue.id ?? null);
    },

    setStatus(id: string, status: ReviewStatus) {
      setReview((current) => ({ ...current, [id]: status }));
    },

    async loadDocx(file: File) {
      setDocxLoading(true);
      const loaded = await loadDocxFile(file);
      setDocxLoading(false);
      if (!loaded.ok) {
        setNotice({ kind: "error", text: loaded.message });
        return;
      }
      resetResults();
      setDocx(loaded);
      setNotice({ kind: "info", text: "הקובץ נטען. לחצו על ״בדיקה״ כדי לחפש ממצאים." });
    },

    clearDocx() {
      setDocx(null);
      resetResults();
      setNotice(null);
    },

    applyFix(id: string) {
      if (docx) return;
      const issue = result?.issues.find((candidate) => candidate.id === id);
      if (!issue?.autoFixable) return;
      const nextText = applyIssueFix(text, issue);
      setText(nextText);
      runOn(nextText);
      setNotice({ kind: "success", text: "התיקון הוחל והבדיקה הורצה מחדש." });
    },

    applyAllSafeFixes() {
      if (!result || docx) return;
      const candidates = reviewed.filter(({ status }) => status === "open" || status === "accepted").map(({ issue }) => issue);
      const outcome = applySafeFixes(text, candidates);
      if (outcome.appliedIds.length === 0) return;
      setText(outcome.text);
      runOn(outcome.text);
      setNotice({
        kind: "success",
        text:
          `הוחלו ${outcome.appliedIds.length} תיקונים.` +
          (outcome.skippedIds.length > 0 ? ` ${outcome.skippedIds.length} תיקונים מתנגשים דולגו; הרץ שוב כדי להחילם.` : ""),
      });
    },

    notify(next: SessionNotice) {
      setNotice(next);
    },
  };
}

export type ProofreadingSession = ReturnType<typeof useProofreadingSession>;
