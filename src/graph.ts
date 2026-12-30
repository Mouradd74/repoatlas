export type Edge = { from: string; to: string; line: number };
export type Graph = {
  files: string[];
  definitions?: { file: string; name: string; kind: string; line: number }[];
  edges: Edge[];
  omitted: number;
  name: string;
  resources?: Resource[];
  inventory?: InventoryItem[];
  sha: string;
};
export type Resource = {
  kind: "Route" | "HTTP" | "Host" | "ML" | "Database";
  label: string;
  file: string;
  line: number;
};
export type InventoryItem = {
  path: string;
  kind: string;
  status:
    | "metadata"
    | "excluded"
    | "oversized"
    | "indexed"
    | "budget"
    | "unavailable"
    | "text only";
};
