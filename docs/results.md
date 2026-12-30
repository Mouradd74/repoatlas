# Retrieval, live answers and load testing

## Independent file retrieval

The [110 cases](../backend/independent.json) cover ten public repositories outside the initial four. Each repository has eleven hand-written questions. Ranking rules were committed in f8bde4d before scoring. The benchmark and case labels were frozen in befab21. The questions mix exact identifiers with descriptions. This is a developer-authored evaluation, with no independent human labeling panel.

| Offline retrieval method | Hit@1 | Hit@4 | MRR@4 |
| --- | ---: | ---: | ---: |
| SQLite FTS5 | 51/110 | 81/110 | 0.5742 |
| Previous filename, endpoint and diversity scoring | 60/110 | 96/110 | 0.6720 |
| Previous scoring plus declaration lookup | 90/110 | 104/110 | 0.8712 |

All three use the same pinned text, candidate preprocessing and fallback. The declaration index can recover hits outside the FTS candidate set. A hit means one of the first k excerpts belongs to the labeled file. The reciprocal rank uses the first such excerpt, with zero beyond four. These metrics do not establish exact line or answer correctness.

| Repository | Previous Hit@4 | With symbols | Remaining miss IDs, 1-based |
| --- | ---: | ---: | --- |
| Flask | 10 | 11 | — |
| HTTPX | 10 | 11 | — |
| Jinja | 9 | 10 | 5 |
| Rich | 11 | 11 | — |
| Pydantic | 8 | 11 | — |
| Express | 11 | 11 | — |
| Axios | 10 | 10 | 3 |
| Ky | 8 | 8 | 5, 7, 10 |
| Zustand | 11 | 11 | — |
| Immer | 8 | 10 | 10 |

Ky's hook registration fell outside four. Other misses cover undefined template values, XHR, timeout cancellation, retry normalization and an exported function. Across all questions eight ranks got worse. Declaration lookup can crowd out helpful call sites. Re-exports, aliases and anonymous callbacks remain weak spots.

The first scan excluded Pydantic's package behind documentation. Before scoring, source directories were prioritized within the existing limits. Indexing included every labeled file but still omitted 3,046 eligible files from Pydantic, 231 from Axios and 19 from Rich. This tests the retrievable subset. On the separate [23 development cases](symbol-regression.json), top-four hits rose from 20 to 23 and MRR@4 from 0.6703 to 0.9022. All three original misses were recovered.

### Replay

Install [native dependencies](backend.md#native-setup). No database service or provider key is needed. The first run downloads public files. The second uses only the local cache. The cache contains code and must stay out of Git. Use a different empty directory to run the development suite without the independent flag.

```sh
cache=$(mktemp -d)
python -m backend.benchmark --independent --check --cache "$cache" > "$cache/initial.json"
python -m backend.benchmark --independent --check --cache "$cache" --offline > "$cache/replay.json"
cmp "$cache/initial.json" "$cache/replay.json"
```

The [recorded report](independent.json) includes revisions, snapshot hashes, coverage and individual ranks. Both suites replayed identically on the same machine. Case differences in GitHub owner names, parser versions and locale may change hashes across fresh downloads. CI validates report arithmetic and fixture counts. It does not redownload repositories or run paid evaluation.

## Live OpenRouter pilot

Six [fixed Flask cases](../evaluation/pilot.py) were submitted twice through FastAPI against public revision 49943b5a94413a530761350f04e896f76e8d620e. Each used the relevant module as the selected file. Each run made six embedding and six GPT-4o-mini chat calls, with no provider fallback or full-repository embedding. The second run reused the same questions after a context fix. Treat it as a retest on development cases.

| Manually checked measure | Initial | Retest |
| --- | ---: | ---: |
| Exact factual answers | 3/5 | 4/5 |
| Factual answers with direct citation support | 3/5 | 3/5 |
| Correct abstentions on missing evidence | 1/1 | 1/1 |
| Unsupported guesses about a concrete default | 1 | 0 |
| Reported tokens | 15,346 | 15,699 |
| Reported USD | 0.00116067 | 0.00117717 |
| USD per submitted question including abstention | 0.00019345 | 0.00019620 |

A factual pass requires the requested key, default, behavior or call. A direct citation pass also requires the returned passage to establish it. The cookie name, template attribute and HTTP-only key passed both checks. Initially the model speculated about an empty prefix. The retest correctly named FLASK but cited a test instead of the defining signature. Both answers to the dispatch question omitted the required dispatch_request call. The lines cited were insufficient. Neither run invented an uptime number. A valid citation index alone cannot establish support. The small sample cannot estimate a general hallucination rate.

The fix reserves space for the selected declaration and its following excerpt, screens both, and still caps chat at four excerpts. The total reported spend was $0.00233784. The production rate limiter and $1 daily guard remained active. The local ledger deltas include all calls in the measurement interval. Run in isolation to avoid attribution errors. The opt-in script requires a fresh public Flask snapshot on stdin, a running API container, a configured key and explicit paid confirmation. It creates a temporary job and removes it afterward. It keeps private review files with generated claims and line references in the container until recreation. Paid runs are excluded from CI, the demo and routine benchmark commands.

## Isolated load exercise

Run `docker compose -f compose.load.yaml up --force-recreate --build --abort-on-container-exit --exit-code-from exercise`. The project uses a private internal network, a temporary SQLite file, Redis without persistence, no key and zero daily allowance. No ports are published. The synthetic scanner sleeps 75 ms and produces 80 files with eight excerpts each. HTTPX drives FastAPI in process. Redis, Celery with two threads, SQLite indexing and rate limits are real. This excludes sockets, TLS, GitHub fetches and model latency.

| Concurrent searches | Requests | Requests/s | p50 ms | p95 ms | p99 ms |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 96 | 246.0 | 3.77 | 5.57 | 9.56 |
| 8 | 96 | 406.2 | 17.39 | 38.24 | 45.74 |
| 24 | 96 | 277.6 | 67.42 | 180.72 | 193.52 |

Twelve concurrent submissions with workers paused filled eight queue slots and returned four HTTP 429 responses. A repeat reused a job. All eight completed 369 ms after worker startup. A separate burst of 70 requests from one simulated client returned 60 successes and ten throttles with retry headers. The first run retained only 343 of 371 traces. Serializing writes within the API process recovered all 371 in the [recorded rerun](load.json). Multiple processes can still contend. Above eight concurrent requests in this short run, throughput fell and latency increased. These are single-host observations, not service guarantees.
