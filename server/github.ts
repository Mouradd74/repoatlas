import type { Resource } from "../src/graph";
import { analyze } from "./analyze";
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
type Entry = { type: string; path: string; size: number; mode: string };
export async function load(name: string) {
  const signal = AbortSignal.timeout(30000);
  async function read(url: string) {
    const response = await fetch(url, { signal, redirect: "error" });
    if (!response.ok) throw Error("GitHub unavailable");
    return response;
  }
  const { sha } = (await (
    await read("https://api.github.com/repos/" + name + "/commits/HEAD")
  ).json()) as { sha: string };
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
  const entries = tree.tree.filter(
    (e) =>
      e.type === "blob" &&
      e.mode !== "120000" &&
      /\.[cm]?[jt]sx?$/i.test(e.path) &&
      !/(^|\/)(dist|build|node_modules|vendor|coverage|\.next)\/|\.min\.js$|\.d\.ts$/.test(
        e.path,
      ),
  );
  const queue = entries.filter((e) => e.size <= 64000).slice(0, 60);
  const sources = new Map<string, string>();
  async function worker() {
    for (let entry = queue.shift(); entry; entry = queue.shift()) {
      const url =
        "https://raw.githubusercontent.com/" +
        name +
        "/" +
        sha +
        "/" +
        entry.path.split("/").map(encodeURIComponent).join("/");
      sources.set(entry.path, await (await read(url)).text());
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker));
  if (!sources.size) throw Error("No supported files");
  const resources: Resource[] = [];
  const files = [...sources.keys()].sort();
  return {
    parts: chunks(sources),
    graph: {
      name,
      sha,
      files,
      resources,
      edges: analyze(sources, resources).sort((a, b) =>
        a.from.localeCompare(b.from),
      ),
      omitted: entries.length - files.length,
    },
  };
}
