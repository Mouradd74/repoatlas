import type { Graph } from "./graph";
import { metrics } from "./metrics";

// Collapse cycles before assigning each module to its longest path from a root.
export function hierarchy(graph: Graph) {
  const { cycles } = metrics(graph);
  const groups = graph.files.map(
    (f) => cycles.find((c) => c.includes(f)) ?? [f],
  );
  const owners = new Map(graph.files.map((file, i) => [file, groups[i]]));
  const parents = new Map(groups.map((group) => [group, new Set<string[]>()]));
  for (const { from, to } of graph.edges) {
    const a = owners.get(from)!,
      b = owners.get(to)!;
    if (a !== b) parents.get(b)!.add(a);
  }
  const depths = new Map<string[], number>();
  function depth(group: string[]): number {
    if (!depths.has(group))
      depths.set(
        group,
        1 + Math.max(-1, ...[...parents.get(group)!].map(depth)),
      );
    return depths.get(group)!;
  }
  const levels: string[][] = [];
  for (const group of new Set(groups))
    (levels[depth(group)] ??= []).push(...group);
  return levels;
}
