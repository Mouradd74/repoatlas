import json
import os
import subprocess
import time
from uuid import uuid4

import redis
from celery import Celery

from .store import ROOT, cleanup, connection, publish

URL = os.getenv("REDIS_URL", "redis://127.0.0.1:16379/0")
cache = redis.Redis.from_url(
    URL, decode_responses=True, socket_connect_timeout=1, socket_timeout=1
)
celery = Celery("atlas", broker=URL)
celery.conf.update(
    task_default_queue="repoatlas",
    task_ignore_result=True,
    task_serializer="json",
    accept_content=["json"],
    worker_prefetch_multiplier=1,
    broker_connection_retry_on_startup=True,
    task_publish_retry=False,
    broker_transport_options={
        "socket_connect_timeout": 2,
        "socket_timeout": 3,
        "max_retries": 1,
    },
)


def enforce(bucket, identity, limit, window):
    key = f"atlas:limit:{bucket}:{identity}"
    count, ttl = cache.eval(
        """
        local hits=redis.call('INCR',KEYS[1])
        if hits==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end
        return {hits,redis.call('TTL',KEYS[1])}
        """,
        1,
        key,
        window,
    )
    return max(1, ttl) if count > limit else 0


def fail(job):
    with connection(True) as db:
        db.execute(
            "UPDATE jobs SET state='failed',updated=? WHERE id=? AND state IN ('queued','running')",
            (time.time(), job),
        )


def submit(repo, refresh=False):
    cleanup()
    cached = None if refresh else cache.get("atlas:repo:" + repo)
    with connection(True) as db:
        row = db.execute(
            "SELECT id FROM jobs WHERE repo=? AND (state IN ('queued','running') OR (id=? AND state='ready')) ORDER BY created DESC LIMIT 1",
            (repo, cached),
        ).fetchone()
        if row:
            return row["id"]
        count = db.execute(
            "SELECT count(*) FROM jobs WHERE state IN ('queued','running')"
        ).fetchone()[0]
        if count >= 8:
            raise OverflowError
        job = uuid4().hex
        now = time.time()
        db.execute(
            "INSERT INTO jobs(id,repo,state,created,updated) VALUES(?,?,'queued',?,?)",
            (job, repo, now, now),
        )
    try:
        scan.apply_async(args=[job], task_id=job, expires=240)
    except Exception:
        fail(job)
        raise
    return job


def scan_source(repo):
    proc = subprocess.run(
        ["node", "--import", "tsx", "server/scan.ts", repo],
        cwd=ROOT,
        env={"PATH": os.environ["PATH"]},
        capture_output=True,
        timeout=110,
        check=True,
    )
    return json.loads(proc.stdout)


@celery.task
def scan(job):
    with connection(True) as db:
        row = db.execute(
            "UPDATE jobs SET state='running',updated=? WHERE id=? AND state='queued' RETURNING repo",
            (time.time(), job),
        ).fetchone()
    if not row:
        return
    repo = row["repo"]
    try:
        snapshot = scan_source(repo)
        publish(job, snapshot)
    except Exception:
        fail(job)
        raise
    if not any(
        item["status"] in ("unavailable", "text only")
        for item in snapshot["graph"]["inventory"]
    ):
        try:
            cache.setex("atlas:repo:" + repo, 120, job)
        except redis.RedisError:
            pass
