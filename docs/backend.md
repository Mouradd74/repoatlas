# Running RepoAtlas

The default backend runs on one host. FastAPI and Celery share the same SQLite file. Redis holds the queue, short-lived result pointers and request counters. The scanner is still TypeScript with an isolated Python AST helper.

## Native setup

Use Python 3.12 with SQLite extension loading, Node.js 24, npm and Redis 7.4. Run these commands in the repository root.

```sh
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
npm ci --ignore-scripts
npm run build
python -m alembic upgrade head
mkdir -p var/redis
redis-server --bind 127.0.0.1 --port 16379 --dir "$PWD/var/redis" --appendonly yes
```

In a second terminal, activate the environment and run `npm run worker`. In a third, activate it and run `npm start`. The API runs migrations before accepting traffic. Set REDIS_URL or ATLAS_DB in the environment of **both** processes to change the defaults. Only the API needs OpenRouter settings.

Check [storage health](http://127.0.0.1:4173/api/health) and [API docs](http://127.0.0.1:4173/api/docs). Health checks the database and broker connection. Check worker availability separately with `celery -A backend.queue:celery inspect ping`.

For the original in-memory prototype, use `npm run start:memory` instead of the worker and API. It supports local search only and has no durable state or Redis throttling.

## Request lifecycle

1. POST `/api/map` with `{"repo":"Mouradd74/thesis"}`. Include `"refresh":true` to bypass the two-minute ready cache. Concurrent requests for one repository share an active job.
2. Poll GET `/api/jobs/{id}` while the status is 202. A 200 response contains the graph and revision. The browser saves the ID in its URL fragment. Anyone with access to this local API and an ID can read that public snapshot.
3. POST `/api/search` with the job ID, an indexed file path and a question. FTS5 searches only that job. Explicit AI requests embed up to twelve candidates, reuse matching vectors across scans of the same repository, and rank by cosine distance. Answers are cached per snapshot and request fingerprint. Provider-reported token and cost values are recorded when available.
4. If the embedding request fails, the chat model can use the lexical shortlist. On chat errors or invalid citations the API tries a second model before returning local excerpts. See [retrieval and trust boundaries](retrieval.md). If Redis is offline, existing local searches remain available and new scans and paid API requests are blocked.

## Limits and storage

| Operation | Default |
| --- | --- |
| Scan submissions, including cache hits | 5 per hour per client IP |
| Search requests, including AI | 60 per minute per client IP |
| AI explanations | 15 per hour per client IP |
| Queued plus running jobs | 8 total, 2 worker slots |
| Job expiry | 4 minutes queued, stale after 5 minutes |
| Snapshot access | 24 hours |

Redis uses fixed windows. A 429 response includes Retry-After in seconds. Loopback clients share limits. The API ignores forwarded addresses. The default database is `var/atlas.sqlite`. Graphs, source excerpts, vectors and cached responses are stored locally in plaintext. Expired rows are removed on new scan submissions or by `python -m backend.admin cleanup`. The usage ledger is retained separately. Worker failures require resubmitting the repository.

## Backup and restore

Run `python -m backend.admin backup var/checkpoint.sqlite` to create a new SQLite online backup with integrity verification. The command refuses to overwrite an existing file. For recovery, stop the API and worker, copy a verified backup to a fresh path, set ATLAS_DB to that path, run migrations and restart both processes. Use a fresh queue namespace if restoring older data. Avoid copying a live WAL database file directly.

Docker Compose keeps data in named volumes. Use `docker compose down` to stop the stack while retaining data. Keep the database volume on local storage. Multi-host workers are outside this design.

## Local operations

Open **Insights → Operations** or GET `/api/operations` on the FastAPI server. The view covers this installation across all repositories. The memory-only server does not implement it.

- POST requests to `/api/search` and `/api/map` receive a random `X-Request-ID` and `Server-Timing` for app, lookup, embeddings and chat. Each trace is scoped through a context variable. The browser, queued scan work, polling, telemetry write and response transfer are outside the measured interval. Ranking includes local vector work. Chat includes response validation and any retry.
- Activity covers up to 10,000 requests in the trailing 24 hours. The API returns the ten most recent traces, search and submission counts, and nearest-rank p50 and p95 in milliseconds. Errors and throttled submissions are included. The timestamp is in Unix seconds. API reads, demo interactions and in-browser graph answers create no trace.
- The AI fallback fraction counts each completed explanation once if it used keyword recovery, attempted a second model, reached the budget limit or fell back to local results. Its denominator covers AI, cache, blocked, budget and local fallback outcomes. Replaying a cached response records no new retry. Model retries and keyword recovery can overlap.
- The UTC-day ledger includes web and batch calls. Reported costs replace holds. Legacy rows from before migration 003 have unknown reconciliation status. The panel includes them in budget used. Missing token counts remain unknown. The allowance remains an estimate.
- Activity stores generated IDs, fixed labels, timings, counts, flags and HTTP status only. It excludes bodies, headers, IPs, repository and file names, model output and credentials. Docker and npm startup disable Uvicorn access logs. Keep reverse proxy logging disabled or separately sanitized. Application snapshots, answer caches and the usage ledger have separate retention policies.
- SQLite prunes old activity on subsequent writes. A short lock timeout can drop a trace without losing the answer. Counts are operational signals, unsuitable for billing. Health checks do not write activity. Keep the service on loopback because the aggregate view has no account boundary.

Back up SQLite before applying the migration. Use the same application version for migrations, worker and API. A 002 database upgrades automatically on Compose startup. Rolling the schema back discards activity and the reconciliation labels.
