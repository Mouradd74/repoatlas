import type { InventoryItem } from "../src/graph";
export type Entry = { type: string; path: string; mode: string; size: number };

function classify({ path, mode, size, type }: Entry): InventoryItem {
  const item = (
    kind: string,
    status: InventoryItem["status"],
  ): InventoryItem => ({ path, kind, status });
  if (
    mode === "120000" ||
    type !== "blob" ||
    /(^|\/)(dist|build|vendor|node_modules|coverage|__pycache__|\.venv|\.next|\.temp|\.git)(\/|$)|\.min\.js$|\.d\.ts$|(^|\/)\.env(\.|$)/i.test(
      path,
    )
  )
    return item("Excluded", "excluded");
  if (/\.(pkl|pt|pth|onnx|safetensors|joblib|h5|keras)$/i.test(path))
    return item("Model artifact", "metadata");
  const kind = /\.py$/i.test(path)
    ? "Python"
    : /\.[cm]?tsx?$/i.test(path)
      ? "TypeScript"
      : /\.[cm]?jsx?$/i.test(path)
        ? "JavaScript"
        : /\.md$/i.test(path)
          ? "Markdown"
          : /\.sql$/i.test(path)
            ? "SQL"
            : /(^|\/)(Dockerfile|package\.json|tsconfig\.json|requirements\.txt|pyproject\.toml)$/i.test(
                  path,
                )
              ? "Configuration"
              : null;
  if (!kind) return item("Other", "metadata");
  return item(kind, size > 256000 ? "oversized" : "indexed");
}

export function inventory(entries: Entry[]) {
  const records = entries
    .filter((e) => e.type !== "tree")
    .map((e) => ({ file: classify(e), size: e.size }));
  const groups = new Map<string, typeof records>();
  for (const record of records) {
    if (record.file.status !== "indexed") continue;
    const key = record.file.kind;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(record);
  }
  // Round robin across languages. A large frontend cannot exhaust the scan first.
  // Preserve library code when documentation or examples fill a language bucket.
  const auxiliary = (path: string) =>
    Number(
      /(^|\/)(?:[.]\w+|docs?|examples?|tests?|fixtures|benchmarks?|scripts)(\/|$)/i.test(
        path,
      ),
    );
  if (records.length > 240) {
    for (const group of groups.values())
      group.sort((a, b) => auxiliary(a.file.path) - auxiliary(b.file.path));
  }
  let budget = 6000000;
  const queue: InventoryItem[] = [];
  for (
    let i = 0;
    i < Math.max(0, ...[...groups.values()].map((group) => group.length));
    i++
  ) {
    for (const group of groups.values()) {
      if (!group[i]) continue;
      const { file, size } = group[i];
      if (queue.length >= 240 || size > budget) {
        file.status = "budget";
        continue;
      }
      queue.push(file);
      budget -= size;
    }
  }
  return { queue, items: records.map((r) => r.file) };
}
