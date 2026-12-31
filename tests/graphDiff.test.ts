import assert from "node:assert/strict";
import { test } from "node:test";
import type { Graph } from "../src/graph";
import { compareGraphs } from "../src/graphDiff";

const base: Graph = {
  name: "example/project",
  sha: "before",
  omitted: 0,
  files: ["app.ts", "common.ts", "old.ts"],
  edges: [
    { from: "app.ts", to: "common.ts", line: 1 },
    { from: "app.ts", to: "old.ts", line: 2 },
  ],
};

test("reports topology changes and ignores moved import lines", () => {
  const diff = compareGraphs(base, {
    ...base,
    sha: "after",
    omitted: 1,
    files: ["app.ts", "common.ts", "new.ts"],
    edges: [
      { from: "app.ts", to: "common.ts", line: 10 },
      { from: "app.ts", to: "new.ts", line: 11 },
    ],
  });
  assert.deepEqual(diff.files, { added: ["new.ts"], removed: ["old.ts"] });
  assert.deepEqual(diff.dependencies, {
    added: [{ from: "app.ts", to: "new.ts" }],
    removed: [{ from: "app.ts", to: "old.ts" }],
  });
  assert.deepEqual(diff.omitted, { base: 0, head: 1 });
});

test("requires snapshots from the same repository", () => {
  assert.throws(() => compareGraphs(base, { ...base, name: "other/project" }));
});
