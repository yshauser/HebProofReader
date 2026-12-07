import type { DocumentModel, SourceLocation, TextRange } from "../document/types";

export type RuleCategory =
  | "spacing"
  | "punctuation"
  | "typography"
  | "spelling"
  | "grammar"
  | "style"
  | "consistency";

export type IssueSeverity = "info" | "warning" | "error";

export interface TextEdit {
  range: TextRange;
  replacement: string;
}

/** A preferred term and the alternative forms that should be replaced by it (or reported as inconsistent). */
export interface TerminologyGroup {
  preferred: string;
  variants: readonly string[];
}

interface RuleOptionBase {
  key: string;
  /** Hebrew label for the settings UI. */
  label: string;
  help?: string;
}

/**
 * Describes one user-configurable rule option. Descriptors drive the settings UI, import validation
 * of rule profiles and the defaults; rules still validate their own options at run time.
 */
export type RuleOptionDescriptor =
  | (RuleOptionBase & { kind: "boolean"; default: boolean })
  | (RuleOptionBase & { kind: "integer"; default: number; min: number; max: number })
  | (RuleOptionBase & { kind: "term-groups"; default: readonly TerminologyGroup[] })
  | (RuleOptionBase & { kind: "word-list"; default: readonly string[] });

export interface RuleContext {
  document: DocumentModel;
  text: string;
  options: Readonly<Record<string, unknown>>;
  signal?: AbortSignal;
}

export interface ProofreadingRule {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly category: RuleCategory;
  readonly defaultSeverity: IssueSeverity;
  readonly enabledByDefault: boolean;
  /** Configurable options, if any. Defaults must equal the rule's own defaults. */
  readonly options?: readonly RuleOptionDescriptor[];

  check(context: RuleContext): readonly ProofreadingIssue[];
}

export interface ProofreadingIssue {
  id: string;
  ruleId: string;
  category: RuleCategory;
  severity: IssueSeverity;

  message: string;
  explanation?: string;

  /** Half-open UTF-16 range [start, end). Zero-length means insertion point. */
  range: TextRange;
  sourceLocation: SourceLocation;

  originalText: string;
  contextBefore: string;
  contextAfter: string;

  suggestion?: string;
  fix?: TextEdit;
  autoFixable: boolean;
  confidence: 1;

  tags?: readonly string[];
}

export interface RuleExecutionError {
  ruleId: string;
  kind: "exception" | "invalid-issue";
  /** Never contains document text. */
  message: string;
}

export interface IssueOverlap {
  firstId: string;
  secondId: string;
}

export interface ProofreadingResult {
  documentId: string;
  issues: readonly ProofreadingIssue[];
  overlaps: readonly IssueOverlap[];
  errors: readonly RuleExecutionError[];
  executedRuleIds: readonly string[];
}
