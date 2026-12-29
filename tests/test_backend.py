import os
import time
from uuid import uuid4

import httpx
import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from redis import RedisError


@pytest.fixture(scope="session")
def services(tmp_path_factory):
    os.environ["ATLAS_DB"] = str(tmp_path_factory.mktemp("db") / "test.sqlite")
    os.environ["OPENROUTER_KEY"] = "fake"
    from backend import answers, api, queue, store

    command.upgrade(Config("alembic.ini"), "head")
    return store, answers, queue, api


@pytest.fixture
def snapshot(services):
    store, *_ = services
    job = uuid4().hex
    with store.connection(True) as db:
        db.execute(
            "INSERT INTO jobs VALUES(?,?,NULL,NULL,'running',?,?)",
            (job, job, time.time(), time.time()),
        )
    store.publish(
        job,
        {
            "graph": {
                "files": ["a.py", "b.py"],
                "sha": "abcd",
                "name": "o/p",
                "edges": [],
            },
            "parts": [
                {"path": "a.py", "start": 1, "end": 1, "text": "function loadCache"},
                {"path": "b.py", "start": 3, "end": 5, "text": "predict mastery"},
            ],
        },
    )
    return job


def test_restart_search_and_scope(services, snapshot):
    store, *_ = services
    store.engine.dispose()
    with store.connection() as db:
        assert db.execute("pragma journal_mode").fetchone()[0] == "wal"
        assert db.execute("pragma foreign_keys").fetchone()[0] == 1
    assert store.search(snapshot, "predict", "a.py")[0]["path"] == "b.py"
    assert not store.search("other", "predict", "a.py")


def test_vector_rerank_cache_and_cleanup(services, snapshot, monkeypatch):
    store, answers, *_ = services
    calls = []

    def provider(route, model, **kwargs):
        calls.append(route)
        if route == "embeddings":
            return {
                "data": [
                    {"index": i, "embedding": v}
                    for i, v in enumerate([[1, 0], [0, 1], [1, 0]])
                ]
            }
        return {
            "choices": [
                {"message": {"content": '{"claims":[{"text":"ok","references":[1]}]}'}}
            ]
        }

    monkeypatch.setattr(answers, "request", provider)
    parts = store.search(snapshot, "function", "a.py")
    for _ in range(2):
        result = answers.explain(snapshot, parts, {}, "question", "a.py", "")
        assert result["matches"][0]["path"] == "b.py"
    assert calls == ["embeddings", "chat/completions"]
    with store.connection(True) as db:
        db.execute("UPDATE jobs SET updated=0 WHERE id=?", (snapshot,))
    store.cleanup()
    with store.connection() as db:
        for table in ("vectors", "answers", "chunks"):
            assert (
                db.execute(
                    f"SELECT count(*) FROM {table} WHERE job=?", (snapshot,)
                ).fetchone()[0]
                == 0
            )


def test_rate_limit_and_outages(services, snapshot, monkeypatch):
    _store, answers, _queue, api = services
    client = TestClient(api.app)

    def offline(*args, **kwargs):
        raise RedisError()

    monkeypatch.setattr(api, "enforce", offline)
    body = {"id": snapshot, "file": "a.py", "question": "predict", "explain": True}
    assert client.post("/api/map", json={"repo": "o/p"}).status_code == 503
    assert "notice" in client.post("/api/search", json=body).json()
    monkeypatch.setattr(api, "enforce", lambda *args: 23)
    blocked = client.post("/api/search", json=body)
    assert blocked.status_code == 429 and blocked.headers["retry-after"] == "23"
    monkeypatch.setattr(api, "enforce", lambda *args: 0)

    def timeout(*args, **kwargs):
        raise httpx.ReadTimeout("timeout")

    monkeypatch.setattr(answers, "request", timeout)
    result = client.post("/api/search", json=body).json()
    assert result["matches"][0]["path"] == "b.py" and "notice" in result
    assert (
        client.post("/api/map", json={"repo": "https://invalid.test/b"}).status_code
        == 400
    )


def test_dedupe_and_publish_failure(services, monkeypatch):
    store, _, queue, _api = services
    monkeypatch.setattr(queue.cache, "get", lambda key: None)
    sent = []
    monkeypatch.setattr(queue.scan, "apply_async", lambda **kw: sent.append(kw))
    assert queue.submit("a/b") == queue.submit("a/b")
    assert len(sent) == 1

    def failed(**kw):
        raise RedisError()

    monkeypatch.setattr(queue.scan, "apply_async", failed)
    with pytest.raises(RedisError):
        queue.submit("x/y")
    with store.connection() as db:
        assert (
            db.execute("SELECT state FROM jobs WHERE repo='x/y'").fetchone()[0]
            == "failed"
        )


@pytest.mark.parametrize("refs", ["[0]", "[2]", "[]", "[true]"])
def test_reject_false_citations(services, refs):
    with pytest.raises(ValueError):
        services[1].validate(
            '{"claims":[{"text":"claim","references":' + refs + "}]}", 1
        )


def test_backup_includes_wal_writes(services, snapshot, tmp_path):
    import sqlite3

    from backend.admin import backup

    path = tmp_path / "backup.sqlite"
    backup(path)
    with sqlite3.connect(path) as db:
        assert db.execute(
            "select state from jobs where id=?", (snapshot,)
        ).fetchone() == ("ready",)
    with pytest.raises(FileExistsError):
        backup(path)


def test_real_redis_counter(services):
    if not os.environ.get("ATLAS_TEST_REDIS"):
        pytest.skip("Redis integration is opt-in")
    queue = services[2]
    identity = uuid4().hex
    assert queue.enforce("integration", identity, 1, 30) == 0
    assert 1 <= queue.enforce("integration", identity, 1, 30) <= 30
