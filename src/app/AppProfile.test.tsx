import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { initialRules } from "../proofreading/rules";
import { parseProfile, PROFILE_KIND } from "../features/rule-profile/profile";
import { App } from "./App";

const user = () => userEvent.setup({ applyAccept: false });

async function enterText(text: string) {
  await userEvent.click(screen.getByRole("textbox", { name: "טקסט לבדיקה" }));
  await userEvent.paste(text);
}

async function run() {
  await userEvent.click(screen.getByRole("button", { name: "בדיקה" }));
}

async function fillOption(label: string, value: string) {
  const field = screen.getByRole("textbox", { name: label });
  await userEvent.click(field);
  await userEvent.paste(value);
}

const findings = () => screen.queryAllByTestId("finding");
const ruleIds = () => findings().map((f) => f.getAttribute("data-rule-id"));
const TERM_LABEL = "HEB-TERM-001: מילון ארגוני: מועדף = חלופה, חלופה";

describe("rule options and profiles in the App", () => {
  let created: Blob[];
  let downloads: string[];

  beforeEach(() => {
    created = [];
    downloads = [];
    URL.createObjectURL = vi.fn((blob: Blob) => {
      created.push(blob);
      return "blob:test";
    });
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    });
  });

  afterEach(() => vi.restoreAllMocks());

  it("shows option editors only for rules that declare options", () => {
    render(<App />);
    const withOptions = initialRules.filter((r) => r.options?.length).length;
    expect(screen.getAllByText(/^אפשרויות החוק /)).toHaveLength(withOptions);
  });

  it("applies a boolean option (allow leading indentation) on the next run", async () => {
    render(<App />);
    await enterText("  שלום");
    await run();
    expect(ruleIds()).toEqual(["HEB-SPACE-001"]);
    await userEvent.click(screen.getByRole("checkbox", { name: "HEB-SPACE-001: לאפשר הזחה בתחילת שורה" }));
    expect(screen.getByText("הגדרות החוקים השתנו מאז הבדיקה האחרונה. הריצו בדיקה מחדש.")).toBeInTheDocument();
    await run();
    expect(findings()).toHaveLength(0);
  });

  it("applies an integer option and rejects out-of-range input without changing the setting", async () => {
    render(<App />);
    await enterText("מה???");
    await run();
    expect(ruleIds()).toEqual(["HEB-PUNC-002"]);

    const input = screen.getByRole("spinbutton", { name: "HEB-PUNC-002: מספר מותר של סימני שאלה רצופים" });
    await userEvent.clear(input);
    await userEvent.type(input, "0");
    expect(within(input.closest(".rule-option") as HTMLElement).getByRole("alert")).toHaveTextContent("ערך בין 1 ל-20");
    await run();
    expect(ruleIds()).toEqual(["HEB-PUNC-002"]);

    await userEvent.clear(input);
    await userEvent.type(input, "3");
    await run();
    expect(findings()).toHaveLength(0);
  });

  it("configures an organization dictionary and reports non-preferred terms with exact ranges", async () => {
    render(<App />);
    await enterText("הצרכן קיבל קליינט");
    await run();
    expect(findings()).toHaveLength(0);

    await fillOption(TERM_LABEL, "לקוח = צרכן, קליינט");
    await userEvent.click(screen.getByRole("checkbox", { name: "HEB-TERM-001: התאמה גם עם אותיות שימוש (ו, ה, ב, כ, ל, מ, ש)" }));
    await run();

    expect(ruleIds()).toEqual(["HEB-TERM-001", "HEB-TERM-001"]);
    await userEvent.click(within(findings()[0] as HTMLElement).getByRole("button", { name: /HEB-TERM-001/ }));
    expect(screen.getByTestId("highlight").textContent).toBe("צרכן");
    expect(findings()[0]).toHaveTextContent("לקוח");
  });

  it("reports ignored lines of a terminology list while keeping the valid ones", async () => {
    render(<App />);
    await enterText("צרכן");
    await fillOption(TERM_LABEL, "אין מפריד\nלקוח = צרכן");
    expect(screen.getByRole("alert")).toHaveTextContent("שורות שהוזנחו: 1 (חסר הסימן =)");
    await run();
    expect(ruleIds()).toEqual(["HEB-TERM-001"]);
  });

  it("exports the profile as a JSON file with the current settings and no document text", async () => {
    render(<App />);
    await enterText("טקסט סודי מאוד");
    await fillOption(TERM_LABEL, "לקוח = צרכן");
    await userEvent.click(screen.getByRole("checkbox", { name: "HEB-SPACE-005 חסר רווח אחרי סימן סיום" }));
    await userEvent.type(screen.getByRole("textbox", { name: "שם הפרופיל" }), "ארגון א");
    await userEvent.click(screen.getByRole("button", { name: "ייצוא פרופיל" }));

    expect(downloads).toEqual(["rule-profile.json"]);
    const text = (await created[0]?.text()) ?? "";
    expect(text).not.toContain("סודי");
    const parsed = parseProfile(text, initialRules);
    if (!parsed.ok) throw new Error(parsed.reason);
    expect(parsed.name).toBe("ארגון א");
    expect(parsed.enabled["HEB-SPACE-005"]).toBe(false);
    expect(parsed.ruleOptions).toEqual({ "HEB-TERM-001": { groups: [{ preferred: "לקוח", variants: ["צרכן"] }] } });
  });

  it("imports a profile: rules, options, name and editors are updated, and the results are marked outdated", async () => {
    render(<App />);
    await enterText("צרכן  קיבל");
    await run();
    expect(ruleIds()).toEqual(["HEB-SPACE-001"]);

    const profile = {
      kind: PROFILE_KIND,
      schemaVersion: 1,
      name: "פרופיל מיובא",
      enabledRules: { "HEB-SPACE-001": false },
      ruleOptions: { "HEB-TERM-001": { groups: [{ preferred: "לקוח", variants: ["צרכן"] }] }, "HEB-FUTURE-001": { x: 1 } },
    };
    await user().upload(screen.getByLabelText("ייבוא פרופיל"), new File([JSON.stringify(profile)], "p.json", { type: "application/json" }));

    expect(await screen.findByTestId("notice")).toHaveTextContent("הפרופיל נטען. חוקים לא מוכרים הוזנחו: HEB-FUTURE-001.");
    expect(screen.getByRole("textbox", { name: "שם הפרופיל" })).toHaveValue("פרופיל מיובא");
    expect(screen.getByRole("textbox", { name: TERM_LABEL })).toHaveValue("לקוח = צרכן");
    expect(screen.getByRole("checkbox", { name: "HEB-SPACE-001 רווחים רצופים" })).not.toBeChecked();

    await run();
    expect(ruleIds()).toEqual(["HEB-TERM-001"]);
  });

  it.each([
    ["not JSON", "{oops", "קובץ הפרופיל אינו JSON תקין."],
    ["another kind of JSON", JSON.stringify({ hello: 1 }), "קובץ הפרופיל אינו בפורמט פרופיל חוקים של המגיה."],
    ["a future version", JSON.stringify({ kind: PROFILE_KIND, schemaVersion: 9 }), "גרסת קובץ הפרופיל אינה נתמכת."],
  ])("rejects %s with a Hebrew message and keeps the current settings", async (_name, content, message) => {
    render(<App />);
    await fillOption(TERM_LABEL, "לקוח = צרכן");
    await user().upload(screen.getByLabelText("ייבוא פרופיל"), new File([content], "p.json", { type: "application/json" }));
    expect(await screen.findByTestId("notice")).toHaveTextContent(message);
    expect(screen.getByRole("textbox", { name: TERM_LABEL })).toHaveValue("לקוח = צרכן");
  });

  it("resets rules and options to the defaults", async () => {
    render(<App />);
    await fillOption(TERM_LABEL, "לקוח = צרכן");
    await userEvent.click(screen.getByRole("checkbox", { name: "HEB-SPACE-005 חסר רווח אחרי סימן סיום" }));
    await userEvent.click(screen.getByRole("button", { name: "איפוס לברירת מחדל" }));
    await waitFor(() => expect(screen.getByRole("textbox", { name: TERM_LABEL })).toHaveValue(""));
    expect(screen.getByRole("checkbox", { name: "HEB-SPACE-005 חסר רווח אחרי סימן סיום" })).toBeChecked();
    expect(screen.getByText(/17\/17 פעילים/)).toBeInTheDocument();
  });

  it("does not persist anything in the browser", async () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    render(<App />);
    await fillOption(TERM_LABEL, "לקוח = צרכן");
    expect(setItem).not.toHaveBeenCalled();
  });
});
