import json
import os
import re
import sqlite3
import time
from contextlib import contextmanager
from pathlib import Path

import sqlite_vec
from sqlalchemy import create_engine, event
from sqlalchemy.pool import NullPool

ROOT = Path(__file__).resolve().parents[1]
DB = Path(os.getenv("ATLAS_DB", ROOT / "var/atlas.sqlite")).resolve()
DB.parent.mkdir(parents=True, exist_ok=True)
engine = create_engine(
    "sqlite:///" + str(DB), poolclass=NullPool, connect_args={"timeout": 5}
)


@event.listens_for(engine, "connect")
def configure(db, _):
    db.execute("PRAGMA foreign_keys=ON")
    db.execute("PRAGMA busy_timeout=5000")
    db.enable_load_extension(True)
    try:
        sqlite_vec.load(db)
    finally:
        db.enable_load_extension(False)


@contextmanager
def connection(write=False):
    with engine.connect() as conn:
        db = conn.connection.driver_connection
        db.row_factory = sqlite3.Row
        if write:
            db.execute("BEGIN IMMEDIATE")
        with db:
            yield db


def publish(job, snapshot):
    graph = snapshot["graph"]
    rows = [
        (job, s["path"], s["start"], s["end"], s["text"]) for s in snapshot["parts"]
    ]
    payload = json.dumps(graph, separators=(",", ":"))
    with connection(True) as db:
        changed = db.execute(
            "UPDATE jobs SET state='ready',sha=?,graph=?,updated=? WHERE id=? AND state='running'",
            (graph["sha"], payload, time.time(), job),
        )
        if changed.rowcount:
            db.executemany(
                "INSERT INTO chunks(job,path,first,last,body) VALUES(?,?,?,?,?)", rows
            )


def search(job, question, file):
    terms = [
        w.lower()
        for w in re.findall(r"\w+", question)
        if w.lower()
        not in {
            "how",
            "does",
            "the",
            "in",
            "for",
            "a",
            "an",
            "where",
            "is",
            "what",
            "are",
            "to",
            "and",
            "this",
            "it",
        }
    ]
    query = " OR ".join('"' + w + '"*' for w in dict.fromkeys(terms[:20]))
    fields = "rowid,path,first AS start,last AS end,body AS text"
    with connection() as db:
        rows = []
        if query:
            rows = db.execute(
                f"SELECT {fields} FROM chunks WHERE chunks MATCH ? AND job=? ORDER BY rank LIMIT 32",
                (query, job),
            ).fetchall()
        # Include context from the selected file when natural language misses identifiers.
        rows.extend(
            db.execute(
                f"SELECT {fields} FROM chunks WHERE job=? ORDER BY path<>?,rowid LIMIT 24",
                (job, file),
            )
        )
    return list({r["rowid"]: dict(r) for r in rows}.values())[:12]


def cleanup():
    now = time.time()
    with connection(True) as db:
        db.execute(
            "UPDATE jobs SET state='failed',updated=? WHERE state in ('queued','running') AND updated < ?",
            (now, now - 300),
        )
        db.execute(
            "DELETE FROM chunks WHERE job IN (SELECT id FROM jobs WHERE updated<?)",
            (now - 86400,),
        )
        db.execute("DELETE FROM jobs WHERE updated<?", (now - 86400,))
        db.execute("DELETE FROM embedding_cache WHERE touched<?", (now - 86400 * 7,))
