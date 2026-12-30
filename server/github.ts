import { inventory, type Entry } from "./inventory";
import { pythonIndex } from "./python";
import type { Graph, Resource } from "../src/graph";
import { analyze, type Declaration } from "./analyze";
import { chunks } from "./search";
export function repository(input: string) {
  const name = input
    .trim()
    .replace(/^https:\/\/github\.com\//i, "")
    .replace(/\/$/, "")
    .replace(/\.git$/, "");
  if (
    !/^[\w-]{1,39}\/[\w.-]{1,100}$/.test(name) ||
    /^\.+$/.test(name.split("/")[1])
  )
    throw Error("Invalid repository");
  return name;
}
export type Snapshot = {
  symbols?: Declaration[];
  graph: Graph;
  parts: ReturnType<typeof chunks>;
};
export async function load(
  name: string,
  cache?: Iterable<Snapshot>,
  revision = "HEAD",
): Promise<Snapshot> {
  const signal = AbortSignal.timeout(85000);
  async function read(url: string) {
    const response = await fetch(url, { signal, redirect: "error" });
    if (!response.ok) throw Error("GitHub unavailable");
    return response;
  }
  const { sha } = (await (
    await read(
      "https://api.github.com/repos/" +
        name +
        "/commits/" +
        encodeURIComponent(revision),
    )
  ).json()) as { sha: string };
  for (const cached of cache ?? []) {
    const g = cached.graph;
    if (
      g.name === name &&
      g.sha === sha &&
      !g.inventory?.some(
        (f) => f.status === "unavailable" || f.status === "text only",
      )
    )
      return cached;
  }
  const tree = (await (
    await read(
      "https://api.github.com/repos/" +
        name +
        "/git/trees/" +
        sha +
        "?recursive=1",
    )
  ).json()) as { tree: Entry[]; sha: string; truncated: boolean };
  if (tree.truncated) throw Error("Incomplete tree");
  const { queue, items } = inventory(tree.tree);
  const sources = new Map<string, string>();
  async function worker() {
    for (let file = queue.shift(); file; file = queue.shift()) {
      const url =
        "https://raw.githubusercontent.com/" +
        name +
        "/" +
        sha +
        "/" +
        file.path.split("/").map(encodeURIComponent).join("/");
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const response = await read(url);
          const text = await response.text();
          if (
            text.includes("\0") ||
            text.startsWith("version https://git-lfs.github.com/spec/")
          ) {
            file.status = "metadata";
            break;
          }
          sources.set(file.path, text);
          break;
        } catch {
          if (signal.aborted || attempt === 1) {
            file.status = "unavailable";
            break;
          }
          await new Promise((resolve) => setTimeout(resolve, 400));
        }
      }
    }
  }
  await Promise.all(Array.from({ length: 8 }, worker));
  if (!sources.size) throw Error("No supported files");
  const ordered = new Map([...sources].sort(([a], [b]) => a.localeCompare(b)));
  const python = await pythonIndex(ordered);
  for (const file of items)
    if (python.failed.includes(file.path)) file.status = "text only";
  const resources: Resource[] = python.resources;
  const edges = [
    ...analyze(ordered, resources, python.symbols),
    ...python.edges,
  ].sort((a, b) => a.from.localeCompare(b.from));
  return {
    symbols: python.symbols,
    parts: chunks(ordered),
    graph: {
      name,
      sha,
      files: [...ordered.keys()],
      inventory: items,
      resources,
      edges,
      omitted: items.filter((i) =>
        ["budget", "oversized", "unavailable"].includes(i.status),
      ).length,
    },
  };
}
