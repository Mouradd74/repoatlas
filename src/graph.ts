export type Edge = { from: string; to: string; line: number };
export type Graph = {
  files: string[];
  edges: Edge[];
  omitted: number;
  name: string;
  resources?: Resource[];
  sha: string;
};
export type Resource = {
  kind: "Route" | "HTTP" | "Host" | "Database";
  label: string;
  file: string;
  line: number;
};
