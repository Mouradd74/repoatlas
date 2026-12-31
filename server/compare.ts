import { readChangedFiles } from "./changedFiles";
import { readFile } from "node:fs/promises";
import type { Graph } from "../src/graph";
import { compareGraphs, findAffected } from "../src/graphDiff";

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
  const diff = compareGraphs(base, head);
  const changedFiles = [
    ...new Set([
      ...changed,
      ...diff.files.added,
      ...diff.files.removed,
      ...diff.dependencies.added.map(({ from }) => from),
      ...diff.dependencies.removed.map(({ from }) => from),
    ]),
  ];
  const indexed = new Set([...base.files, ...head.files]);
  console.log(
    JSON.stringify(
      {
        ...diff,
        impact: {
          changedFiles,
          unindexed: changedFiles.filter((file) => !indexed.has(file)),
          base: findAffected(base, changedFiles),
          head: findAffected(head, changedFiles),
        },
      },
      null,
      2,
    ),
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
