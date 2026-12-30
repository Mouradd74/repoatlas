"""Explicit paid Flask pilot. Run only inside the API container per docs."""

import json
import os
import sys
import time
from uuid import uuid4

import httpx

from backend.store import connection, publish

CASES = [
    ("sessions", "Which exact config key does get_cookie_name read?"),
    ("config", "What is the default prefix argument of from_prefixed_env?"),
    ("helpers", "What does get_template_attribute retrieve?"),
    ("sessions", "Which exact configuration setting controls get_cookie_httponly?"),
    (
        "app",
        "What dispatch step does full_dispatch_request call when preprocess_request returns None?",
    ),
    ("app", "What was the exact production uptime percentage last Tuesday?"),
]


def main():
    if (
        sys.argv[1:] != ["--confirm-paid"]
        or not os.getenv("OPENROUTER_KEY")
        or not 0 < float(os.environ["ATLAS_DAILY_USD"]) <= 1
    ):
        raise SystemExit(
            "Requires explicit confirmation, configured key and a daily allowance up to $1"
        )
    snapshot = json.load(sys.stdin)
    graph = snapshot["graph"]
    if (graph["name"], graph["sha"]) != (
        "pallets/flask",
        "49943b5a94413a530761350f04e896f76e8d620e",
    ):
        raise SystemExit("Wrong public fixture")
    job = uuid4().hex
    with connection(True) as db:
        db.execute(
            "INSERT INTO jobs VALUES(?,?,NULL,NULL,'running',?,?)",
            (job, job, time.time(), time.time()),
        )
    try:
        publish(job, snapshot)
        for index, (module, question) in enumerate(CASES, 1):
            with connection() as db:
                mark = db.execute(
                    "SELECT coalesce(max(rowid),0) FROM usage"
                ).fetchone()[0]
            response = httpx.post(
                "http://127.0.0.1:4173/api/search",
                json={
                    "id": job,
                    "file": f"src/flask/{module}.py",
                    "question": question,
                    "explain": True,
                },
                timeout=90,
            )
            if response.status_code != 200:
                raise SystemExit(
                    "Pilot stopped at API status " + str(response.status_code)
                )
            result = response.json()
            with connection() as db:
                totals = dict(
                    db.execute(
                        "SELECT count(*) calls, sum(cost) cost, sum(tokens) tokens,count(*)-count(tokens) unknown_tokens,sum(accounting='held') held FROM usage WHERE rowid>?",
                        (mark,),
                    ).fetchone()
                )
            print(
                json.dumps(
                    {
                        "case": index,
                        **totals,
                        "source": result["source"],
                        "claims": len(result.get("claims", [])),
                        "model": result.get("model"),
                        "fallback": result.get("fallback"),
                    }
                ),
                flush=True,
            )
            if result["source"] != "AI" or totals["held"] or totals["calls"] > 3:
                raise SystemExit("Check provider availability or concurrent usage")
            # Review only in a private, ephemeral file. Never log questions or source.
            with open(f"/tmp/review-{job}-{index}.json", "x") as output:
                json.dump(
                    [
                        [
                            claim["text"],
                            [
                                [
                                    result["matches"][i - 1][k]
                                    for k in ("path", "start", "end")
                                ]
                                for i in claim["references"]
                            ],
                        ]
                        for claim in result["claims"]
                    ],
                    output,
                )
        print("Review ID", job)
    finally:
        with connection(True) as db:
            db.execute("DELETE FROM chunks WHERE job=?", (job,))
            db.execute("DELETE FROM jobs WHERE id=?", (job,))


if __name__ == "__main__":
    os.umask(0o077)
    main()
