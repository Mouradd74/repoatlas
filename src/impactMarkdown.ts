import type { reportImpact } from "./graphDiff";

type ImpactReport = ReturnType<typeof reportImpact>;

function code(value: string): string {
  const flat = value.replace(/[\r\n]/g, " ");
  const ticks = Math.max(
    0,
    ...(flat.match(/`+/g) ?? []).map((run) => run.length),
  );
  const fence = "`".repeat(ticks + 1);
  return fence + " " + flat + " " + fence;
}

export function impactMarkdown(pr: string, report: ImpactReport): string {
  const { impact, omitted } = report;
  const rows = [
    "## Dependency impact",
    "",
    "Pull request " + pr,
    "",
    "- Changed paths provided or inferred: " + impact.changedFiles.length,
    "- Other indexed importers at the head: " + impact.head.length,
    "- Other indexed importers at the merge base: " + impact.base.length,
    "- Changed paths absent from both scans: " + impact.unindexed.length,
    "- Files omitted from scanning: " +
      omitted.base +
      " at the base, " +
      omitted.head +
      " at the head",
    "",
    "### Suggested tests",
    "",
  ];
  if (!impact.suggestedTests.length) {
    rows.push("No indexed test matched the static import paths.");
  }
  for (const candidate of impact.suggestedTests) {
    const why =
      candidate.evidence === "changed-test"
        ? "changed in this comparison"
        : candidate.path.map(code).join(" → ");
    rows.push("- " + code(candidate.file) + " · " + why);
  }
  rows.push(
    "",
    "Review alongside the PR diff and your test suite. The report uses static imports and scan coverage.",
  );
  return rows.join("\n");
}
