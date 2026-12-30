import { test } from "node:test";
import assert from "node:assert/strict";
import { inventory } from "../server/inventory";
import { pythonIndex } from "../server/python";
test("fair budget preserves Python behind a large frontend and only catalogs binary models", () => {
  const paths = [
    ...Array.from({ length: 300 }, (_, i) => "app/" + i + ".tsx"),
    "ml/main.py",
    "ml/model.pt",
    ".env",
    "test.py",
  ];
  const { queue, items } = inventory(
    paths.map((path) => ({
      path,
      size: 1,
      type: "blob",
      mode: path === "test.py" ? "120000" : "100644",
    })),
  );
  assert.equal(items.length, 304);
  assert.equal(queue.length, 240);
  assert.ok(queue.some((f) => f.path === "ml/main.py"));
  assert.deepEqual(
    items.slice(-3).map((f) => f.status),
    ["metadata", "excluded", "excluded"],
  );
});
test("parse Python packages and FastAPI without importing code, isolating malformed files", async () => {
  const result = await pythonIndex(
    new Map([
      [
        "ml/api/main.py",
        "from ml.models.dkt import DKTModel\nfrom ..models import style\n@app.post('/predict')\nasync def predict(): pass",
      ],
      ["ml/models/dkt.py", "raise Exception()"],
      ["ml/models/style.py", ""],
      ["broken.py", "def :"],
    ]),
  );
  assert.deepEqual(
    result.edges.map((e) => e.to),
    ["ml/models/dkt.py", "ml/models/style.py"],
  );
  assert.deepEqual(result.failed, ["broken.py"]);
  assert.equal(result.resources[0].label, "POST /predict");
  assert.equal(result.resources[0].line, 3);
});
import { analyze } from "../server/analyze";
test("resolves root TypeScript paths without parsing documentation as source", () => {
  const edges = analyze(
    new Map([
      ["tsconfig.json", '{"compilerOptions":{"paths":{"@/*":["./src/*"]}}}'],
      ["src/main.ts", "import '@/lib'"],
      ["src/lib/index.ts", ""],
      ["README.md", "import './src/main'"],
    ]),
  );
  assert.deepEqual(edges, [
    { from: "src/main.ts", to: "src/lib/index.ts", line: 1 },
  ]);
});
import { graphFact } from "../src/questions";
import { sample } from "../src/sample";
test("ML evidence comes from the AST, not a frontend component name", async () => {
  const graph = {
    ...sample,
    files: ["MLPanel.tsx", "ml/models/net.py"],
    edges: [],
  };
  const ask = "Does this repo use machine learning?";
  assert.equal(graphFact(graph, ask, "MLPanel.tsx"), undefined);
  const { resources } = await pythonIndex(
    new Map([["ml/models/net.py", "from torch import nn"]]),
  );
  const result = graphFact({ ...graph, resources }, ask, "MLPanel.tsx");
  assert.match(result!.text, /PyTorch/);
  assert.deepEqual(result!.files, ["ml/models/net.py"]);
});

test("source wins over a full bucket of documentation examples", () => {
  const paths = [
    ...Array.from({ length: 250 }, (_, i) => "docs/examples/" + i + ".py"),
    "package/main.py",
  ];
  const { queue } = inventory(
    paths.map((path) => ({ path, type: "blob", mode: "100644", size: 20 })),
  );
  assert.equal(queue[0].path, "package/main.py");
});
