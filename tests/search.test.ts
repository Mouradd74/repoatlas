import { test } from "node:test";
import assert from "node:assert/strict";
import { chunks, shortlist } from "../server/search";
import { permalink } from "../src/evidence";
import { sample } from "../src/sample";
test("line links match the snapshot, including spaces, fragments and Windows newlines", () => {
  const parts = chunks(
    new Map([
      ["a #.ts", "\r\n".repeat(18) + "function readCache() {}\r\nreadCache()"],
    ]),
  );
  assert.equal(parts[0].start, 19);
  assert.equal(
    permalink({ ...sample, name: "a/b", sha: "abc" }, parts[0]),
    "https://github.com/a/b/blob/abc/a%20%23.ts#L19-L20",
  );
});
test("ranks code identifiers over the active file and bounds provider input", () => {
  const parts = chunks(
    new Map([
      ["a.ts", "x".repeat(2000) + "\n" + "x\n".repeat(500)],
      ["b.ts", "export function refreshToken() {}"],
    ]),
  );
  const result = shortlist(parts, "Where is the refresh token?", "a.ts");
  assert.equal(result[0].path, "b.ts");
  assert.equal(result.length, 12);
  assert.ok(result.every((s) => s.text.length <= 900));
});
