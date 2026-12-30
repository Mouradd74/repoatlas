"""Index declarations only. A name in documentation is not a definition."""

import re
from bisect import bisect_right
from collections import defaultdict


def index(db, job, declarations):
    spans = defaultdict(list)
    for row in db.execute(
        "SELECT path,first,last,rowid FROM chunks WHERE job=? ORDER BY path,first",
        (job,),
    ):
        spans[row["path"]].append((row["first"], row["last"], row["rowid"]))
    rows = []
    for symbol in declarations:
        entries = spans[symbol["file"]]
        line = symbol["line"]
        i = bisect_right(entries, line, key=lambda x: x[0]) - 1
        if i >= 0 and entries[i][1] >= line:
            rows.append(
                (job, symbol["name"].casefold(), symbol["kind"], line, entries[i][2])
            )
    db.executemany("INSERT OR IGNORE INTO symbols VALUES(?,?,?,?,?)", rows)


def identifiers(question):
    # Favor code-shaped tokens over common English verbs. Keep short acronyms.
    ignored = {
        "where",
        "what",
        "when",
        "which",
        "does",
        "that",
        "this",
        "from",
        "with",
        "have",
        "show",
        "find",
        "file",
        "files",
        "module",
        "class",
        "method",
        "function",
        "return",
        "name",
        "code",
        "define",
        "defined",
        "implemented",
        "data",
        "type",
        "list",
        "model",
        "models",
        "main",
        "test",
        "tests",
        "read",
        "write",
        "make",
        "call",
        "used",
        "using",
        "load",
        "create",
        "handle",
        "check",
        "error",
        "request",
        "response",
        "value",
        "into",
        "about",
        "other",
        "than",
        "then",
        "work",
        "will",
    }
    names = {}
    for token in re.findall(r"[\w$]+", question)[:50]:
        name = token.casefold()
        explicit = (
            bool(re.search(r"[a-z][A-Z]|_|[A-Z]{2}", token))
            or (token[0].isupper() and name not in ignored)
            or f"`{token}`" in question
        )
        if (
            (len(name) < 4 and not explicit)
            or (name in ignored and not explicit)
            or name.isdecimal()
        ):
            continue
        names[name] = max(names.get(name, 0), 3 if explicit else 1)
        if name.endswith("ies"):
            names.setdefault(name[:-3] + "y", 1)
        elif name.endswith("s"):
            names.setdefault(name[:-1], 1)
    return names


def promote(db, job, question, parts):
    names = identifiers(question)
    if not names:
        return parts
    params = ",".join("?" for _ in names)
    rows = db.execute(
        f"""SELECT c.rowid,c.path,c.first AS start,c.last AS end,c.body AS text,s.identifier
        FROM symbols s JOIN chunks c ON c.rowid=s.chunk AND c.job=s.job
        WHERE s.job=? AND s.identifier IN ({params})
        ORDER BY s.identifier,c.rowid LIMIT 200""",
        (job, *names),
    )
    hits = defaultdict(set)
    candidates = {}
    priority = {}
    for row in rows:
        part = dict(row)
        symbol = part.pop("identifier")
        priority[part["rowid"]] = max(names[symbol], priority.get(part["rowid"], 0))
        hits[part["path"]].add(symbol)
        candidates[part["rowid"]] = part
    if not candidates:
        return parts
    rank = {p["rowid"]: i for i, p in enumerate(parts)}

    def weight(p):
        path = p["path"]
        return (
            priority[p["rowid"]],
            sum(names[n] for n in hits[path]),
            not re.search(r"(^|/)(tests?|examples?|fixtures)/", path),
            -rank.get(p["rowid"], 100),
        )

    best = max(candidates.values(), key=weight)
    # One reserved position leaves room for endpoint, file and text evidence.
    return [best] + [p for p in parts if p["rowid"] != best["rowid"]]
