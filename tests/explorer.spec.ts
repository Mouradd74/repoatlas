import { test, expect } from "@playwright/test";
test.use({
  viewport: { width: 1440, height: 900 },
  launchOptions: { channel: process.env.CI ? "chromium" : "chrome" },
});
test("select a module, trace its callers and filter the list", async ({
  page,
}) => {
  await page.goto("http://127.0.0.1:4173");
  await page.locator("nav").getByText("data/db.ts").click();
  await expect(page.getByText("Potential impact · 8")).toBeVisible();
  if (process.env.SCREENSHOT)
    await page.screenshot({ path: "docs/explorer.png" });
  await page.getByLabel("Filter files").fill("auth");
  await expect(page.locator("nav button")).toHaveCount(1);
  await page.locator("nav button").click();
  await expect(page.getByText("Imports · 2")).toBeVisible();
});
