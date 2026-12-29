export type Edge = { from: string; to: string; line: number };
export type Graph = {
  files: string[];
  edges: Edge[];
  omitted: number;
  name: string;
  sha: string;
};
