# RepoAtlas

[![CI](https://github.com/Mouradd74/repoatlas/actions/workflows/ci.yml/badge.svg)](https://github.com/Mouradd74/repoatlas/actions/workflows/ci.yml)

**If I change this file, what else should I test?** RepoAtlas turns a public Python, JavaScript or TypeScript repository into a rotatable map. Select any module to see its dependencies, follow imports to their exact lines on GitHub, and trace the files that depend on it.

![RepoAtlas tracing a Python API to three ML modules alongside a cited answer](docs/workspace.png)

Press **⌘K** or **Ctrl+K** to jump to a file. Use **Direct links only** to focus on its immediate neighbors, then ask a question in the resizable side panel while keeping the graph in view.

[Try the five-step demo](docs/demo.md) · [Explore local request tracing](docs/backend.md#local-operations) · [Inspect paired retrieval results](docs/benchmark.json)

## Measured results

On 110 questions across ten additional repositories, declaration lookup found the expected file in the first four excerpts **104 times**, compared with 96 for the previous ranker and 81 for SQLite FTS5. MRR@4 reached 0.8712. In a separate six-question live pilot the retest answered four of five factual questions correctly and declined one unsupported question. Three factual answers had direct citation support.

[Review the misses, costs and load limits](docs/results.md) · [Run the static demo](docs/demo.md#static-recruiter-demo)

## Try it locally

No account required. The sample graph works offline after installation. GitHub scans need network access. Both work without an AI key. Use Docker Compose for the API, worker, migrations and Redis.

```sh
git clone https://github.com/Mouradd74/repoatlas.git
cd repoatlas
docker compose up --build
```

See [local setup and operations](docs/backend.md) for a native installation, rate limits, backups and recovery.

Open [the explorer](http://127.0.0.1:4173). Select **data/db.ts** in the sample storefront. Three modules import it directly, but the reverse traversal reaches eight files. Select **api/orders.ts** to investigate one path. Drag the background to rotate the view.

Switch to **Insights** to see the five most imported files and inspect groups of mutually reachable modules. The counts exclude self-imports, while a file importing itself still appears as a cycle. These metrics describe the scanned files only.

Choose **Folders** to cluster by top-level directory, or **Imports** to pull linked modules together. Mint lines lead to dependencies of the selected file. Orange lines lead to its importers. The file list remains available when a label would overlap another node.

Press **Analyze** to scan RepoAtlas itself. Choose **server/github.ts** and follow the line link beside **server/analyze.ts**. The link stays on the scanned revision even if the default branch changes.

## Ask a question

Press **Ask** or Enter to get an answer. Try “What is the most imported file?” followed by “Who imports it?” The first question counts distinct direct importers locally and selects the winner when there is no tie. Counts include tests and type imports. Repositories change, so each answer applies to the scanned revision.

For implementation questions such as “How does this project resolve imports?”, **Ask** uses OpenRouter and displays cited lines. It includes the selected file path, retrieved evidence and up to 750 characters from the previous exchange. **Clear** resets the conversation. Use **Search code** for local results without a provider call.

## Architecture views

**Hierarchy** places importing modules above their dependencies. Cyclic groups share a level. Click a file to highlight its links and inspect its callers.

![Hierarchy and a direct answer from a 21-file snapshot](docs/hierarchy.png)

**Infrastructure** connects source files to detected route registrations, HTTP calls, URL host references and selected database client imports. Line links open the scanned revision. These are static clues. Test fixtures, links and unused code can appear, while dynamically configured services can be missed. The diagram cannot verify deployment or network traffic.

![Infrastructure references in the same snapshot](docs/infrastructure.png)

## How it works

```mermaid
flowchart LR
  UI[React + SVG] -->|Repository| API[FastAPI]
  API -->|Request timings and outcomes| Activity[(SQLite activity)]
  Activity --> Ops[Insights / Operations]
  Store -->|Usage ledger| Ops
  API -->|Rate limits and job dispatch| Redis
  Redis --> Worker[Celery]
  Worker -->|Resolve HEAD| GH[GitHub]
  GH -->|Pinned files| Parser[TypeScript and Python parsers]
  Parser -->|Symbols and edges with line numbers| Store[(SQLite WAL)]
  Store --> API
  Store --> Search[FTS5 and sqlite-vec]
  Search --> UI
  Search -. Explicit opt-in .-> AI[OpenRouter]
  AI --> Validation[Check citation IDs]
  Validation --> UI
```

- [Snapshot loader](server/github.ts) resolves a commit before fetching files with eight workers. It reads public source as text and never executes repository code.
- [Parser](server/analyze.ts) walks syntax trees to distinguish literal imports from comments and strings. Repeated edges keep the first line.
- [Impact traversal](src/metrics.ts) follows reverse edges with a visited set so cycles terminate. A static dependency marks a candidate for testing. It cannot prove a runtime failure.
- [Renderer](src/MapView.tsx) projects Three.js vectors into SVG. The [layout](src/layout.ts) balances repulsion against import links or folder anchors in two dimensions, then adds depth for rotation. Distance is a visual aid. Only edges establish dependencies.

## Find code and check the evidence

After analyzing RepoAtlas, enter **Where are strongly connected components detected?** in the question box and click **Search code**. Open an excerpt to inspect its code, jump to the corresponding lines on GitHub, or select the file in the map.

![A local search for strongly connected components in RepoAtlas](docs/search.png)

**Search code** runs locally. The [retriever](backend/store.py) uses SQLite FTS5 prefix search, then fills remaining slots with selected-file context. It previews up to 12 candidates, including fallback context for weak matches. Each excerpt spans at most 18 lines and 900 characters. Longer individual lines are truncated.

**Ask** routes implementation, dependency, architecture and debugging questions to one of two chat models. It can send up to twelve candidates for embedding and four retrieved excerpts for chat. The assistant shows when an answer came from local analysis, AI or cache. Full-snapshot embedding is an explicit paid operation.

Before adding symbol lookup, across 23 questions on four pinned public repositories, the expected file appeared within four excerpts for **20/23** reranked searches and **15/23** FTS5 searches. Eight questions were used in development. [Review the misses, baseline and offline replay instructions](docs/retrieval.md#reproduce-the-file-retrieval-evaluation). This measures local retrieval only.

The [citation validator](backend/answers.py) rejects claims with missing or out-of-range source IDs. The app builds links from the scanned revision, path and line range. A valid link confirms the excerpt exists. Read it to verify the model’s interpretation.

The demo supports local graph questions. Analyze a repository to enable code search and source explanations.

### Optional provider setup

Copy `.env.example` to `.env` if you do not already have one. Set `OPENROUTER_KEY`, then restart the server. The defaults are `openai/text-embedding-3-small`, `openai/gpt-4o-mini` and `openai/gpt-4.1-mini`. See [.env.example](.env.example) for model overrides and spending controls. Use a chat model supporting JSON output. Provider calls can incur charges. Review the preview before sharing code.

## Scope and trade-offs

- Single-host local use. Snapshots expire after 24 hours. The app is account-free and restricted to public repositories. Do not expose it directly to the internet. Rate limits do not impose a hard monetary cap.
- The full GitHub tree is inventoried before downloading. The local scanner budgets 240 files, 256,000 bytes per file and 6 MB total across language groups. Truncated trees are rejected. **Scan coverage** lists skipped paths and reasons.
- Python imports, relative packages, common route decorators and selected library imports are extracted via the [Python AST helper](server/python_index.py). With an unavailable parser or malformed Python, source is searchable as text only. Dynamic imports and custom module paths may be unresolved.
- Markdown, SQL and selected configuration files are text-searchable. Model binaries remain metadata only. Repository content is never imported or deserialized as a model.
- TypeScript supports relative imports, re-exports, literal dynamic imports, CommonJS require calls and basic wildcard mappings from the root tsconfig. Type-only imports count as links. Full bundler resolution is outside this version.
- Two distinct repository scans can run at once. Identical requests share a job. Completed scans can be served from cache for two minutes. Each failed source download is retried once.
- Anonymous GitHub quotas and an 85-second scan fetch timeout can interrupt scans.

## Regression benchmark

Run `npm run benchmark` to check the [pinned mixed-language repository](https://github.com/Mouradd74/thesis/tree/8bee2106f6cb392fa56e5e071e70462b1c31f6ab) over the network without an AI key. The original scanner captured only 60 JavaScript and TypeScript files and missed the ML service.

| Check | Observed |
| --- | ---: |
| Files discovered | 128 |
| Indexed source, documentation and configuration | 101 |
| Python files indexed | 12 of 12 |
| JavaScript and TypeScript files indexed | 75 of 75 |
| Model artifacts cataloged without loading | 3 |
| FastAPI routes detected | 4 |
| Model modules imported by the API | 3 |

One oversized SQL file, nine excluded paths and seventeen metadata-only entries account for the remaining 27 files. The benchmark checks this snapshot separately from offline CI.

## Verification

Run `python -m pytest -q tests/test_backend.py` after building the UI. Set `ATLAS_TEST_REDIS=1` for the live Redis counter check.

`npm run check` checks types and formatting. `npm test` runs parser, traversal and mocked integration tests without credentials. With the server running and Chrome installed, run `npm run e2e` to exercise the built UI. [CI](.github/workflows/ci.yml) uses Chromium.

## Compare two snapshots

Use the scanner with two commit SHAs from the same public repository, then compare the resulting local JSON files.

```sh
node --import tsx server/scan.ts owner/repo BASE_SHA > base.json
node --import tsx server/scan.ts owner/repo HEAD_SHA > head.json
npm run compare -- base.json head.json
```

The comparison reports added and removed indexed files and imports. Moving an import to a different line leaves the dependency unchanged. The output includes both revisions and their omitted-file counts. A missed file can affect the reported differences, so inspect scan coverage before using them in a PR review. Renames appear as removals and additions. The scanner files contain source excerpts, so keep them local. No OpenRouter key is required.

The report also traces reverse imports in both revisions. Each affected file includes one shortest import chain to a change. This preserves callers of a removed file in the base report. The tool infers changes from added or removed files and imports. Pass explicitly edited paths after the snapshot arguments to include changes that leave imports untouched.

```sh
npm run compare -- base.json head.json src/shared.ts
```

This is a static estimate of affected files within each scan. PR lookup and automatic changed-file collection are later work.

When you have the commits locally, pass a Git change list to include edits that keep the same imports. Run the Git command in the checkout of the repository you scanned. Use an absolute output path if RepoAtlas is in a separate checkout.

```sh
git diff --name-only --no-renames -z BASE_SHA HEAD_SHA > changed-files.list
npm run compare -- base.json head.json --changed-from changed-files.list
```

Git separates paths with NUL bytes so filenames containing spaces or newlines stay intact. Rename detection is disabled to capture both sides as an addition and a removal.

### Report impact for a GitHub pull request

With GitHub CLI installed and signed in, run:

```sh
npm run pr-impact -- https://github.com/Mouradd74/repoatlas/pull/8
```

The command supports public, same-repository PRs below 300 changed files. It compares the PR head with the merge base and includes both paths for a rename. The report uses the same static coverage limits as a regular scan and prints JSON locally. No model call or GitHub comment is made.

The impact report includes suggested tests from recognizable test filenames. It includes changed tests and indexed tests linked to a change by an import chain. Base-revision evidence can suggest a surviving test after code is removed. Dynamic test dependencies and files outside scan coverage may be missed.

Pass `--markdown` after the PR URL to print a review summary with impact counts, scan coverage and suggested tests. Redirect it to a file to inspect it before sharing.
