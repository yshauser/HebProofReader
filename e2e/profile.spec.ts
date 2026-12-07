import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const TERM_LABEL = "HEB-TERM-001: מילון ארגוני: מועדף = חלופה, חלופה";

test("organization dictionary: configure, run, export the profile, import it in a fresh session", async ({ page, browser }) => {
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  await page.goto("/");

  await page.getByRole("textbox", { name: "טקסט לבדיקה" }).fill("הלקוח שילם. צרכן אחר קיבל מוצר.");
  await page.getByText("הגדרות חוקים (", { exact: false }).click();
  await page.getByText("אפשרויות החוק HEB-TERM-001").click();
  await page.getByRole("textbox", { name: TERM_LABEL }).fill("לקוח = צרכן, קליינט");
  await page.getByRole("button", { name: "בדיקה" }).click();

  const findings = page.getByTestId("finding");
  await expect(findings).toHaveCount(1);
  await expect(findings.first()).toContainText("HEB-TERM-001");
  await findings.first().getByRole("button", { name: /HEB-TERM-001/ }).click();
  await expect(page.getByTestId("highlight")).toHaveText("צרכן");

  await page.getByText("פרופיל חוקים (ייבוא וייצוא)").click();
  await page.getByRole("textbox", { name: "שם הפרופיל" }).fill("ארגון לדוגמה");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "ייצוא פרופיל" }).click()]);
  expect(download.suggestedFilename()).toBe("rule-profile.json");
  const path = await download.path();
  const profile = JSON.parse(await readFile(path, "utf8"));
  expect(profile).toMatchObject({
    kind: "heb-proofreader-rule-profile",
    name: "ארגון לדוגמה",
    ruleOptions: { "HEB-TERM-001": { groups: [{ preferred: "לקוח", variants: ["צרכן", "קליינט"] }] } },
  });
  expect(JSON.stringify(profile)).not.toContain("שילם");

  const context = await browser.newContext();
  const fresh = await context.newPage();
  await fresh.goto("/");
  await fresh.getByText("פרופיל חוקים (ייבוא וייצוא)").click();
  await fresh.getByLabel("ייבוא פרופיל").setInputFiles(path);
  await expect(fresh.getByTestId("notice")).toHaveText("הפרופיל נטען.");
  await fresh.getByRole("textbox", { name: "טקסט לבדיקה" }).fill("צרכן, קליינט");
  await fresh.getByRole("button", { name: "בדיקה" }).click();
  await expect(fresh.getByTestId("finding")).toHaveCount(2);
  await context.close();

  const origin = new URL(page.url()).origin;
  expect(requests.filter((url) => !url.startsWith(origin) && !url.startsWith("blob:") && !url.startsWith("data:"))).toEqual([]);
});
