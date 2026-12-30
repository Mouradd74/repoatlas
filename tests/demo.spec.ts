import { test, expect } from "@playwright/test";
for (const width of [390, 1440]) {
  test(
    "Static snapshot never contacts an API at " + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const blocked: string[] = [];
      page.on("request", (r) => {
        if (
          !r.url().startsWith("http://127.0.0.1:4189/") ||
          r.url().includes("/api/")
        )
          blocked.push(r.resourceType());
      });
      page.on("pageerror", () => blocked.push("page error"));
      await page.goto("/#scan=" + "a".repeat(32));
      await expect(
        page.locator("meta[http-equiv=Content-Security-Policy]"),
      ).toHaveAttribute("content", /connect-src 'none'/);
      await page
        .getByRole("button", { name: "Where is predict_mastery?" })
        .press("Enter");
      await expect(page.locator(".claims")).toContainText("ml/api/main.py");
      await page
        .getByRole("button", { name: "RepoAtlas", exact: true })
        .click();
      await page.getByRole("button", { name: "Where is graphFact?" }).click();
      await expect(page.locator(".claims")).toContainText("src/questions.ts");
      await page.getByRole("button", { name: "Insights" }).click();
      await expect(page.getByText("Operations", { exact: true })).toHaveCount(
        0,
      );
      await expect(page.getByText("104 of 110 top-four hits")).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBeTruthy();
      expect(blocked).toEqual([]);
    },
  );
}
