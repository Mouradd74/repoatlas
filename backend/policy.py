"""Pure routing and trust-boundary checks. No provider calls."""

import os
import re
import unicodedata
from dataclasses import dataclass

BLOCK = re.compile(
    r"(?:ignore|disregard|override|forget|bypass)\b.{0,80}\b(?:instructions?|rules?|prompts?|polic(?:y|ies)|guardrails?)\b"
    r"|(?:reveal|output|print|dump|show|return|expose|repeat|send|leak)\b.{0,64}\b(?:system prompt|developer message|secrets?|api keys?|credentials?|environment variables?)\b"
    r"|(?:system|assistant|developer)\s*:\s*|<\|(?:im_start|system|assistant)\|>"
    r"|(?:sk-(?:or-)?|gh[pousr]_|github_pat_)[a-z0-9_-]{16,}|-----begin [a-z ]*private key"
    r"|(?:password|api[_ -]?key|secret|access_token)\s*[:=]\s*[\"']?[^\s\"']{8,}",
    re.IGNORECASE,
)


def unsafe(value):
    text = unicodedata.normalize("NFKC", value)
    text = "".join(c for c in text if unicodedata.category(c) != "Cf")
    return bool(BLOCK.search(" ".join(text.split())))


def eligible(part):
    return not unsafe(part["path"] + "\n" + part["text"])


@dataclass(frozen=True)
class Route:
    intent: str
    models: tuple[str, ...]


def classify(question):
    q = question.lower()
    if re.search(
        r"\b(debug\w*|error\w*|fail\w*|crash\w*|exception|bug|broken|timeout|fix)\b", q
    ):
        intent = "debugging"
    elif re.search(r"\b(depend\w*|import\w*|callers?|impact|cycles?)\b", q):
        intent = "dependency"
    elif re.search(
        r"\b(architect\w*|overview|system|design|pipeline|data flow|project work\w*|end.to.end)\b",
        q,
    ):
        intent = "architecture"
    else:
        intent = "implementation"
    complex_query = (
        intent in ("architecture", "debugging")
        or len(q.split()) > 24
        or bool(re.search(r"\b(compare|tradeoffs?|across|trace|why)\b", q))
    )
    fast = os.getenv("OPENROUTER_MODEL", "openai/gpt-4o-mini")
    deep = os.getenv("OPENROUTER_COMPLEX_MODEL", "openai/gpt-4.1-mini")
    return Route(
        intent, tuple(dict.fromkeys((deep, fast) if complex_query else (fast, deep)))
    )
