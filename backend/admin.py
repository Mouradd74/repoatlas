"""Local maintenance commands. Only embedding requires provider credentials."""

import argparse
import sqlite3
from pathlib import Path

from .store import cleanup, connection


def backup(destination: Path):
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.touch(mode=0o600, exist_ok=False)
    target = sqlite3.connect(destination)
    try:
        with connection() as source:
            source.backup(target)
        if target.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
            raise RuntimeError("Backup failed integrity check")
    finally:
        target.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    commands = parser.add_subparsers(required=True, dest="action")
    commands.add_parser("cleanup")
    commands.add_parser("backup").add_argument("destination", type=Path)
    index = commands.add_parser(
        "embed", help="Send eligible snapshot excerpts to OpenRouter for paid indexing"
    )
    index.add_argument("job")
    commands.add_parser("usage")
    args = parser.parse_args()
    if args.action == "cleanup":
        cleanup()
    elif args.action == "embed":
        import os

        from dotenv import load_dotenv

        from . import answers, budget, retrieval

        load_dotenv()
        if not os.getenv("OPENROUTER_KEY"):
            parser.error("Missing OPENROUTER_KEY")
        try:
            print(retrieval.index(args.job, answers.request))
        except budget.Exhausted:
            parser.error("Daily budget reached. Completed batches have been saved.")
    elif args.action == "usage":
        with connection() as db:
            for row in (
                db.execute("""SELECT model,count(*) calls,sum(tokens) reported_tokens,sum(cost) charged_or_reserved_usd
            FROM usage WHERE created>=unixepoch('now','start of day') GROUP BY model""")
            ):
                print(dict(row))
    else:
        backup(args.destination)
