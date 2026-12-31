import { readFile } from "node:fs/promises";
import type { Graph } from "../src/graph";
import { compareGraphs } from "../src/graphDiff";

async function readGraph(path: string): Promise<Graph> {
  const snapshot = JSON.parse(await readFile(path, "utf8"));
  return snapshot.graph ?? snapshot;
}

const [basePath, headPath, ...extra] = process.argv.slice(2);
try {
  if (!basePath || !headPath || extra.length) {
    throw new Error("Usage: npm run compare -- base.json head.json");
  }
  const [base, head] = await Promise.all([
    readGraph(basePath),
    readGraph(headPath),
  ]);
  console.log(JSON.stringify(compareGraphs(base, head), null, 2));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
