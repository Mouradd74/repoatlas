import type { Excerpt } from "../src/evidence";

const stop = new Set(
  "the a is how what when why does do this for an in to of on are and where which can i it from".split(
    " ",
  ),
);
function terms(text: string) {
  return new Set(
    (
      text
        .replace(/([a-z])([A-Z])/g, "$1 $2")
        .toLowerCase()
        .match(/[\p{L}\p{N}]+/gu) ?? []
    ).filter((t) => !stop.has(t)),
  );
}

// Keep line numbers stable, even across blank lines and CRLF files.
export function chunks(sources: Map<string, string>) {
  const result: Excerpt[] = [];
  for (const path of [...sources.keys()].sort()) {
    const lines = sources.get(path)!.split(/\r\n?|\n/);
    for (let i = 0; i < lines.length;) {
      const start = i + 1;
      let text = lines[i++].slice(0, 900);
      while (
        i < lines.length &&
        i - start < 17 &&
        text.length + 1 + lines[i].length <= 900
      )
        text += "\n" + lines[i++];
      if (text.trim()) result.push({ path, start, end: i, text });
    }
  }
  return result;
}

// Score rarer query terms higher, then break ties using the selected file.
export function shortlist(parts: Excerpt[], question: string, file: string) {
  const query = terms(question);
  const counts = new Map<string, number>();
  const documents = parts.map((source) => {
    const words = terms(source.text);
    const path = terms(source.path);
    const hits = [...query].filter((word) => words.has(word) || path.has(word));
    for (const word of hits) counts.set(word, (counts.get(word) ?? 0) + 1);
    return { source, hits, words };
  });
  const ranked = documents
    .map(({ source, hits, words }) => ({
      source,
      score:
        hits.reduce(
          (sum, word) =>
            sum +
            Math.log(1 + parts.length / counts.get(word)!) *
              (words.has(word) ? 1 : 0.4),
          0,
        ) + (source.path === file ? 0.05 : 0),
    }))
    .sort((a, b) => b.score - a.score);
  // Broad questions need examples from multiple parts of the project.
  if (
    /\b(architecture|overview|project|codebase|repo|repository)\b/i.test(
      question,
    )
  ) {
    const firstByFile = new Map<string, Excerpt>();
    for (const { source } of ranked)
      if (
        !firstByFile.has(source.path) &&
        !/(^|\/)(tests?|__tests__)\/|\.(test|spec)\./.test(source.path)
      )
        firstByFile.set(source.path, source);
    const files = [...firstByFile.values()].sort(
      (a, b) =>
        Number(/(^|\/)(main|index|app)\./i.test(b.path)) -
        Number(/(^|\/)(main|index|app)\./i.test(a.path)),
    );
    return [
      ...new Set([
        ...ranked.slice(0, 3).map((r) => r.source),
        ...files,
        ...ranked.map((r) => r.source),
      ]),
    ].slice(0, 12);
  }
  return ranked.slice(0, 12).map((r) => r.source);
}
