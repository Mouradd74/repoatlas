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
        source: explain ? "cache" : "local",
        model: explain ? "test/model" : undefined,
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
  await expect(page.locator(".origin")).toContainText("Cached AI · test/model");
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
test("hierarchy and infrastructure share file selection", async ({ page }) => {
  await page.goto("http://127.0.0.1:4173");
  await page.getByRole("button", { name: "Hierarchy" }).click();
  await page
    .locator(".architecture")
    .getByRole("button", { name: "data/db.ts" })
    .click();
  await page.getByRole("button", { name: "Infrastructure" }).click();
  await expect(
    page.locator(".infra").getByRole("button", { name: "data/db.ts" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("GET /orders")).toBeVisible();
});
test("Ask sends one question with follow-up context without previewing first", async ({
  page,
}) => {
  const graph = {
    files: ["src/a.ts"],
    name: "test/app",
    sha: "abc",
    edges: [],
    omitted: 0,
  };
  await page.route("**/api/map", (route) =>
    route.fulfill({ json: { graph, id: "demo-session", ai: true } }),
  );
  const history: string[] = [];
  await page.route("**/api/search", (route) => {
    const { previous, explain } = route.request().postDataJSON();
    expect(explain).toBe(true);
    history.push(previous);
    return route.fulfill({
      json: {
        matches: [
          {
            path: "src/a.ts",
            start: 1,
            end: 2,
            text: "export const ready=true",
          },
        ],
        claims: [{ text: "It sets ready.", references: [1] }],
      },
    });
  });
  await page.goto("http://127.0.0.1:4173");
  await page.getByRole("button", { name: /Analyze/ }).click();
  await expect(page.getByText("test/app")).toBeVisible();
  for (const question of ["What does this code do?", "Why does it do that?"]) {
    const input = page.getByLabel("Search source");
    await input.fill(question);
    await input.press("Enter");
    await expect(page.locator(".claims")).toContainText("It sets ready.");
  }
  expect(history).toEqual(["", "What does this code do? It sets ready."]);
});
test("ML path filter surfaces Python, artifacts and local evidence", async ({
  page,
}) => {
  const files = ["app.ts", "ml/models/net.py"];
  const graph = {
    files,
    name: "mixed/app",
    sha: "abc",
    edges: [],
    omitted: 0,
    inventory: [
      ...files.map((path) => ({
        path,
        status: "indexed",
        kind: path.endsWith(".py") ? "Python" : "TypeScript",
      })),
      { path: "ml/net.pt", kind: "Model artifact", status: "metadata" },
    ],
    resources: [{ kind: "ML", file: files[1], line: 1, label: "torch" }],
  };
  await page.route("**/api/map", (route) =>
    route.fulfill({ json: { graph, id: "scan", ai: false } }),
  );
  await page.goto("http://127.0.0.1:4173");
  await page.getByRole("button", { name: /Analyze/ }).click();
  await expect(page.getByText("mixed/app")).toBeVisible();
  await page.getByLabel("Filter files").fill("ml");
  await expect(page.locator("nav").getByText("net.py")).toBeVisible();
  await expect(page.locator("nav .unindexed")).toContainText("net.pt");
  await page.getByRole("button", { name: "Where is ML implemented?" }).click();
  await expect(page.locator(".claims")).toContainText("PyTorch");
});

test("queued jobs progress to an indexed workspace", async ({ page }) => {
  const graph = {
    files: ["api.py"],
    name: "sample/async",
    sha: "123",
    edges: [],
    omitted: 0,
  };
  let polls = 0;
  await page.route("**/api/map", (route) =>
    route.fulfill({ status: 202, json: { id: "xyz", state: "queued" } }),
  );
  await page.route("**/api/jobs/xyz", (route) => {
    polls++;
    return polls === 1
      ? route.fulfill({ status: 202, json: { id: "xyz", state: "running" } })
      : route.fulfill({
          json: { id: "xyz", state: "ready", graph, ai: false },
        });
  });
  await page.goto("http://127.0.0.1:4173");
  await page.getByRole("button", { name: /Analyze/ }).click();
  await expect(page.getByText("Queued…")).toBeVisible();
  await expect(page.getByText("Indexing…")).toBeVisible();
  await expect(page.getByText("sample/async")).toBeVisible();
});
test("file finder and focus mode keep the chosen module visible", async ({
  page,
}) => {
  await page.goto("http://127.0.0.1:4173");
  await expect(page.locator(".jump")).toBeVisible();
  await page.keyboard.press("Control+k");
  await page.getByLabel("Find a file").fill("data/db.ts");
  await page.getByLabel("Find a file").press("Enter");
  await expect(page.locator(".inspector strong")).toHaveText("data/db.ts");
  await page.getByRole("button", { name: "Direct links only" }).click();
  await expect(page.locator(".canvas svg > g")).toHaveCount(7);
  await page.getByRole("button", { name: "Focus diagram" }).click();
  await expect(page.locator(".rail")).toBeHidden();
  await page.getByRole("button", { name: "Focus diagram" }).click();
  await expect(page.locator(".rail")).toBeVisible();
});
