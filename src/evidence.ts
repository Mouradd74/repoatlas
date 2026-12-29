import type { Graph } from "./graph";

export type Excerpt = {
  path: string;
  start: number;
  end: number;
  text: string;
};
export type Claim = { text: string; references: number[] };
export type Results = { matches: Excerpt[]; claims?: Claim[] };

export function permalink(graph: Graph, source: Excerpt) {
  return (
    "https://github.com/" +
    graph.name +
    "/blob/" +
    graph.sha +
    "/" +
    source.path.split("/").map(encodeURIComponent).join("/") +
    "#L" +
    source.start +
    "-L" +
    source.end
  );
}
