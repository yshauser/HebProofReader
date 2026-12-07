import { useId, useState } from "react";
import type { ProofreadingRule, RuleOptionDescriptor, TerminologyGroup } from "../../domain/proofreading";
import { formatTermGroups, formatWordList, parseTermGroups, parseWordList } from "../../proofreading/options";
import type { LineIssue } from "../../proofreading/options";

export type RuleOptionValues = Readonly<Record<string, unknown>>;

interface RuleOptionsProps {
  rule: ProofreadingRule;
  /** Overrides only; options that are absent use the descriptor default. */
  values: RuleOptionValues;
  onChange: (ruleId: string, key: string, value: unknown) => void;
}

interface FieldProps<T extends RuleOptionDescriptor> {
  ruleId: string;
  descriptor: T;
  value: unknown;
  onChange: (value: unknown) => void;
}

const ISSUE_TEXT: Record<LineIssue["reason"], string> = {
  "missing-separator": "חסר הסימן =",
  "missing-preferred": "חסר ניסוח מועדף",
  "missing-variants": "חסרות חלופות",
  "invalid-term": "ניסוח לא תקין",
  "too-many-variants": "יותר מדי חלופות",
  "too-many-groups": "יותר מדי שורות",
};

function Help({ id, text }: { id: string; text: string | undefined }) {
  return text ? (
    <small id={id} className="hint">
      {text}
    </small>
  ) : null;
}

function BooleanField({ ruleId, descriptor, value, onChange }: FieldProps<Extract<RuleOptionDescriptor, { kind: "boolean" }>>) {
  return (
    <label className="rule-option">
      <input
        type="checkbox"
        checked={typeof value === "boolean" ? value : descriptor.default}
        onChange={(event) => onChange(event.target.checked === descriptor.default ? undefined : event.target.checked)}
        aria-label={`${ruleId}: ${descriptor.label}`}
      />{" "}
      {descriptor.label}
    </label>
  );
}

function IntegerField({ ruleId, descriptor, value, onChange }: FieldProps<Extract<RuleOptionDescriptor, { kind: "integer" }>>) {
  const id = useId();
  const current = typeof value === "number" ? value : descriptor.default;
  const [draft, setDraft] = useState(String(current));
  const parsed = Number(draft);
  const valid = draft.trim() !== "" && Number.isInteger(parsed) && parsed >= descriptor.min && parsed <= descriptor.max;
  return (
    <div className="rule-option">
      <label htmlFor={id}>{descriptor.label}</label>{" "}
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={descriptor.min}
        max={descriptor.max}
        value={draft}
        aria-invalid={!valid}
        aria-label={`${ruleId}: ${descriptor.label}`}
        onChange={(event) => {
          setDraft(event.target.value);
          const next = Number(event.target.value);
          if (event.target.value.trim() !== "" && Number.isInteger(next) && next >= descriptor.min && next <= descriptor.max) {
            onChange(next === descriptor.default ? undefined : next);
          }
        }}
        onBlur={() => !valid && setDraft(String(current))}
      />
      {!valid ? (
        <small role="alert" className="field-error">
          ערך בין {descriptor.min} ל-{descriptor.max}
        </small>
      ) : null}
    </div>
  );
}

function TermGroupsField({ ruleId, descriptor, value, onChange }: FieldProps<Extract<RuleOptionDescriptor, { kind: "term-groups" }>>) {
  const id = useId();
  const helpId = `${id}-help`;
  const initial = Array.isArray(value) ? (value as TerminologyGroup[]) : descriptor.default;
  const [draft, setDraft] = useState(() => formatTermGroups(initial));
  const [issues, setIssues] = useState<LineIssue[]>([]);
  return (
    <div className="rule-option">
      <label htmlFor={id}>{descriptor.label}</label>
      <Help id={helpId} text={descriptor.help} />
      <textarea
        id={id}
        className="rule-option__text"
        rows={4}
        dir="rtl"
        lang="he"
        spellCheck={false}
        value={draft}
        aria-label={`${ruleId}: ${descriptor.label}`}
        aria-describedby={descriptor.help ? helpId : undefined}
        onChange={(event) => {
          setDraft(event.target.value);
          const parsed = parseTermGroups(event.target.value);
          setIssues(parsed.issues);
          onChange(parsed.groups.length === 0 ? undefined : parsed.groups);
        }}
      />
      {issues.length > 0 ? (
        <small role="alert" className="field-error">
          שורות שהוזנחו: {issues.map((issue) => `${issue.line} (${ISSUE_TEXT[issue.reason]})`).join(", ")}
        </small>
      ) : null}
    </div>
  );
}

function WordListField({ ruleId, descriptor, value, onChange }: FieldProps<Extract<RuleOptionDescriptor, { kind: "word-list" }>>) {
  const id = useId();
  const initial = Array.isArray(value) ? (value as string[]) : descriptor.default;
  const [draft, setDraft] = useState(() => formatWordList(initial));
  return (
    <div className="rule-option">
      <label htmlFor={id}>{descriptor.label}</label>
      <textarea
        id={id}
        className="rule-option__text"
        rows={3}
        dir="rtl"
        lang="he"
        spellCheck={false}
        value={draft}
        aria-label={`${ruleId}: ${descriptor.label}`}
        onChange={(event) => {
          setDraft(event.target.value);
          const words = parseWordList(event.target.value);
          onChange(words.length === 0 ? undefined : words);
        }}
      />
    </div>
  );
}

function Field({ ruleId, descriptor, value, onChange }: FieldProps<RuleOptionDescriptor>) {
  switch (descriptor.kind) {
    case "boolean":
      return <BooleanField ruleId={ruleId} descriptor={descriptor} value={value} onChange={onChange} />;
    case "integer":
      return <IntegerField ruleId={ruleId} descriptor={descriptor} value={value} onChange={onChange} />;
    case "term-groups":
      return <TermGroupsField ruleId={ruleId} descriptor={descriptor} value={value} onChange={onChange} />;
    case "word-list":
      return <WordListField ruleId={ruleId} descriptor={descriptor} value={value} onChange={onChange} />;
  }
}

/** Editors for the options a rule declares. Contains no proofreading logic. */
export function RuleOptions({ rule, values, onChange }: RuleOptionsProps) {
  if (!rule.options || rule.options.length === 0) return null;
  return (
    <details className="rule-options">
      <summary>אפשרויות החוק {rule.id}</summary>
      {rule.options.map((descriptor) => (
        <Field
          key={descriptor.key}
          ruleId={rule.id}
          descriptor={descriptor}
          value={values[descriptor.key]}
          onChange={(value) => onChange(rule.id, descriptor.key, value)}
        />
      ))}
    </details>
  );
}
