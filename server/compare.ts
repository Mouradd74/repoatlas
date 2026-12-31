import { readChangedFiles } from "./changedFiles";
import { readFile } from "node:fs/promises";
import type { Graph } from "../src/graph";
import { reportImpact } from "../src/graphDiff";

async function readGraph(path: string): Promise<Graph> {
  const snapshot = JSON.parse(await readFile(path, "utf8"));
  return snapshot.graph ?? snapshot;
}

const [basePath, headPath, ...paths] = process.argv.slice(2);
try {
  if (!basePath || !headPath) {
    throw new Error(
      "Usage: npm run compare -- base.json head.json [changed-file ...] [--changed-from LIST]",
    );
  }
  const [base, head] = await Promise.all([
    readGraph(basePath),
    readGraph(headPath),
  ]);
  const changed: string[] = [];
  for (let index = 0; index < paths.length; index++) {
    if (paths[index] === "--changed-from") {
      const file = paths[++index];
      if (!file) throw new Error("--changed-from requires a file path.");
      changed.push(...readChangedFiles(await readFile(file, "utf8")));
    } else {
      changed.push(paths[index]);
    }
  }
  console.log(JSON.stringify(reportImpact(base, head, changed), null, 2));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
