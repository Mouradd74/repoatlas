import { test } from "node:test";
import assert from "node:assert/strict";
import { sample } from "../src/sample";
import { hierarchy } from "../src/hierarchy";
import type { Resource } from "../src/graph";
import { analyze } from "../server/analyze";
test("depth groups cycles together and respects shared dependencies and isolated files", () => {
  const edges = ["ab", "bc", "cb", "cd", "ad"].map(([from, to]) => ({
    from,
    to,
    line: 1,
  }));
  assert.deepEqual(hierarchy({ ...sample, files: [..."abcde"], edges }), [
    ["a", "e"],
    ["b", "c"],
    ["d"],
  ]);
});
test("service references retain line numbers, omit URL secrets and ignore comments", () => {
  const resources: Resource[] = [];
  analyze(
    new Map([
      [
        "server.ts",
        [
          "import db from 'pg'",
          "app.get('/api',handler)",
          "fetch('https://example.org/path?private=1')",
          "// fetch('https://invalid.test')",
        ].join("\n"),
      ],
    ]),
    resources,
  );
  assert.deepEqual(
    resources.map((r) => [r.kind, r.label, r.line]),
    [
      ["Database", "pg", 1],
      ["Route", "GET /api", 2],
      ["HTTP", "example.org", 3],
    ],
  );
});
test("distinguishes URL references through helpers from direct requests", () => {
  const resources: Resource[] = [];
  analyze(
    new Map([
      [
        "server.ts",
        "read('https://api.github.com/repos/'+name+'/commits')\nconst url='https://raw.githubusercontent.com/'+name",
      ],
    ]),
    resources,
  );
  assert.deepEqual(
    resources.map((r) => [r.kind, r.label]),
    [
      ["Host", "api.github.com"],
      ["Host", "raw.githubusercontent.com"],
    ],
  );
});
