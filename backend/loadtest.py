"""Container-only ASGI/Redis pressure test with deterministic scan fixtures."""

import asyncio
import json
import math
import os
import time
from collections import Counter
from pathlib import Path
from unittest.mock import patch

import httpx
from alembic import command
from alembic.config import Config
from celery.contrib.testing.worker import start_worker


def fixture(repo):
    time.sleep(0.075)
    files = [f"lib/component_{i}.py" for i in range(80)]
    return {
        "graph": {
            "name": repo,
            "sha": "a" * 40,
            "files": files,
            "inventory": [],
            "edges": [],
            "omitted": 0,
        },
        "parts": [
            {"path": path, "start": n, "end": n, "text": f"def process_{i}_{n}(): pass"}
            for i, path in enumerate(files)
            for n in range(1, 9)
        ],
        "symbols": [
            {"file": path, "line": n, "kind": "function", "name": f"process_{i}_{n}"}
            for i, path in enumerate(files)
            for n in range(1, 9)
        ],
    }


async def exercise():
    from . import api, queue
    from .store import connection

    if queue.cache.dbsize() != 0:
        raise RuntimeError("A fresh isolated broker is required")
    command.upgrade(Config("alembic.ini"), "head")

    async def call(client, url, payload):
        transport = httpx.ASGITransport(app=api.app, client=(f"192.0.2.{client}", 5000))
        async with httpx.AsyncClient(
            transport=transport, base_url="http://testserver"
        ) as session:
            return await session.post(url, json=payload)

    def submit(i):
        return call(i + 1, "/api/map", {"repo": f"load/project-{i}"})

    responses = await asyncio.gather(*(submit(i) for i in range(12)))
    accepted = [r.json()["id"] for r in responses if r.status_code == 202]
    rejected = [
        r
        for r in responses
        if r.status_code == 429 and r.headers.get("retry-after") == "15"
    ]
    assert len(accepted) == 8 and len(rejected) == 4
    assert queue.cache.llen("repoatlas") == 8
    assert (
        await submit(
            responses.index(next(r for r in responses if r.status_code == 202))
        )
    ).json()["id"] == accepted[0]
    assert queue.cache.llen("repoatlas") == 8
    with (
        patch.object(queue, "scan_source", fixture),
        start_worker(
            queue.celery,
            pool="threads",
            concurrency=2,
            perform_ping_check=False,
            loglevel="ERROR",
        ),
    ):
        start = time.perf_counter()
        while True:
            with connection() as db:
                done = db.execute(
                    "SELECT count(*) FROM jobs WHERE state='ready'"
                ).fetchone()[0]
            if done == 8:
                break
            if time.perf_counter() - start > 30:
                raise TimeoutError("Queue did not drain")
            await asyncio.sleep(0.02)
        drain = time.perf_counter() - start
    report = {
        "queued": 8,
        "overload_429": 4,
        "deduplicated": 1,
        "ready": done,
        "drain_ms": round(drain * 1000, 2),
        "search": [],
    }

    async def query(client, i):
        return await call(
            client,
            "/api/search",
            {
                "id": accepted[i % 8],
                "question": f"process_{i % 80}_2",
                "file": "lib/component_0.py",
                "explain": False,
            },
        )

    for level in (1, 8, 24):
        gate = asyncio.Semaphore(level)

        async def measured(i, limit=gate, group=level):
            async with limit:
                begin = time.perf_counter()
                response = await query(20 + group * 5 + i % 4, i)
                assert (
                    response.status_code == 200
                    and response.json()["matches"][0]["path"]
                    == f"lib/component_{i % 80}.py"
                )
                return (time.perf_counter() - begin) * 1000

        start = time.perf_counter()
        durations = sorted(await asyncio.gather(*(measured(i) for i in range(96))))
        rate = 96 / (time.perf_counter() - start)
        report["search"].append(
            {
                "concurrency": level,
                "requests": 96,
                "per_second": round(rate, 1),
                **{
                    f"p{p}_ms": round(durations[math.ceil(p * 0.96) - 1], 2)
                    for p in (50, 95, 99)
                },
            }
        )
    burst = await asyncio.gather(*(query(200, i) for i in range(70)))
    counts = Counter(r.status_code for r in burst)
    assert counts == {200: 60, 429: 10}
    assert all(int(r.headers["retry-after"]) > 0 for r in burst if r.status_code == 429)
    report["single_client_burst"] = dict(counts)
    with connection() as db:
        assert db.execute("SELECT count(*) FROM usage").fetchone()[0] == 0
        report["traces"] = db.execute("SELECT count(*) FROM activity").fetchone()[0]
    assert report["traces"] == 371, "Telemetry lost under contention"
    print(json.dumps(report, indent=2), flush=True)


if __name__ == "__main__":
    if (
        os.getenv("REDIS_URL") != "redis://broker:6379/0"
        or os.getenv("ATLAS_DB") != "/tmp/load.sqlite"
        or Path("/tmp/load.sqlite").exists()
        or os.getenv("OPENROUTER_KEY")
        or os.getenv("ATLAS_DAILY_USD") != "0"
        or not __debug__
    ):
        raise SystemExit("Use compose.load.yaml in a fresh isolated project")
    asyncio.run(exercise())
