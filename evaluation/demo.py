"""Export only public, pinned graph metadata. Never include source text."""

import json
import sys
from pathlib import Path


def export(data):
    g = data["graph"]
    result = {key: g[key] for key in ("name", "sha", "omitted", "files", "edges")}
    result["resources"] = [
        r for r in g["resources"] if r["kind"] in ("ML", "Route", "Database")
    ]
    result["definitions"] = [
        s for s in data["symbols"] if not s["file"].startswith("tests/")
    ]
    return result


if __name__ == "__main__":
    root = Path(sys.argv[1])
    pins = json.loads(Path("docs/benchmark.json").read_text())["repositories"]
    graphs = []
    for repo in ("mouradd74/thesis", "mouradd74/repoatlas"):
        sha = pins[repo]["revision"]
        graph = export(json.loads((root / (sha + ".json")).read_bytes()))
        if graph["name"].lower() != repo or graph["sha"] != sha:
            raise ValueError("Unexpected snapshot")
        graphs.append(graph)
    Path("src/showcase.json").write_text(json.dumps(graphs, indent=2) + "\n")
