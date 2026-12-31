import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { reportImpact } from "../src/graphDiff";
import { impactMarkdown } from "../src/impactMarkdown";
import { load } from "./github";

const run = promisify(execFile);

function pullRequest(input: string) {
  const match = input.match(
    /^https:\/\/github\.com\/([a-z\d-]{1,39}\/[a-z\d_.-]{1,100})\/pull\/([1-9]\d*)\/?$/i,
  );
  if (!match || /^\.+$/.test(match[1].split("/")[1])) {
    throw new Error("Provide a GitHub pull request URL.");
  }
  return { repository: match[1], number: match[2] };
}

async function ghJson(args: string[]) {
  const { stdout } = await run("gh", args, {
    timeout: 25_000,
    maxBuffer: 8 * 1024 * 1024,
  });
  return JSON.parse(stdout);
}

const revision = /^[a-f0-9]{40}$/;

try {
  const [url, ...args] = process.argv.slice(2);
  if (args.length && (args.length !== 1 || args[0] !== "--markdown")) {
    throw new Error("Usage: npm run pr-impact -- PR_URL [--markdown]");
  }
  const { repository, number } = pullRequest(url ?? "");
  const pr = await ghJson([
    "pr",
    "view",
    number,
    "--repo",
    repository,
    "--json",
    "url,baseRefOid,headRefOid,isCrossRepository,changedFiles",
  ]);
  if (pr.isCrossRepository) {
    throw new Error(
      "This command currently supports same-repository pull requests.",
    );
  }
  if (![pr.baseRefOid, pr.headRefOid].every((sha) => revision.test(sha))) {
    throw new Error("GitHub did not return full commit IDs.");
  }
  const range = await ghJson([
    "api",
    "repos/" +
      repository +
      "/compare/" +
      pr.baseRefOid +
      "..." +
      pr.headRefOid +
      "?per_page=1",
  ]);
  const baseSha = range.merge_base_commit?.sha;
  if (
    !revision.test(baseSha) ||
    !Array.isArray(range.files) ||
    range.files.length >= 300
  ) {
    throw new Error(
      "GitHub did not return a complete comparison for this pull request.",
    );
  }
  if (pr.changedFiles !== range.files.length) {
    throw new Error(
      "GitHub returned inconsistent changed-file counts. Try again.",
    );
  }
  const changed = range.files.flatMap(
    ({
      filename,
      previous_filename,
    }: {
      filename: string;
      previous_filename?: string;
    }) => (previous_filename ? [previous_filename, filename] : [filename]),
  );
  const [base, head] = await Promise.all([
    load(repository, undefined, baseSha),
    load(repository, undefined, pr.headRefOid),
  ]);
  const report = reportImpact(base.graph, head.graph, changed);
  console.log(
    args.length
      ? impactMarkdown(pr.url, report)
      : JSON.stringify({ pullRequest: pr.url, ...report }, null, 2),
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
