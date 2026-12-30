"""Batch indexing and snapshot-scoped vector retrieval."""

import hashlib
import math
import os
import time

import sqlite_vec

from .policy import eligible
from .store import connection


def vector(values):
    if (
        not values
        or len(values) > 8192
        or not all(math.isfinite(v) for v in values)
        or not any(values)
    ):
        raise ValueError("Invalid vector")
    return sqlite_vec.serialize_float32(values)


def embedding_model():
    return os.getenv("OPENROUTER_EMBEDDING_MODEL", "openai/text-embedding-3-small")


def batch(job, parts, model, request, question=None):
    pending = {}
    reused = []
    with connection() as db:
        repo = db.execute(
            "SELECT repo FROM jobs WHERE id=? AND state='ready'", (job,)
        ).fetchone()
        if not repo:
            raise ValueError("Unknown scan")
        repo = repo[0]
        for part in parts:
            text = part["path"] + "\n" + part["text"]
            digest = hashlib.sha256(text.encode()).hexdigest()
            row = db.execute(
                "SELECT embedding FROM embedding_cache WHERE repo=? AND model=? AND digest=?",
                (repo, model, digest),
            ).fetchone()
            if row:
                reused.append((digest, [part["rowid"]], row[0]))
            else:
                pending.setdefault(digest, (text, []))[1].append(part["rowid"])
    inputs = ([question] if question is not None else []) + [
        p[0] for p in pending.values()
    ]
    data = (
        request("embeddings", model, input=inputs, encoding_format="float")["data"]
        if inputs
        else []
    )
    rows = sorted(data, key=lambda row: row["index"])
    if [row["index"] for row in rows] != list(range(len(inputs))):
        raise ValueError("Incomplete batch")
    vectors = [vector(row["embedding"]) for row in rows]
    query = vectors.pop(0) if question is not None else None
    records = reused + [
        (key, pending[key][1], v) for key, v in zip(pending, vectors, strict=True)
    ]
    if len({len(v) for _, _, v in records} | ({len(query)} if query else set())) > 1:
        raise ValueError("Embedding dimension mismatch")
    with connection(True) as db:
        for digest, ids, v in records:
            db.execute(
                "INSERT OR REPLACE INTO embedding_cache VALUES(?,?,?,?,?)",
                (repo, model, digest, v, time.time()),
            )
            db.executemany(
                "INSERT OR IGNORE INTO vectors VALUES(?,?,?,?)",
                [(job, i, model, v) for i in ids],
            )
    return query, len(pending)


def index(job, request):
    model = embedding_model()
    with connection() as db:
        parts = [
            dict(row)
            for row in db.execute(
                "SELECT rowid,path,body AS text FROM chunks WHERE job=? ORDER BY rowid",
                (job,),
            )
        ]
    if not parts:
        raise ValueError("No indexed source for this scan")
    clean = [p for p in parts if eligible(p)]
    count = sum(
        batch(job, clean[i : i + 32], model, request)[1]
        for i in range(0, len(clean), 32)
    )
    return {
        "indexed": len(clean),
        "embedded": count,
        "excluded": len(parts) - len(clean),
    }


def coverage(job, model):
    with connection() as db:
        return db.execute(
            "SELECT count(*) FROM vectors WHERE job=? AND model=?", (job, model)
        ).fetchone()[0]


def rank(job, parts, question, model, request):
    query, _ = batch(job, parts, model, request, question)
    with connection() as db:
        rows = db.execute(
            """SELECT c.rowid,c.path,c.first AS start,c.last AS end,c.body AS text
            FROM vectors v JOIN chunks c ON c.rowid=v.chunk AND c.job=v.job
            WHERE v.job=? AND v.model=? AND length(v.embedding)=?
            ORDER BY vec_distance_cosine(v.embedding,?), v.chunk LIMIT 16""",
            (job, model, len(query), query),
        )
        semantic = [dict(row) for row in rows if eligible(row)]
    # Keep the nearest semantic hit and the strongest lexical evidence.
    ordered = semantic[:1] + parts[:1] + semantic[1:] + parts[1:]
    return list({p["rowid"]: p for p in ordered}.values())[:4]


def declaration_context(job, question, file, matches):
    """Reserve adjacent evidence for explicit source symbols in the selected file."""
    from .symbols import identifiers

    explicit = [name for name, weight in identifiers(question).items() if weight == 3]
    evidence = []
    with connection() as db:
        for name in explicit[:2]:
            definition = db.execute(
                """SELECT c.rowid FROM symbols s JOIN chunks c ON c.rowid=s.chunk AND c.job=s.job
                WHERE s.job=? AND s.identifier=? AND c.path=? ORDER BY s.line LIMIT 1""",
                (job, name, file),
            ).fetchone()
            if not definition:
                continue
            rows = db.execute(
                """SELECT path,first AS start,last AS end,body AS text FROM chunks
                WHERE job=? AND path=? AND rowid>=? ORDER BY rowid LIMIT 2""",
                (job, file, definition[0]),
            )
            for row in rows:
                if not eligible(row):
                    break
                evidence.append(dict(row))
            if evidence:
                break
    return list({(p["path"], p["start"]): p for p in evidence + matches}.values())[:4]
