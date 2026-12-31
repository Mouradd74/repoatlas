import assert from "node:assert/strict";
import { test } from "node:test";
import { reportImpact } from "../src/graphDiff";
import { impactMarkdown } from "../src/impactMarkdown";

test("summarizes scan coverage and quotes test paths in Markdown", () => {
  const base = {
    name: "example/project",
    sha: "a",
    files: [],
    edges: [],
    omitted: 0,
  };
  const head = { ...base, sha: "b", files: ["tests/k`y.test.ts"], omitted: 2 };
  const summary = impactMarkdown(
    "https://github.com/example/project/pull/1",
    reportImpact(base, head, []),
  );
  assert.match(summary, /0 at the base, 2 at the head/);
  assert.ok(
    summary.includes("`` tests/k`y.test.ts `` · changed in this comparison"),
  );
});
