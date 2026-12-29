export type Edge = { from: string; to: string; line: number };
export type Graph = {
  files: string[];
  edges: Edge[];
  omitted: number;
  name: string;
  sha: string;
};

// Walk reverse edges to find all callers, including indirect ones in cycles.
export function impact(edges: Edge[], file: string) {
  const seen = new Set([file]);
  for (const target of seen) {
    for (const e of edges) if (e.to === target) seen.add(e.from);
  }
  seen.delete(file);
  return [...seen];
}
