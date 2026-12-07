import { createTermRule } from "../shared/terminology";

/**
 * HEB-CONS-001. For each configured terminology group, reports every non-preferred form when the
 * document uses two or more different forms of that group. A single consistently used non-preferred
 * form is not reported (see HEB-TERM-001). No groups configured: no findings. Suggestion-only unless
 * the `autoFix` option is on.
 */
export const cons001 = createTermRule({
  id: "HEB-CONS-001",
  name: "אי־עקביות במינוח",
  description: "שימוש במספר ניסוחים לאותו מונח באותו מסמך (לפי קבוצות מינוח מוגדרות)",
  category: "consistency",
  defaultSeverity: "warning",
  mode: "consistency",
  groupsLabel: "קבוצות מינוח: מועדף = חלופה, חלופה",
  groupsHelp: "שורה לכל קבוצה, למשל: דוא״ל = מייל, אימייל, e-mail",
  message: "ניסוחים שונים לאותו מונח במסמך",
  explain: (preferred) => `במסמך נעשה שימוש בכמה ניסוחים לאותו מונח. הניסוח המועדף: ״${preferred}״.`,
});
