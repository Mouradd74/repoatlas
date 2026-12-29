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
test("source sharing needs a separate click and citations open pinned lines", async ({
  page,
}) => {
  const graph = {
    files: ["src/a.ts"],
    name: "test/app",
    sha: "abc",
    edges: [],
    omitted: 0,
  };
  const matches = [
    { path: "src/a.ts", start: 2, end: 4, text: "function resolve() {}" },
  ];
  const requests: boolean[] = [];
  await page.route("**/api/map", (route) =>
    route.fulfill({ json: { graph, id: "test", ai: true } }),
  );
  await page.route("**/api/search", (route) => {
    const { explain } = route.request().postDataJSON();
    requests.push(explain);
    return route.fulfill({
      json: {
        matches,
        claims: explain
          ? [{ text: "A resolver.", references: [1] }]
          : undefined,
      },
    });
  });
  await page.goto("http://127.0.0.1:4173");
  await page.getByRole("button", { name: /Analyze/ }).click();
  await expect(page.getByText("test/app")).toBeVisible();
  await page.getByLabel("Search source").fill("resolver");
  await page.getByRole("button", { name: "Search code" }).click();
  await expect(page.locator("code")).toHaveText(matches[0].text);
  expect(requests).toEqual([false]);
  await page.getByRole("button", { name: "Explain with OpenRouter" }).click();
  await expect(page.locator(".claims a")).toHaveAttribute(
    "href",
    "https://github.com/test/app/blob/abc/src/a.ts#L2-L4",
  );
  expect(requests).toEqual([false, true]);
  await page.getByLabel("Search source").fill("a different question");
  await expect(page.locator(".claims")).toHaveCount(0);
});
test("Enter answers the ranking question without a provider request", async ({
  page,
}) => {
  await page.goto("http://127.0.0.1:4173");
  const input = page.getByLabel("Search source");
  await input.fill("what is the most imported file");
  await input.press("Enter");
  await expect(page.locator(".claims")).toContainText("direct");
});
