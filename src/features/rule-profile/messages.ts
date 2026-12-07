import type { ProfileParseFailure, ProfileWarnings } from "./profile";

const FAILURES: Record<ProfileParseFailure, string> = {
  "too-large": "קובץ הפרופיל גדול מדי.",
  "invalid-json": "קובץ הפרופיל אינו JSON תקין.",
  "invalid-format": "קובץ הפרופיל אינו בפורמט פרופיל חוקים של המגיה.",
  "unsupported-version": "גרסת קובץ הפרופיל אינה נתמכת.",
};

export const profileFailureMessage = (reason: ProfileParseFailure): string => FAILURES[reason];

/** Sentence appended to the success notice when parts of the file were ignored; empty when nothing was. */
export function profileWarningMessage({ unknownRules, droppedOptions }: ProfileWarnings): string {
  const parts: string[] = [];
  if (unknownRules.length > 0) parts.push(`חוקים לא מוכרים הוזנחו: ${unknownRules.slice(0, 5).join(", ")}${unknownRules.length > 5 ? "…" : ""}`);
  if (droppedOptions > 0) parts.push(`${droppedOptions} ערכי אפשרויות לא תקינים הוזנחו`);
  return parts.length > 0 ? ` ${parts.join("; ")}.` : "";
}
