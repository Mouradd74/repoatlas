# RepoAtlas

[![CI](https://github.com/Mouradd74/repoatlas/actions/workflows/ci.yml/badge.svg)](https://github.com/Mouradd74/repoatlas/actions/workflows/ci.yml)

**If I change this file, what else should I test?** RepoAtlas turns a public JavaScript or TypeScript repository into a rotatable map. Select any module to see its dependencies, follow imports to their exact lines on GitHub, and trace the files that depend on it.

![RepoAtlas showing the eight direct and indirect importers of data/db.ts in the example storefront](docs/explorer.png)

## Try it locally

Use Node.js 24 and npm. The sample graph works offline after installation. GitHub analysis needs a network connection. Both work without an AI key.

```sh
git clone https://github.com/Mouradd74/repoatlas.git
cd repoatlas
npm ci --ignore-scripts
npm run build
npm start
```

Open [the explorer](http://127.0.0.1:4173). Select **data/db.ts** in the sample storefront. Three modules import it directly, but the reverse traversal reaches eight files. Select **api/orders.ts** to investigate one path. Drag the background to rotate the view.

Switch to **Insights** to see the five most imported files and inspect groups of mutually reachable modules. The counts exclude self-imports, while a file importing itself still appears as a cycle. These metrics describe the scanned files only.

Choose **Folders** to cluster by top-level directory, or **Imports** to pull linked modules together. Mint lines lead to dependencies of the selected file. Orange lines lead to its importers. The file list remains available when a label would overlap another node.

Press **Analyze** to scan RepoAtlas itself. Choose **server/github.ts** and follow the line link beside **server/analyze.ts**. The link stays on the scanned revision even if the default branch changes.

## Ask a question

Press **Ask** or Enter to get an answer. Try “What is the most imported file?” followed by “Who imports it?” The first question counts distinct direct importers locally and selects the winner when there is no tie. Counts include tests and type imports. Repositories change, so each answer applies to the scanned revision.

For implementation questions such as “How does this project resolve imports?”, **Ask** uses OpenRouter and displays cited lines. It includes the selected file path, graph metadata and up to 750 characters from the previous exchange. **Clear** resets the conversation. Use **Search code** for local results without a provider call.

## Architecture views

**Hierarchy** places importing modules above their dependencies. Cyclic groups share a level. Click a file to highlight its links and inspect its callers.

![Hierarchy and a direct answer from a 21-file snapshot](docs/hierarchy.png)

**Infrastructure** connects source files to detected route registrations, HTTP calls, URL host references and selected database client imports. Line links open the scanned revision. These are static clues. Test fixtures, links and unused code can appear, while dynamically configured services can be missed. The diagram cannot verify deployment or network traffic.

![Infrastructure references in the same snapshot](docs/infrastructure.png)

## How it works

```mermaid
flowchart LR
  UI[React + SVG] -->|Repository| API[Express]
  API -->|Resolve HEAD| GH[GitHub]
  GH -->|Pinned files| Parser[TypeScript parser]
  Parser -->|Edges with line numbers| Store[In-memory graphs]
  Store --> UI
  Store --> Search[Local excerpt search]
  Search --> UI
  Search -. Explicit opt-in .-> AI[OpenRouter]
  AI --> Validation[Check citation IDs]
  Validation --> UI
```

- [Snapshot loader](server/github.ts) resolves a commit before fetching files with six workers. It reads public source as text and never executes repository code.
- [Parser](server/analyze.ts) walks syntax trees to distinguish literal imports from comments and strings. Repeated edges keep the first line.
- [Impact traversal](src/metrics.ts) follows reverse edges with a visited set so cycles terminate. A static dependency marks a candidate for testing. It cannot prove a runtime failure.
- [Renderer](src/MapView.tsx) projects Three.js vectors into SVG. The [layout](src/layout.ts) balances repulsion against import links or folder anchors in two dimensions, then adds depth for rotation. Distance is a visual aid. Only edges establish dependencies.

## Find code and check the evidence

After analyzing RepoAtlas, enter **Where are strongly connected components detected?** in the question box and click **Search code**. Open an excerpt to inspect its code, jump to the corresponding lines on GitHub, or select the file in the map.

![A local search for strongly connected components in RepoAtlas](docs/search.png)

**Search code** runs locally. The [retriever](server/search.ts) splits camel-case identifiers, gives rare terms more weight and slightly favors the selected file. It previews up to 12 candidates, including fallback context for weak matches. Each excerpt spans at most 18 lines and 900 characters. Longer individual lines are truncated.

**Ask** for general code questions or **Explain with OpenRouter** after previewing sends the question and previewed paths and excerpts to the [embeddings endpoint](https://openrouter.ai/docs/api/reference/embeddings). The server orders the shortlist by cosine similarity to the question and sends up to four excerpts with the question to a chat model. Semantic ranking cannot recover a file absent from the shortlist.

The [citation validator](server/assistant.ts) rejects claims with missing or out-of-range source IDs. The app builds links from the scanned revision, path and line range. A valid link confirms the excerpt exists. Read it to verify the model’s interpretation.

The demo supports local graph questions. Analyze a repository to enable code search and source explanations.

### Optional provider setup

Copy `.env.example` to `.env` if you do not already have one. Set `OPENROUTER_KEY`, then restart the server. The defaults are `openai/text-embedding-3-small` and `openai/gpt-4o-mini`. Override them with `OPENROUTER_EMBEDDING_MODEL` and `OPENROUTER_MODEL`. Use a chat model supporting JSON output. Provider calls can incur charges. Review the preview before sharing code.

## Scope and trade-offs

- Local use only. The server binds to 127.0.0.1 and keeps the ten most recent graphs and their source excerpts in memory. Public hosting would need authentication and spending controls.
- Each scan takes the first 60 eligible files in GitHub tree order, up to 64,000 bytes each. The skipped count covers oversized and over-limit candidates after exclusions. A partial graph can miss callers. Truncated trees are rejected.
- Relative imports, re-exports, literal dynamic imports and CommonJS require calls are supported. Package aliases, computed paths and full bundler resolution are outside this version. Type-only imports count as links.
- Anonymous GitHub quotas and a 30-second fetch timeout can interrupt scans.

## Verification

`npm run check` checks types and formatting. `npm test` runs parser, traversal and mocked integration tests without credentials. With the server running and Chrome installed, run `npm run e2e` to exercise the built UI. [CI](.github/workflows/ci.yml) uses Chromium.
