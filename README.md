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

## How it works

```mermaid
flowchart LR
  UI[React + SVG] -->|Repository| API[Express]
  API -->|Resolve HEAD| GH[GitHub]
  GH -->|Pinned files| Parser[TypeScript parser]
  Parser -->|Edges with line numbers| Store[In-memory graphs]
  Store --> UI
  Store -. Optional question .-> AI[OpenRouter]
```

- [Snapshot loader](server/github.ts) resolves a commit before fetching files with six workers. It reads public source as text and never executes repository code.
- [Parser](server/analyze.ts) walks syntax trees to distinguish literal imports from comments and strings. Repeated edges keep the first line.
- [Impact traversal](src/metrics.ts) follows reverse edges with a visited set so cycles terminate. A static dependency marks a candidate for testing. It cannot prove a runtime failure.
- [Renderer](src/MapView.tsx) projects Three.js vectors into SVG. The [layout](src/layout.ts) balances repulsion against import links or folder anchors in two dimensions, then adds depth for rotation. Distance is a visual aid. Only edges establish dependencies.

## Optional AI

Copy `.env.example` to `.env`, set `OPENROUTER_KEY`, choose an available model with `OPENROUTER_MODEL`, then restart the server. After analyzing a repository, try asking “Which files import the parser and where?”

Only a submitted question triggers an OpenRouter call. The server sends the question and graph metadata, including paths, edges and line numbers. Source bodies stay out of the prompt. Provider charges may apply. Verify generated claims against the source links.

## Scope and trade-offs

- Local use only. The server binds to 127.0.0.1 and keeps the ten most recent graphs in memory. Public hosting would need authentication and spending controls.
- Each scan takes the first 60 eligible files in GitHub tree order, up to 64,000 bytes each. The skipped count covers oversized and over-limit candidates after exclusions. A partial graph can miss callers. Truncated trees are rejected.
- Relative imports, re-exports, literal dynamic imports and CommonJS require calls are supported. Package aliases, computed paths and full bundler resolution are outside this version. Type-only imports count as links.
- Anonymous GitHub quotas and a 30-second fetch timeout can interrupt scans.

## Verification

`npm run check` checks types and formatting. `npm test` runs parser, traversal and mocked integration tests without credentials. With the server running and Chrome installed, run `npm run e2e` to exercise the built UI. [CI](.github/workflows/ci.yml) uses Chromium.
