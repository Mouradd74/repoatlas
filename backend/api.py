import json
import logging
import os
import re
import sqlite3
import time

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from redis import RedisError
from starlette.middleware.trustedhost import TrustedHostMiddleware

from . import activity, answers, budget, policy
from .queue import cache, enforce, submit
from .store import ROOT, connection, search

load_dotenv(ROOT / ".env")
logger = logging.getLogger(__name__)
app = FastAPI(title="RepoAtlas", docs_url="/api/docs", openapi_url="/api/openapi.json")
app.add_middleware(
    TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1", "testserver"]
)


class Scan(BaseModel):
    repo: str = Field(max_length=200)
    refresh: bool = False


class Query(BaseModel):
    id: str = Field(pattern=r"^[a-f0-9]{32}$")
    file: str = Field(max_length=4096)
    question: str = Field(min_length=1, max_length=500)
    previous: str = Field(default="", max_length=750)
    explain: bool = False


@app.middleware("http")
async def guard(req: Request, next_call):
    if req.method == "POST":
        origin = req.headers.get("origin")
        if origin and origin != "http://" + req.headers.get("host", ""):
            return JSONResponse(
                {"error": "Only same-origin requests are allowed."}, 403
            )
        if req.headers.get("content-type", "").split(";")[0] != "application/json":
            return JSONResponse({"error": "Expected JSON."}, 415)
        if (
            "content-length" not in req.headers
            or int(req.headers["content-length"]) > 8192
        ):
            return JSONResponse({"error": "Request exceeds 8 KB."}, 413)
    response = await next_call(req)
    if req.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


app.middleware("http")(activity.observe)


@app.get("/api/operations")
def operations():
    return activity.report()


def limit(req, kind, maximum, window):
    try:
        retry = enforce(kind, req.client.host, maximum, window)
    except RedisError:
        if kind == "search":
            return False
        raise HTTPException(
            503,
            "Queue unavailable. Previously indexed repositories are still searchable.",
        ) from None
    if retry:
        raise HTTPException(
            429, "Request limit reached.", headers={"Retry-After": str(retry)}
        )
    return True


def get_job(job):
    with connection() as db:
        row = db.execute(
            "SELECT * FROM jobs WHERE id=? AND updated>?", (job, time.time() - 86400)
        ).fetchone()
    if not row:
        raise HTTPException(404, "Snapshot expired. Analyze the repository again.")
    if row["state"] == "failed" or (
        row["state"] != "ready" and row["updated"] < time.time() - 300
    ):
        raise HTTPException(
            502, "Scan failed. Check GitHub access or worker availability and retry."
        )
    return row


@app.get("/api/health")
def health():
    with connection() as db:
        db.execute("SELECT id FROM jobs LIMIT 1")
        version = db.execute("SELECT vec_version()").fetchone()[0]
    try:
        connected = cache.ping()
    except RedisError:
        connected = False
    return {
        "sqlite": "ok",
        "vector": version,
        "redis": "ok" if connected else "offline",
    }


@app.get("/api/jobs/{job}")
def status(job: str):
    row = get_job(job)
    if row["state"] == "ready":
        return {
            "id": job,
            "state": "ready",
            "graph": json.loads(row["graph"]),
            "ai": bool(os.getenv("OPENROUTER_KEY")),
        }
    return JSONResponse({"id": job, "state": row["state"]}, 202)


@app.post("/api/map")
def analyze(body: Scan, request: Request):
    name = (
        re.sub("^https://github[.]com/", "", body.repo.strip().lower())
        .removesuffix("/")
        .removesuffix(".git")
    )
    if not re.fullmatch(r"[a-z0-9_-]{1,39}/[a-z0-9_.-]{1,100}", name) or not name.split(
        "/"
    )[1].strip("."):
        raise HTTPException(400, "Enter owner/repository or a public GitHub URL.")
    limit(request, "scan", 5, 3600)
    try:
        job = submit(name, body.refresh)
    except OverflowError:
        raise HTTPException(
            429, "Scan queue is full.", headers={"Retry-After": "15"}
        ) from None
    except Exception:  # noqa: BLE001 - avoid logging queue exception payloads
        logger.warning("Unable to schedule scan")
        raise HTTPException(503, "Could not schedule the scan.") from None
    return status(job)


@app.post("/api/search")
def find(body: Query, request: Request):
    online = limit(request, "search", 60, 60)
    row = get_job(body.id)
    if row["state"] != "ready":
        raise HTTPException(409, "Scan is still running.")
    graph = json.loads(row["graph"])
    if not body.question.strip() or body.file not in graph["files"]:
        raise HTTPException(400, "Enter a question and select an indexed file.")
    query = body.question
    if re.search(r"\b(it|this|that|they|those)\b", query, re.IGNORECASE):
        query += " " + body.previous
    with activity.timed("lookup"):
        parts = search(body.id, query, body.file)
    local = {"matches": answers.public(parts), "source": "local"}
    if not body.explain or not parts:
        activity.mark("local")
        return local
    if any(
        policy.unsafe(v) for v in (body.question, body.previous, body.file)
    ) or not any(policy.eligible(p) for p in parts):
        activity.mark("blocked")
        return {
            **local,
            "notice": "Safety check blocked AI processing. Showing local results.",
        }
    if online and os.getenv("OPENROUTER_KEY"):
        limit(request, "ai", 15, 3600)
        try:
            result = answers.explain(
                body.id, parts, graph, body.question, body.file, body.previous
            )
            activity.mark("cache" if result.get("source") == "cache" else "ai")
            return result
        except budget.Exhausted:
            activity.mark("budget")
            return {
                **local,
                "notice": "Daily AI budget reached. Showing local results.",
            }
        except (
            KeyError,
            TypeError,
            IndexError,
            ValueError,
            OverflowError,
            httpx.HTTPError,
            sqlite3.Error,
        ) as exc:
            logger.warning("AI fallback: %s", type(exc).__name__)
    activity.mark("local_fallback")
    return {**local, "notice": "AI unavailable. Showing local results instead."}


app.mount("/", StaticFiles(directory=ROOT / "dist", html=True), name="web")
