# Retrieval and trust boundaries

RepoAtlas can answer graph questions offline. **Search code** uses SQLite. **Ask** with a configured key can send data to OpenRouter. The UI labels graph, search, AI and cached results. AI results show the intent, chat model, retrieval method and any model fallback.

## From a question to an answer

1. The browser resolves known graph questions locally. Other questions reach FastAPI. The server validates the snapshot and file, retrieves FTS5 candidates and scores filename tokens and matching HTTP routes. It favors distinct paths in the first four results.
2. For an AI request, the server checks the question, selected path, previous exchange and candidate text. It checks the answer cache before spending money. A changed vector count invalidates earlier answers.
3. The embedding request contains the question and up to twelve uncached candidate paths and excerpts. SQLite ranks all available vectors in this snapshot by cosine distance. The final four include both the nearest vector and the leading keyword result. On embedding failure, chat can use keyword matches.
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

Analyze Mouradd74/thesis at revision 8bee2106f6cb392fa56e5e071e70462b1c31f6ab. The evaluator rejects other snapshots. The first command is local. The second requires indexing and spends credits on query embeddings.

```sh
docker compose exec api python -m backend.evaluate SCAN_ID
docker compose exec api python -m backend.evaluate SCAN_ID --hybrid
```

The eight questions in [evaluate.py](../backend/evaluate.py) each have one expected file. A hit means that file appeared within four excerpts. MRR@4 averages the reciprocal of its first rank, with zero for misses.

| Local search on the same isolated thesis snapshot | Hits at four | MRR at four |
| --- | --- | --- |
| Original keyword ranking | 5/8 | 0.292 |
| Filename, route and diversity scoring | 8/8 | 0.906 |

These are development questions used during tuning. They measure file discovery only. FTS5 corpus statistics may change ranks when more snapshots share the database. Live model quality and hybrid gains remain unmeasured.
