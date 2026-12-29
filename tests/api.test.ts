import { test } from "node:test";
import assert from "node:assert/strict";
import { repository, load } from "../server/github";
import { answer } from "../server/assistant";
import { sample } from "../src/sample";
test("accepts only public GitHub repository names or URLs", () => {
  assert.equal(repository("https://github.com/org/proj.git"), "org/proj");
  for (const bad of [
    "http://localhost/a",
    "x/..",
    "x/y?x",
    "x/y/z",
    "evil.org/a",
  ])
    assert.throws(() => repository(bad));
});
test("pins source to one commit and counts oversized files", async (t) => {
  const data = [
    { sha: "abc" },
    {
      tree: ["a.ts", "b.ts", "c.js"].map((path, i) => ({
        type: "blob",
        path,
        size: i === 2 ? 265000 : 5,
      })),
    },
  ];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    if (data.length) return Response.json(data.shift());
    assert.match(url, /githubusercontent.com\/org\/repo\/abc\//);
    return new Response(url.endsWith("a.ts") ? "import './b'" : "");
  });
  const { graph, parts } = await load("org/repo");
  assert.equal(parts[0].text, "import './b'");
  assert.ok(!JSON.stringify(graph).includes("import './b'"));
  assert.equal(graph.omitted, 1);
  assert.equal(graph.edges[0].to, "b.ts");
});
test("provider receives the graph without credentials in the prompt", async (t) => {
  process.env.OPENROUTER_KEY = "fake-test-value";
  t.mock.method(
    globalThis,
    "fetch",
    async (_url: string, options: RequestInit) => {
      assert.ok(!String(options.body).includes("fake-test-value"));
      assert.match(String(options.body), /app.ts/);
      return Response.json({ choices: [{ message: { content: "ok" } }] });
    },
  );
  assert.equal(await answer(sample, "Where to start?"), "ok");
});
test("reuse a complete snapshot only at matching HEAD and retry missing content", async (t) => {
  const cached = {
    graph: { ...sample, sha: "abc", name: "org/app" },
    parts: [],
  };
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    calls.push(url);
    if (url.endsWith("/HEAD")) return Response.json({ sha: "abc" });
    if (url.includes("/trees/"))
      return Response.json({
        tree: ["ok.ts", "lost.py"].map((path) => ({
          type: "blob",
          path,
          size: 20,
        })),
      });
    if (url.endsWith("lost.py")) return new Response("", { status: 503 });
    return new Response("export const ok=true");
  });
  assert.equal(await load("org/app", [cached]), cached);
  assert.equal(calls.length, 1);
  const { graph } = await load("org/app", [
    { ...cached, graph: { ...cached.graph, sha: "old" } },
  ]);
  assert.deepEqual(graph.files, ["ok.ts"]);
  assert.equal(graph.inventory?.[1].status, "unavailable");
  assert.equal(calls.filter((x) => x.endsWith("lost.py")).length, 2);
});
