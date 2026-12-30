import { test } from "node:test";
import { strict as assert } from "node:assert";
import { analyze, type Declaration } from "../server/analyze";
import { pythonIndex } from "../server/python";

test("index declarations without treating calls or comments as symbols", async () => {
  const files = new Map([
    [
      "lib.ts",
      "// function ignored(){}\nclass Counter{tick(){}}\nconst run=()=>1;\nfunction start(){run()}",
    ],
    ["lib.js", "exports.lookup=function(){};"],
    [
      "lib.py",
      "class Task:\n    async def fetch(self): pass\ndef make(): pass",
    ],
  ]);
  const symbols: Declaration[] = [];
  analyze(files, [], symbols);
  assert.deepEqual(
    symbols.map((s) => [s.kind, s.name, s.line]),
    [
      ["class", "Counter", 2],
      ["method", "tick", 2],
      ["function", "run", 3],
      ["function", "start", 4],
      ["method", "lookup", 1],
    ],
  );
  const py = await pythonIndex(files);
  assert.deepEqual(
    py.symbols.map((s) => [s.kind, s.name, s.line]),
    [
      ["class", "Task", 1],
      ["function", "make", 3],
      ["method", "fetch", 2],
    ],
  );
});
