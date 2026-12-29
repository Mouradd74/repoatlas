import { strict as assert } from "node:assert";
import { load } from "../server/github";
import { graphFact } from "../src/questions";
const revision = "8bee2106f6cb392fa56e5e071e70462b1c31f6ab";
const start = performance.now();
const { graph } = await load("Mouradd74/thesis", undefined, revision);
const inventory = graph.inventory!;
assert.equal(graph.sha, revision);
assert.equal(inventory.length, 128);
assert.equal(graph.files.filter((f) => f.endsWith(".py")).length, 12);
assert.equal(graph.files.filter((f) => /\.[cm]?[jt]sx?$/.test(f)).length, 75);
assert.ok(
  !inventory.some(
    (f) => f.status === "unavailable" || f.status === "text only",
  ),
);
assert.equal(
  inventory.filter(
    (f) => f.kind === "Model artifact" && f.status === "metadata",
  ).length,
  3,
);
const api = "ml/api/main.py";
const imports = graph.edges.filter((e) => e.from === api).map((e) => e.to);
for (const module of ["dkt", "clustering", "style_classifier"]) {
  assert.ok(imports.includes("ml/models/" + module + ".py"));
}
const routes = graph.resources!.filter(
  (r) => r.file === api && r.kind === "Route",
);
assert.deepEqual(routes.map((r) => r.label).sort(), [
  "GET /health",
  "POST /cluster/students",
  "POST /predict/learning-style",
  "POST /predict/mastery",
]);
const result = graphFact(graph, "Where is ML implemented?", api)!;
assert.match(result.text, /PyTorch/);
assert.match(result.text, /scikit-learn/);
console.log({
  revision,
  discovered: inventory.length,
  indexed: graph.files.length,
  links: graph.edges.length,
  omitted: graph.omitted,
  durationMs: Math.round(performance.now() - start),
  answer: result.text,
});
