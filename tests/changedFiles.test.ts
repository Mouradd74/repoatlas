import assert from "node:assert/strict";
import { test } from "node:test";
import { readChangedFiles } from "../server/changedFiles";

test("keeps spaces and line breaks inside changed file paths", () => {
  assert.deepEqual(readChangedFiles("src/my file.ts\0test/multi\nline.ts\0"), [
    "src/my file.ts",
    "test/multi\nline.ts",
  ]);
  assert.deepEqual(readChangedFiles(""), []);
  assert.throws(() => readChangedFiles("src/file.ts\n"), /NUL-delimited/);
});
