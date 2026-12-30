"""Request-local timings. Only fixed operation and outcome names reach disk."""

import logging
import math
import time
import threading
from collections import Counter
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass, field
from uuid import uuid4

from starlette.concurrency import run_in_threadpool
from starlette.responses import JSONResponse

from . import budget
from .store import connection


@dataclass
class Trace:
    operation: str
    id: str = field(default_factory=lambda: uuid4().hex)
    outcome: str = "ok"
    lookup: float = 0
    embeddings: float = 0
    chat: float = 0
    attempts: int = 0
    model_retry: bool = False
    lexical: bool = False


current: ContextVar[Trace | None] = ContextVar("activity", default=None)


def mark(outcome):
    if trace := current.get():
        trace.outcome = outcome


@contextmanager
def timed(stage):
    trace = current.get()
    if trace is None:
        yield
        return
    start = time.perf_counter()
    if stage == "chat":
        trace.attempts += 1
        trace.model_retry = trace.attempts > 1
    try:
        yield
    except budget.Exhausted:
        raise
    except Exception:
        if stage == "embeddings":
            trace.lexical = True
        raise
    finally:
        setattr(
            trace, stage, getattr(trace, stage) + (time.perf_counter() - start) * 1000
        )


_writer = threading.Lock()


def save(trace, status, duration):
    # Serialize this process's writes before competing for the SQLite writer.
    with _writer:
        _persist(trace, status, duration)


def _persist(trace, status, duration):
    now = time.time()
    with connection() as db:
        db.execute("PRAGMA busy_timeout=75")
        db.execute("BEGIN IMMEDIATE")
        db.execute("DELETE FROM activity WHERE created<?", (now - 86400,))
        db.execute(
            """INSERT INTO activity VALUES(?,?,?,?,?,?,?,?,?,?,?,?)""",
            (
                trace.id,
                now,
                trace.operation,
                status,
                trace.outcome,
                duration,
                trace.lookup,
                trace.embeddings,
                trace.chat,
                trace.attempts,
                trace.model_retry,
                trace.lexical,
            ),
        )
        db.execute(
            "DELETE FROM activity WHERE created <= (SELECT created FROM activity ORDER BY created DESC LIMIT 1 OFFSET 10000)"
        )


async def observe(req, next_call):
    operation = {"/api/search": "search", "/api/map": "scan"}.get(req.url.path)
    if not operation or req.method != "POST":
        return await next_call(req)
    trace = Trace(operation)
    token = current.set(trace)
    start = time.perf_counter()
    try:
        response = await next_call(req)
    except Exception:  # noqa: BLE001 - sanitize unexpected endpoint failures
        # Do not log exceptions that may contain bound SQL parameters or source.
        response = JSONResponse({"error": "Request failed."}, 500)
    finally:
        current.reset(token)
    duration = (time.perf_counter() - start) * 1000
    if response.status_code >= 400:
        trace.outcome = "limited" if response.status_code == 429 else "error"
    response.headers["X-Request-ID"] = trace.id
    response.headers["Cache-Control"] = "no-store"
    response.headers["Server-Timing"] = (
        f"app;dur={duration:.2f}, lookup;dur={trace.lookup:.2f}, embeddings;dur={trace.embeddings:.2f}, chat;dur={trace.chat:.2f}"
    )
    try:
        await run_in_threadpool(save, trace, response.status_code, duration)
    except Exception:  # noqa: BLE001 - telemetry must never break a successful request
        logging.getLogger(__name__).warning("Activity write unavailable")
    return response


def latency(rows):
    values = sorted(row["duration"] for row in rows)
    return {
        "count": len(values),
        **{
            f"p{p}": round(values[math.ceil(len(values) * p / 100) - 1], 2)
            if values
            else None
            for p in (50, 95)
        },
    }


def report():
    now = time.time()
    with connection() as db:
        rows = db.execute(
            "SELECT * FROM activity WHERE created>=? ORDER BY created DESC LIMIT 10000",
            (now - 86400,),
        ).fetchall()
        ledger = dict(
            db.execute(
                """SELECT count(*) calls,coalesce(sum(tokens),0) tokens,
            count(*)-count(tokens) missing_tokens, coalesce(sum(cost),0) total,
            coalesce(sum(CASE WHEN accounting='reported' THEN cost END),0) reported,
            coalesce(sum(CASE WHEN accounting='held' THEN cost END),0) held,
            coalesce(sum(CASE WHEN accounting='legacy' THEN cost END),0) legacy
            FROM usage WHERE created>=?""",
                (now - now % 86400,),
            ).fetchone()
        )
    searches = [r for r in rows if r["operation"] == "search"]
    asks = [
        r
        for r in rows
        if r["outcome"] in ("ai", "cache", "local_fallback", "budget", "blocked")
    ]
    fallback = sum(
        bool(
            r["model_retry"]
            or r["lexical"]
            or r["outcome"] in ("local_fallback", "budget")
        )
        for r in asks
    )
    return {
        "search": latency(searches),
        "scan": latency([r for r in rows if r["operation"] == "scan"]),
        "outcomes": dict(Counter(r["outcome"] for r in rows)),
        "asks": len(asks),
        "fallbacks": fallback,
        "retries": sum(r["model_retry"] for r in rows),
        "lexical": sum(r["lexical"] for r in rows),
        "budget": {**ledger, "limit": budget.amount("ATLAS_DAILY_USD", 1)},
        "recent": [dict(row) for row in rows[:10]],
    }
