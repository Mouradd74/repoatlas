"""Global UTC-day spend guard shared by web requests and batch jobs."""

import math
import os
import time

from .store import connection


class Exhausted(Exception):
    pass


def amount(key, default):
    value = float(os.getenv(key, default))
    if not math.isfinite(value) or value < 0:
        raise ValueError("Invalid spending configuration")
    return value


def reserve(model, embedding):
    cap = amount("ATLAS_DAILY_USD", 1)
    hold = (
        amount("ATLAS_EMBED_USD", 0.01) if embedding else amount("ATLAS_CHAT_USD", 0.05)
    )
    now = time.time()
    with connection(True) as db:
        spent = db.execute(
            "SELECT coalesce(sum(cost),0) FROM usage WHERE created>=?",
            (now - now % 86400,),
        ).fetchone()[0]
        if not hold or spent + hold > cap + 1e-10:
            raise Exhausted()
        return db.execute(
            "INSERT INTO usage(created,model,tokens,cost,accounting) VALUES(?,?,NULL,?,'held')",
            (now, model, hold),
        ).lastrowid


def reconcile(ticket, usage):
    # Missing charges, timeouts and interrupted calls retain their reservation.
    tokens = usage.get("total_tokens")
    cost = usage.get("cost")
    if type(tokens) is not int or not 0 <= tokens < 2**63:
        tokens = None
    if type(cost) not in (int, float) or cost < 0 or not math.isfinite(cost):
        cost = None
    with connection(True) as db:
        db.execute(
            "UPDATE usage SET tokens=?,cost=coalesce(?,cost),accounting=? WHERE rowid=?",
            (tokens, cost, "reported" if cost is not None else "held", ticket),
        )
