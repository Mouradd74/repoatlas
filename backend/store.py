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

from . import symbols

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
    # Truncating a JS string at 900 UTF-16 units can leave half a surrogate pair.
    rows = [
        (
            job,
            s["path"],
            s["start"],
            s["end"],
            re.sub(r"[\ud800-\udfff]", "\ufffd", s["text"]),
        )
        for s in snapshot["parts"]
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
            symbols.index(db, job, snapshot.get("symbols", []))


def stem(word):
    return re.sub(r"(?<=.{4})(?:ing|ed|ion|s)$", "", word.lower())


def rerank(rows, terms):
    """Favor named modules and declarations while retaining FTS relevance."""
    words = set(terms)

    def score(pair):
        rank, row = pair
        name = Path(row["path"]).stem
        tokens = re.sub(r"([a-z])([A-Z])", r"\1 \2", name)
        tokens = re.sub(r"([A-Z])([A-Z][a-z])", r"\1 \2", tokens)
        identifiers = {stem(w) for w in re.findall(r"[^_\W]+", tokens)}
        overlap = len(identifiers & words)
        value = 1 / (1 + rank / 8) + overlap / max(1, len(identifiers))
        if words & {"endpoint", "route", "api", "expos", "expose", "handler"}:
            for route in re.findall(
                r"(?:@|\b)\w+\.(?:get|post|put|delete|patch)\([\"']([^\"']+)",
                row["text"],
                re.IGNORECASE,
            ):
                value += len({stem(w) for w in re.findall(r"\w+", route)} & words)
        return -value

    primary, extra = [], []
    seen = set()
    for _, row in sorted(enumerate(rows), key=score):
        (extra if row["path"] in seen else primary).append(row)
        seen.add(row["path"])
    return primary[:4] + extra + primary[4:]


def search(job, question, file, *, rerank_hits=True, use_symbols=True):
    terms = [
        stem(w)
        for w in re.findall(r"\w+", question)
        if w.lower()
        not in {
            "how",
            "which",
            "do",
            "on",
            "of",
            "why",
            "can",
            "from",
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
                f"SELECT {fields} FROM chunks WHERE chunks MATCH ? AND job=? ORDER BY rank,rowid LIMIT 96",
                (query, job),
            ).fetchall()
            if rerank_hits:
                rows = rerank(rows, terms)
        # Include context from the selected file when natural language misses identifiers.
        rows.extend(
            db.execute(
                f"SELECT {fields} FROM chunks WHERE job=? ORDER BY path<>?,rowid LIMIT 24",
                (job, file),
            )
        )
        parts = list({r["rowid"]: dict(r) for r in rows}.values())
        if rerank_hits and use_symbols:
            parts = symbols.promote(db, job, question, parts)
        return parts[:12]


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
