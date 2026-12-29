import type { Graph } from "./graph";
import { metrics } from "./metrics";
export type Fact = { text: string; files: string[] };

// Compute structural facts from the same snapshot as the Insights panel.
export function graphFact(
  graph: Graph,
  question: string,
  active: string,
): Fact | undefined {
  const q = question.toLowerCase().trim();
  if (
    /\b(ml|machine learning)\b/.test(q) &&
    /^(ml\??$|machine learning\??$|where |does |is there |show |do we |which files |what (ml|machine learning) (libraries|models|files))/.test(
      q,
    )
  ) {
    const evidence = graph.resources?.filter((r) => r.kind === "ML") ?? [];
    if (evidence.length) {
      const files = [...new Set(evidence.map((r) => r.file))];
      const libraries = [
        ...new Set(
          evidence.map((r) =>
            r.label === "torch"
              ? "PyTorch"
              : r.label === "sklearn"
                ? "scikit-learn"
                : r.label,
          ),
        ),
      ];
      const models = files.filter((f) => /(^|\/)models?\//i.test(f));
      const endpoints =
        graph.resources?.filter(
          (r) => r.kind === "Route" && files.includes(r.file),
        ) ?? [];
      const text = [
        "Detected " +
          libraries.join(" and ") +
          " imports in " +
          files.length +
          " Python " +
          (files.length === 1 ? "file." : "files."),
        models.length ? "Model modules include " + models.join(", ") + "." : "",
        endpoints.length
          ? "API routes in " +
            endpoints[0].file +
            " include " +
            endpoints
              .filter((e) => e.file === endpoints[0].file)
              .slice(0, 4)
              .map((e) => e.label)
              .join(", ") +
            "."
          : "",
      ]
        .filter(Boolean)
        .join(" ");
      return { text, files };
    }
  }
  const { ranked, cycles } = metrics(graph);
  if (
    /\b(most (?:frequently |often )?imported|highest fan[ -]?in|most importers|imported (?:the )?most|most depended (?:on|upon))\b/.test(
      q,
    ) &&
    !/(how (does|do|is)|where (is|do)|why |package|library|external)/.test(q)
  ) {
    const n = ranked[0]?.direct;
    if (!n)
      return {
        text: "No file is imported by another file in this snapshot.",
        files: [],
      };
    const files = ranked.filter((m) => m.direct === n).map((m) => m.file);
    return {
      text:
        files.length === 1
          ? files[0] +
            " is the most imported file. " +
            n +
            " other " +
            (n === 1 ? "file imports" : "files import") +
            " it directly."
          : files.join(", ") +
            " tie for first with " +
            n +
            " direct importers each.",
      files,
    };
  }
  if (
    /^(?:are there|show|list|do we have|how many|any).*\b(cycles|circular (imports|dependencies))\b/.test(
      q,
    )
  )
    return {
      text: cycles.length
        ? cycles.length +
          " cyclic groups found. " +
          cycles.map((g) => g.join(", ")).join(" • ")
        : "No import cycles found in the scanned files.",
      files: cycles.flat(),
    };
  if (
    /^(how many files|file count)\s*(are (there|scanned)\s*)?(in (this |the )?(repo|repository|project|codebase))?\s*\??$/.test(
      q,
    )
  )
    return {
      text:
        graph.files.length +
        " files and " +
        graph.edges.length +
        " import links in this scan.",
      files: [],
    };
  if (
    graph.resources &&
    /^(?:which|what|list|show).*(?:routes|endpoints|external services|external hosts)\??$/.test(
      q,
    )
  ) {
    const routes = /routes|endpoints/.test(q);
    const refs = graph.resources.filter((r) =>
      routes ? r.kind === "Route" : r.kind === "HTTP" || r.kind === "Host",
    );
    return {
      text: refs.length
        ? (routes ? "Detected routes — " : "HTTP host references — ") +
          [...new Set(refs.map((r) => r.label))].join(", ")
        : "No matching references detected in the scanned source.",
      files: [...new Set(refs.map((r) => r.file))],
    };
  }
  const incoming =
    /^(who|what|which files?|what files?) (?:directly )?imports? |^what depends on |^how many files import /.test(
      q,
    );
  const outgoing = /^what does .+ import\??$/.test(q);
  if (!incoming && !outgoing) return;
  const file =
    graph.files.find((f) =>
      q.split(/\s+/).some((w) => w.replace(/[?.!]$/, "") === f.toLowerCase()),
    ) ?? (/\b(it|this|selected)\b/.test(q) ? active : undefined);
  if (!file) return;
  const files = [
    ...new Set(
      graph.edges
        .filter((e) => (incoming ? e.to : e.from) === file && e.from !== e.to)
        .map((e) => (incoming ? e.from : e.to)),
    ),
  ];
  return {
    text:
      file +
      (incoming
        ? " has " + files.length + " direct importers"
        : " imports " + files.length + " local files") +
      (files.length ? " — " + files.join(", ") : "."),
    files,
  };
}
