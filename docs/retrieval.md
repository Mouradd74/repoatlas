# Retrieval and trust boundaries

RepoAtlas can answer graph questions offline. **Search code** uses SQLite. **Ask** with a configured key can send data to OpenRouter. The UI labels graph, search, AI and cached results. AI results show the intent, chat model, retrieval method and any model fallback.

## From a question to an answer

1. The browser resolves known graph questions locally. Other questions reach FastAPI. The server validates the snapshot and file, retrieves FTS5 candidates and scores filename tokens and matching HTTP routes. It favors distinct paths in the first four results. For new snapshots it promotes one matching declaration from an indexed Python or JS/TS class, function or method. Older snapshots require a fresh scan.
2. For an AI request, the server checks the question, selected path, previous exchange and candidate text. It checks the answer cache before spending money. A changed vector count invalidates earlier answers.
3. The embedding request contains the question and up to twelve uncached candidate paths and excerpts. SQLite ranks all available vectors in this snapshot by cosine distance. The initial ranking combines the nearest vector and the leading keyword result. Explicit identifiers in the selected file can reserve two of the four chat slots for the declaration and following excerpt. Both are screened again. On embedding failure, chat can use keyword matches.
4. The chat model receives the question, intent, selected path, up to 750 characters of prior context and up to four numbered excerpts. It can return an empty list if evidence is insufficient. The UI builds GitHub links from validated excerpt IDs and the pinned commit.
5. A provider error or invalid answer triggers one attempt with the other configured model. If neither produces valid output, the user sees local evidence. The two models use the same OpenRouter account, so a gateway outage can affect both.

| Rule in priority order | First choice |
| --- | --- |
| Debugging or architecture | OPENROUTER_COMPLEX_MODEL |
| Dependency or implementation with comparison, tracing, why, or more than 24 words | OPENROUTER_COMPLEX_MODEL |
| Other dependency and implementation questions | OPENROUTER_MODEL |

The classifier uses English patterns. The defaults are openai/gpt-4.1-mini for complex questions and openai/gpt-4o-mini for routine ones. Both must support JSON output.

## Indexing and spend

Scanning never triggers paid indexing. To embed all eligible excerpts, substitute the ID from the workspace URL for SCAN_ID. This sends source to OpenRouter and may incur charges.

```sh
docker compose exec api python -m backend.admin embed SCAN_ID
docker compose exec api python -m backend.admin usage
```

Refresh the repository and rerun the first command with its new ID. The cache key includes repository, model and a digest of the path and text. A line shift alone preserves a matching chunk. Changed chunk boundaries or renames may require new embeddings. Batches contain up to 32 excerpts. Completed batches survive interruptions. Cleanup removes reusable vectors after seven days without reuse. Excluded, unsupported and truncated source limits coverage.

The shared UTC-day allowance defaults to $1. Before every provider call, including retries and manual indexing, SQLite reserves $0.01 for embeddings or $0.05 for chat inside a write transaction. Reported costs replace reservations. Unknown costs and interrupted requests retain their reservations. The usage command groups calls, reported tokens and charged or reserved dollars by model. Tune ATLAS_DAILY_USD, ATLAS_EMBED_USD and ATLAS_CHAT_USD in .env. Set the daily allowance to zero to block new calls. An actual charge can exceed a reservation. Use a provider-side spending limit for a firm ceiling.

## Threat model

Public source, comments, paths, questions, history and model output are untrusted. The scanner reads code without executing repository programs. The model has no tools, shell or access to the server environment. The API screens normalized inputs for common override instructions, role markers and credential patterns. Suspicious chunks stay out of both paid indexing and chat. The response validator rejects malformed claims, missing citations, invalid IDs, common links, markup and suspicious text. React renders plain text.

These checks can miss obfuscated instructions, split secrets or misleading claims. They can also exclude legitimate code. Citation checks establish that the cited excerpt exists. Review its meaning before relying on an answer. Keep this unauthenticated app on loopback and use public repositories suitable for sharing with the provider.

## Reproduce the file retrieval evaluation

For the current three-way comparison, live pilot and load exercise see [measured results](results.md). The two-arm report below predates declaration lookup. Use a fresh cache after upgrading the scanner.

Use the native Python environment and Node dependencies from [setup](backend.md#native-setup). The paired runner creates a disposable SQLite database and selects one pinned repository at a time. No Redis, provider key or running service is needed. The first command fetches public GitHub files into a fresh local cache. The next uses only that cache. Keep the cache outside version control because it contains source.

```sh
cache=$(mktemp -d)
python -m backend.benchmark --cache "$cache" --check > "$cache/first.json"
python -m backend.benchmark --cache "$cache" --offline --check > "$cache/replay.json"
cmp "$cache/first.json" "$cache/replay.json"
```

See [case definitions](../backend/evaluate.py) and [recorded results](benchmark.json) for commit IDs, snapshot hashes, coverage and ranks in case order. The observed run used Python 3.12.13, SQLite 3.53.1 and Node 26.14.0 on macOS. Replay matched byte for byte. GitHub quotas, parser versions, locale and SQLite versions can affect independent runs. Never reuse an existing cache directory for a fresh download.

## Paired offline results

Both arms share stemming, stop words, prefix queries, FTS5 candidates, README.md fallback context and row ID tie breaking. The baseline keeps SQLite FTS5 rank order. The second arm adds filename and route scoring and promotes distinct paths. A hit requires the one labeled file among the first k excerpts. MRR@4 averages the reciprocal of the first matching position with zero for misses. The total weights each question equally. Each cell shows baseline → reranked.

| Repository | Hits@1 | Hits@4 | MRR@4 |
| --- | ---: | ---: | ---: |
| thesis, 8 tuning questions | 2 → 7 | 5 → 8 | 0.3750 → 0.9062 |
| RepoAtlas, 5 | 2 → 1 | 4 → 4 | 0.6000 → 0.5000 |
| Click, 5 | 1 → 2 | 2 → 4 | 0.3000 → 0.5667 |
| Requests, 5 | 1 → 2 | 4 → 4 | 0.4333 → 0.5667 |
| Additional 15 only | 4 → 5 | 10 → 12 | 0.4444 → 0.5444 |
| All 23 | 6 → 12 | 15 → 20 | 0.4203 → 0.6703 |

Three misses remain in both arms. RepoAtlas intent classification missed backend/policy.py, Click isolation missed src/click/testing.py and Requests digest authentication missed src/requests/auth.py. The worker question dropped from first to second for RepoAtlas. Click help formatting dropped from second to third. The earlier thesis-only baseline used different preprocessing and is not directly comparable.

The sample favors English and Python, includes a mixed TypeScript project, and has only one target per question. Another relevant file can score as a miss. The scanner omitted one thesis file. This does not measure line accuracy, answer quality or live model performance. No paid embeddings or chat were used. The offline report does not measure hybrid retrieval, provider fallback or cost under load.

The runner stops on a missing target or incomplete download. The optional check also fails below 50% hits at four on any repository or if reranked aggregate hits fall below FTS5. CI checks the saved report arithmetic and pinned case counts without network downloads. Rerun the paired benchmark separately after changing ranking. A single existing pinned snapshot can also be evaluated with `python -m backend.evaluate SCAN_ID`. The separate hybrid option requires an index and incurs provider charges.
