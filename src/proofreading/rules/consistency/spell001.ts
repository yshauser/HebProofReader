import { createTermRule } from "../shared/terminology";

/**
 * HEB-SPELL-001 (known misspellings). Reports every occurrence of a configured misspelling. This is
 * a list lookup, not a spell checker: no dictionary or morphology is shipped, and with no entries
 * configured nothing is reported. The allowlist suppresses individual words.
 */
export const spell001 = createTermRule({
  id: "HEB-SPELL-001",
  name: "איות שגוי מוכר",
  description: "שגיאות איות מוכרות מתוך רשימה שהוגדרה (אין בדיקת איות כללית)",
  category: "spelling",
  defaultSeverity: "warning",
  mode: "always",
  groupsLabel: "איות נכון = שגיאה, שגיאה",
  groupsHelp: "שורה לכל מילה, למשל: אולי = אולאי, אוליי",
  message: "איות שגוי מוכר",
  explain: (preferred) => `האיות המקובל: ״${preferred}״.`,
});
