import { test } from "node:test";
import assert from "node:assert/strict";
import { layout } from "../src/layout";
import { sample } from "../src/sample";
test("layout stays deterministic and bounded for isolated files and dense graphs", () => {
  for (const n of [1, 2, 60]) {
    const files = Array.from({ length: n }, (_, i) => String(i));
    const graph = {
      ...sample,
      files,
      edges: files.flatMap((from) =>
        files.map((to) => ({ from, to, line: 1 })),
      ),
    };
    const points = layout(graph, "Imports");
    assert.deepEqual(points, layout(graph, "Imports"));
    for (const p of points)
      assert.ok(Math.abs(p.x) <= 281 && Math.abs(p.y) <= 161);
  }
});
test("folder mode clusters files sharing a directory", () => {
  const points = layout(sample, "Folders");
  const distance = (i: number, j: number) => points[i].distanceTo(points[j]);
  assert.ok(distance(1, 2) < distance(1, 10));
  assert.notDeepEqual(points, layout(sample, "Imports"));
});
