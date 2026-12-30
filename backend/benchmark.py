"""Run pinned, network-backed keyword evaluation in a disposable SQLite database."""

import argparse
import hashlib
import json
import os
import sqlite3
import subprocess
import tempfile
import time
from pathlib import Path


def snapshot_bytes(name, sha, args):
    path = args.cache / (sha + ".json") if args.cache else None
    if args.offline:
        return path.read_bytes()
    data = subprocess.run(
        ["node", "--import", "tsx", "server/scan.ts", name, sha],
        env={"PATH": os.environ["PATH"]},
        stdout=subprocess.PIPE,
        check=True,
        timeout=110,
    ).stdout
    if path:
        path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        with path.open("xb") as output:
            output.write(data)
    return data


def run(args, database):
    # Import the engine only after selecting the temporary database.
    from alembic import command
    from alembic.config import Config

    from .evaluate import INDEPENDENT, SUITES, evaluate, metrics
    from .store import DB, connection, publish

    if DB != database.resolve() or database.exists():
        raise RuntimeError("Benchmark requires a fresh temporary database")

    command.upgrade(Config("alembic.ini"), "head")
    results = {}
    for name, (sha, cases) in (INDEPENDENT if args.independent else SUITES).items():
        raw = snapshot_bytes(name, sha, args)
        snapshot = json.loads(raw)
        graph = snapshot["graph"]
        if "symbols" not in snapshot:
            raise RuntimeError("Rescan with the symbol-aware scanner before replay")
        if (
            graph["name"].lower() != name
            or graph["sha"] != sha
            or any(f["status"] == "unavailable" for f in graph["inventory"])
        ):
            raise RuntimeError(f"Incomplete scan of {name}")
        missing = {target for _, target in cases} - set(graph["files"])
        if missing:
            raise RuntimeError(f"Missing benchmark targets in {name}: {missing}")
        with connection(True) as db:
            db.execute(
                "INSERT INTO jobs VALUES(?,?,NULL,NULL,'running',?,?)",
                (sha, name, time.time(), time.time()),
            )
        publish(sha, snapshot)
        results[name] = {
            "revision": sha,
            "snapshot_sha256": hashlib.sha256(raw).hexdigest(),
            "indexed": len(graph["files"]),
            "omitted": graph["omitted"],
            "fts5": evaluate(sha, baseline=True),
            "ranked": evaluate(sha, use_symbols=False),
            "symbols": evaluate(sha),
            "declarations": len(snapshot.get("symbols", [])),
        }
        with connection(True) as db:
            db.execute("DELETE FROM chunks WHERE job=?", (sha,))
            db.execute("DELETE FROM jobs WHERE id=?", (sha,))
    totals = {
        mode: metrics(
            [rank for repo in results.values() for rank in repo[mode]["ranks"]]
        )
        for mode in ("fts5", "ranked", "symbols")
    }
    print(
        json.dumps(
            {
                "sqlite": sqlite3.sqlite_version,
                "repositories": results,
                "total": totals,
            },
            indent=2,
        )
    )
    if args.check and (
        any(
            r["symbols"]["hits@4"] < r["symbols"]["cases"] * 0.5
            for r in results.values()
        )
        or totals["symbols"]["hits@4"] < totals["fts5"]["hits@4"]
    ):
        raise SystemExit(
            "Top-four hit rate regressed below baseline or a repository fell below 50%"
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--cache", type=Path, help="Save public snapshots to a new local directory"
    )
    parser.add_argument(
        "--offline", action="store_true", help="Use only previously saved snapshots"
    )
    parser.add_argument("--independent", action="store_true")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    if args.offline and not args.cache:
        parser.error("--offline requires --cache")
    with tempfile.TemporaryDirectory() as directory:
        database = Path(directory) / "benchmark.sqlite"
        os.environ["ATLAS_DB"] = str(database)
        run(args, database)
