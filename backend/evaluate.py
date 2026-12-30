"""Measure file retrieval on a pinned snapshot."""

import argparse
import json
import os
from pathlib import Path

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


SUITES = {
    "mouradd74/thesis": (SHA, CASES),
    "mouradd74/repoatlas": (
        "055afe9a9fc3ee807955cd692b326ebf6982a4d7",
        [
            ("Where are daily spending reservations reconciled?", "backend/budget.py"),
            (
                "How are embedding vectors ranked by cosine distance?",
                "backend/retrieval.py",
            ),
            ("Which module classifies intent and chooses models?", "backend/policy.py"),
            ("Where does the Celery worker publish scans?", "backend/queue.py"),
            ("How are citation references validated?", "backend/answers.py"),
        ],
    ),
    "pallets/click": (
        "fb0a8e1a6283e5267478120a6cc0a01909fff3b0",
        [
            (
                "Where does CliRunner invoke commands in isolation?",
                "src/click/testing.py",
            ),
            (
                "Which module defines BadParameter exceptions?",
                "src/click/exceptions.py",
            ),
            ("How is the Choice parameter type converted?", "src/click/types.py"),
            (
                "Where are shell completion scripts generated?",
                "src/click/shell_completion.py",
            ),
            ("How does HelpFormatter wrap text?", "src/click/formatting.py"),
        ],
    ),
    "psf/requests": (
        "c184a0aa7339f34552864ca8adcd1b9b5191e9ea",
        [
            (
                "How does SessionRedirectMixin resolve redirects?",
                "src/requests/sessions.py",
            ),
            ("Where are cookie jars merged?", "src/requests/cookies.py"),
            ("Where is HTTPDigestAuth implemented?", "src/requests/auth.py"),
            (
                "How does HTTPAdapter initialize a pool manager?",
                "src/requests/adapters.py",
            ),
            (
                "Where does PreparedRequest encode multipart files?",
                "src/requests/models.py",
            ),
        ],
    ),
}


INDEPENDENT = json.loads(Path(__file__).with_name("independent.json").read_text())
ALL_SUITES = {**SUITES, **INDEPENDENT}


def metrics(ranks):
    if not ranks:
        raise ValueError("Empty evaluation")
    return {
        "cases": len(ranks),
        "hits@1": ranks.count(1),
        "hits@4": sum(bool(r) for r in ranks),
        "MRR@4": round(sum(1 / r for r in ranks if r) / len(ranks), 4),
        "ranks": ranks,
    }


def evaluate(job, hybrid=False, *, baseline=False, use_symbols=True):
    with connection() as db:
        row = db.execute("SELECT repo,sha FROM jobs WHERE id=?", (job,)).fetchone()
    if (
        not row
        or row["repo"] not in ALL_SUITES
        or ALL_SUITES[row["repo"]][0] != row["sha"]
    ):
        raise ValueError("Use a supported pinned scan")
    model = retrieval.embedding_model()
    if hybrid and (
        not os.getenv("OPENROUTER_KEY") or not retrieval.coverage(job, model)
    ):
        raise ValueError("Configure the API key and index this snapshot first")
    ranks = []
    for question, expected in ALL_SUITES[row["repo"]][1]:
        parts = search(
            job,
            question,
            "README.md",
            rerank_hits=not baseline,
            use_symbols=use_symbols,
        )
        if hybrid:
            parts = retrieval.rank(
                job,
                [p for p in parts if policy.eligible(p)],
                question,
                model,
                answers.request,
            )
        rank = next((i for i, p in enumerate(parts[:4], 1) if p["path"] == expected), 0)
        ranks.append(rank)
    return metrics(ranks)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("job")
    parser.add_argument(
        "--hybrid", action="store_true", help="Use paid OpenRouter query embeddings"
    )
    args = parser.parse_args()
    print(evaluate(args.job, args.hybrid))
