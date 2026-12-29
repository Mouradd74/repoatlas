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
test("inspect a hub and switch layouts without losing the selection", async ({
  page,
}) => {
  await page.goto("http://127.0.0.1:4173");
  await page.getByRole("button", { name: "Insights" }).click();
  await page.locator(".rank").filter({ hasText: "data/db.ts" }).click();
  await expect(
    page.getByText("3 direct importers · 5 indirect only"),
  ).toBeVisible();
  await expect(page.getByText("No cycles in this snapshot.")).toBeVisible();
  const node = page.locator("svg g").first();
  const before = await node.getAttribute("transform");
  await page.getByRole("button", { name: "Folders" }).click();
  await expect(node).not.toHaveAttribute("transform", before!);
  await expect(page.getByText("Potential impact · 8")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("button", { name: "Zoom in" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
});
