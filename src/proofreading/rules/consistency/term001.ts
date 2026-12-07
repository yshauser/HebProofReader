import { createTermRule } from "../shared/terminology";

/**
 * HEB-TERM-001 (organization terminology). Reports every occurrence of a configured non-preferred
 * term, even when used consistently. No entries configured: no findings. The allowlist suppresses
 * individual words. Suggestion-only unless the `autoFix` option is on.
 */
export const term001 = createTermRule({
  id: "HEB-TERM-001",
  name: "מונח שאינו במינוח הארגוני",
  description: "שימוש בניסוח שאינו המועדף לפי המילון הארגוני",
  category: "style",
  defaultSeverity: "warning",
  mode: "always",
  groupsLabel: "מילון ארגוני: מועדף = חלופה, חלופה",
  groupsHelp: "שורה לכל מונח, למשל: לקוח = קליינט, צרכן",
  message: "מונח שאינו תואם את המינוח הארגוני",
  explain: (preferred) => `לפי המילון הארגוני יש להשתמש ב״${preferred}״.`,
});
