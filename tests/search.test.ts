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
import { rerank, parseClaims, explain } from "../server/assistant";
const parts = chunks(
  new Map([
    ["one.ts", "first"],
    ["two.ts", "second"],
  ]),
);
const rows = [
  { index: 2, embedding: [1, 0] },
  { index: 0, embedding: [2, 0] },
  { index: 1, embedding: [10, 10] },
];
test("cosine ranking uses response indexes and rejects broken vectors", () => {
  assert.equal(rerank(parts, rows)[0].path, "two.ts");
  for (const embedding of [[], [0, 0], [1], [Infinity, 1]])
    assert.throws(() =>
      rerank(parts, [{ index: 2, embedding }, ...rows.slice(1)]),
    );
});
test("rejects missing, invented and malformed citations", () => {
  for (const references of [[], [0], ["1"], [1, 3], [1.5], null])
    assert.throws(() =>
      parseClaims(JSON.stringify({ claims: [{ text: "ok", references }] }), 2),
    );
  assert.deepEqual(parseClaims('{"claims":[]}', 2), []);
});
test("semantic explanation binds evidence to the reranked excerpt", async (t) => {
  process.env.OPENROUTER_KEY = "fake-test-key";
  t.mock.method(
    globalThis,
    "fetch",
    async (url: string, options: RequestInit) => {
      const body = JSON.parse(String(options.body));
      if (url.endsWith("embeddings")) {
        assert.deepEqual(body.input, [
          "why",
          "one.ts\nfirst",
          "two.ts\nsecond",
        ]);
        return Response.json({ data: rows });
      }
      assert.equal(
        JSON.parse(body.messages[1].content).excerpts[0].text,
        "second",
      );
      return Response.json({
        choices: [
          {
            message: {
              content: '{"claims":[{"text":"Second","references":[1]}]}',
            },
          },
        ],
      });
    },
  );
  const result = await explain(parts, "why");
  assert.equal(
    result.matches[result.claims![0].references[0] - 1].path,
    "two.ts",
  );
});
