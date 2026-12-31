import type { Graph } from "./graph";

type Dependency = { from: string; to: string };

function changes<T>(before: T[], after: T[], key: (value: T) => string) {
  const previous = new Set(before.map(key));
  const current = new Set(after.map(key));
  return {
    added: after.filter((value) => !previous.has(key(value))),
    removed: before.filter((value) => !current.has(key(value))),
  };
}

function dependencies(graph: Graph): Dependency[] {
  return graph.edges.map(({ from, to }) => ({ from, to }));
}

export function compareGraphs(base: Graph, head: Graph) {
  if (base.name.toLowerCase() !== head.name.toLowerCase()) {
    throw new Error("Compare two snapshots of the same repository.");
  }
  return {
    repository: head.name,
    base: base.sha,
    head: head.sha,
    omitted: { base: base.omitted, head: head.omitted },
    files: changes(base.files, head.files, (file) => file),
    dependencies: changes(
      dependencies(base),
      dependencies(head),
      ({ from, to }) => JSON.stringify([from, to]),
    ),
  };
}

/** Find indexed importers of changed paths, with a shortest dependency chain. */
export function findAffected(graph: Graph, changedFiles: readonly string[]) {
  const importers = new Map<string, Set<string>>();
  for (const { from, to } of graph.edges) {
    const callers = importers.get(to) ?? new Set<string>();
    callers.add(from);
    importers.set(to, callers);
  }

  const indexed = new Set(graph.files);
  const changed = [...new Set(changedFiles)].filter((file) =>
    indexed.has(file),
  );
  const paths = new Map(changed.map((file) => [file, [file]]));
  for (const [file, path] of paths) {
    for (const importer of importers.get(file) ?? []) {
      if (!paths.has(importer)) paths.set(importer, [importer, ...path]);
    }
  }
  return [...paths]
    .slice(changed.length)
    .map(([file, path]) => ({ file, hops: path.length - 1, path }));
}

function isTest(file: string): boolean {
  const parts = file.split("/");
  const name = parts.at(-1)!;
  return (
    /(?:[._-](?:test|spec)|^test_.+|_test)\.(?:[cm]?[jt]sx?|py)$/i.test(name) ||
    parts.includes("__tests__")
  );
}

export function reportImpact(base: Graph, head: Graph, changed: string[]) {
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
  const before = findAffected(base, changedFiles);
  const after = findAffected(head, changedFiles);
  const availableAfter = new Set(head.files);
  const testCandidates = new Map<string, string[]>();
  for (const file of changedFiles) {
    if (availableAfter.has(file) && isTest(file))
      testCandidates.set(file, [file]);
  }
  for (const { file, path } of [...after, ...before]) {
    if (availableAfter.has(file) && isTest(file) && !testCandidates.has(file)) {
      testCandidates.set(file, path);
    }
  }
  return {
    ...diff,
    impact: {
      changedFiles,
      unindexed: changedFiles.filter((file) => !indexed.has(file)),
      base: before,
      head: after,
      suggestedTests: [...testCandidates].map(([file, path]) => ({
        file,
        path,
        evidence: path.length === 1 ? "changed-test" : "import-chain",
      })),
    },
  };
}
