import { test } from "node:test";
import assert from "node:assert/strict";
import { graphFact } from "../src/questions";
import { sample } from "../src/sample";
test("answers the most imported question with distinct callers, including ties", () => {
  const graph = {
    ...sample,
    files: ["a", "b", "c"],
    edges: ["ab", "ab", "cb", "cc"].map(([from, to]) => ({
      from,
      to,
      line: 1,
    })),
  };
  const ask = (q: string) => graphFact(graph, q, "a");
  assert.equal(
    ask("what is the most imported file")?.text,
    "b is the most imported file. 2 other files import it directly.",
  );
  assert.deepEqual(ask("Who imports b?")?.files, ["a", "c"]);
  graph.edges.pop();
  graph.edges.pop();
  graph.edges.push({ from: "b", to: "a", line: 1 });
  assert.deepEqual(ask("Which file is imported the most?")?.files, ["a", "b"]);
  assert.equal(ask("How is the most imported file calculated?"), undefined);
});
