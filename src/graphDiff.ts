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
