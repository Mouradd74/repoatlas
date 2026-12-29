"""Measure file retrieval on an existing pinned thesis snapshot."""

import argparse
import os

from . import answers, policy, retrieval
from .store import connection, search

SHA = "8bee2106f6cb392fa56e5e071e70462b1c31f6ab"
CASES = [
    ("Where is mastery prediction exposed?", "ml/api/main.py"),
    ("Which model implements DKT?", "ml/models/dkt.py"),
    ("Where is the learning style classifier?", "ml/models/style_classifier.py"),
    ("Where are students clustered?", "ml/models/clustering.py"),
    (
        "Where is the adaptive exam panel?",
        "src/app/student/subjects/[id]/AdaptiveExamPanel.tsx",
    ),
    ("How is teacher analytics rendered?", "src/app/teacher/analytics/page.tsx"),
    ("What are the Python requirements?", "ml/requirements.txt"),
    (
        "Where are the ML insights displayed?",
        "src/components/suspense/MLInsightsPanelSuspense.tsx",
    ),
]


def evaluate(job, hybrid=False):
    with connection() as db:
        row = db.execute("SELECT repo,sha FROM jobs WHERE id=?", (job,)).fetchone()
    if not row or tuple(row) != ("mouradd74/thesis", SHA):
        raise ValueError("Use the pinned thesis scan")
    model = retrieval.embedding_model()
    if hybrid and (
        not os.getenv("OPENROUTER_KEY") or not retrieval.coverage(job, model)
    ):
        raise ValueError("Configure the API key and index this snapshot first")
    ranks = []
    for question, expected in CASES:
        parts = search(job, question, "README.md")
        if hybrid:
            parts = retrieval.rank(
                job,
                [p for p in parts if policy.eligible(p)],
                question,
                model,
                answers.request,
            )
        rank = next((i for i, p in enumerate(parts[:4], 1) if p["path"] == expected), 0)
        print(rank or "miss", question, expected)
        ranks.append(rank)
    return {
        "hits@4": sum(bool(r) for r in ranks),
        "cases": len(ranks),
        "MRR@4": round(sum(1 / r for r in ranks if r) / len(ranks), 3),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("job")
    parser.add_argument(
        "--hybrid", action="store_true", help="Use paid OpenRouter query embeddings"
    )
    args = parser.parse_args()
    print(evaluate(args.job, args.hybrid))
