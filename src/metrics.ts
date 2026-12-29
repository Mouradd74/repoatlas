import type { Graph } from "./graph";

// A strongly connected component is the intersection of the nodes reachable
// in each direction. At most 240 indexed files, so reuse each traversal for impact.
function reachable(start: string, adjacency: Map<string, Set<string>>) {
  const visited = new Set([start]);
  for (const node of visited)
    for (const next of adjacency.get(node)!) visited.add(next);
  return visited;
}

export function metrics({ files, edges }: Graph) {
  const adjacency = () =>
    new Map(files.map((file) => [file, new Set<string>()]));
  const incoming = adjacency(),
    outgoing = adjacency();
  for (const { from, to } of edges) {
    incoming.get(to)!.add(from);
    outgoing.get(from)!.add(to);
  }
  const cycles: string[][] = [];
  const assigned = new Set<string>();
  const modules = files.map((file) => {
    const callers = reachable(file, incoming);
    if (!assigned.has(file)) {
      const forward = reachable(file, outgoing);
      const group = [...callers].filter((path) => forward.has(path)).sort();
      if (group.length > 1 || outgoing.get(file)!.has(file)) cycles.push(group);
      group.forEach((path) => assigned.add(path));
    }
    callers.delete(file);
    return {
      file,
      direct: incoming.get(file)!.size - Number(incoming.get(file)!.has(file)),
      affected: [...callers],
    };
  });
  const ranked = modules
    .filter((m) => m.direct > 0)
    .sort(
      (a, b) =>
        b.direct - a.direct ||
        b.affected.length - a.affected.length ||
        a.file.localeCompare(b.file),
    );
  return { modules, ranked, cycles };
}
