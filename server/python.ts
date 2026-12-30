import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import type { Edge, Resource } from "../src/graph";

import type { Declaration } from "./analyze";
type Index = {
  symbols: Declaration[];
  edges: Edge[];
  resources: Resource[];
  failed: string[];
};
export async function pythonIndex(
  sources: Map<string, string>,
): Promise<Index> {
  const python = [...sources].filter(([path]) => /\.py$/i.test(path));
  const empty = {
    edges: [],
    resources: [],
    symbols: [],
    failed: python.map(([file]) => file),
  };
  if (!python.length) return empty;
  return new Promise((resolve) => {
    const child = execFile(
      "python3",
      [
        "-I",
        "-S",
        fileURLToPath(new URL("./python_index.py", import.meta.url)),
      ],
      { timeout: 8000, maxBuffer: 4000000, env: { PATH: process.env.PATH } },
      (error, out) => {
        if (error) return resolve(empty);
        try {
          resolve(JSON.parse(out));
        } catch {
          resolve(empty);
        }
      },
    );
    child.stdin?.on("error", () => resolve(empty));
    child.stdin?.end(JSON.stringify(Object.fromEntries(python)));
  });
}
