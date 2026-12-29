import { test } from "node:test";
import assert from "node:assert/strict";
import { analyze } from "../server/analyze";
import { metrics } from "../src/metrics";
test("resolves re-exports, directory indexes, dynamic imports and JS output paths", () => {
  const edges = analyze(
    new Map([
      [
        "app.ts",
        "// require('./lazy')\nexport * from './lib'\nimport('./lazy.js')\nrequire('./lazy')\nimport 'react'",
      ],
      ["lib/index.ts", "require('../lazy')"],
      ["lazy.ts", ""],
    ]),
  );
  assert.deepEqual(edges, [
    { from: "app.ts", to: "lib/index.ts", line: 2 },
    { from: "app.ts", to: "lazy.ts", line: 3 },
    { from: "lib/index.ts", to: "lazy.ts", line: 1 },
  ]);
});
test("impact includes indirect importers once, even across cycles", () => {
  const edges = analyze(
    new Map([
      ["a.js", "import './b'"],
      ["b.js", "import './a'"],
      ["c.js", "import './b'"],
    ]),
  );
  assert.deepEqual(
    metrics({
      files: ["a.js", "b.js", "c.js"],
      edges,
      sha: "",
      name: "",
      omitted: 0,
    }).modules[0].affected,
    ["b.js", "c.js"],
  );
});
