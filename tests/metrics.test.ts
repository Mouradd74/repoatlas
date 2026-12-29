import { test } from "node:test";
import assert from "node:assert/strict";
import { metrics } from "../src/metrics";
import { sample } from "../src/sample";
test("reports each cyclic component once, including self loops but excluding upstream files", () => {
  const edges = ["ab", "ba", "bc", "cd", "dc", "ee", "fa", "fa"].map(
    ([from, to]) => ({ from, to, line: 1 }),
  );
  const result = metrics({ ...sample, files: [..."abcdefg"], edges });
  assert.deepEqual(result.cycles, [["a", "b"], ["c", "d"], ["e"]]);
  assert.equal(result.ranked[0].file, "c");
  assert.equal(result.ranked[0].direct, 2);
  assert.deepEqual(result.ranked[0].affected.sort(), [..."abdf"]);
  assert.deepEqual(result.modules.at(-1)?.affected, []);
});
test("storefront distinguishes direct importers from transitive impact", () => {
  const result = metrics(sample);
  const db = result.modules.find((m) => m.file === "data/db.ts")!;
  assert.equal(db.direct, 3);
  assert.equal(db.affected.length, 8);
  assert.deepEqual(result.cycles, []);
});
