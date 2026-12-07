import { createTermRule } from "../shared/terminology";

/**
 * HEB-CONS-003. Like HEB-CONS-001 for configured spelling variants (e.g. full and defective
 * spelling). The preferred form is the document profile chosen by the user; no variants configured:
 * no findings. Suggestion-only unless the `autoFix` option is on.
 */
export const cons003 = createTermRule({
  id: "HEB-CONS-003",
  name: "גרסאות איות מעורבות",
  description: "שימוש בכמה גרסאות איות של אותה מילה באותו מסמך (לפי קבוצות איות מוגדרות)",
  category: "consistency",
  defaultSeverity: "info",
  mode: "consistency",
  groupsLabel: "גרסאות איות: מועדף = חלופה, חלופה",
  groupsHelp: "שורה לכל מילה, למשל: מיידי = מידי",
  message: "גרסאות איות שונות לאותה מילה במסמך",
  explain: (preferred) => `במסמך נעשה שימוש בכמה גרסאות איות. הגרסה המועדפת: ״${preferred}״.`,
});
