"""Local maintenance commands. No Redis or API credentials required."""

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
    args = parser.parse_args()
    if args.action == "cleanup":
        cleanup()
    else:
        backup(args.destination)
