"""Durable job ledger, full-text index and model-scoped vectors."""

from alembic import op

revision = "001"
down_revision = None


def upgrade():
    op.execute("""CREATE TABLE jobs (
        id TEXT PRIMARY KEY, repo TEXT NOT NULL, sha TEXT, graph TEXT,
        state TEXT NOT NULL CHECK(state IN ('queued','running','ready','failed')),
        created REAL NOT NULL, updated REAL NOT NULL)""")
    op.execute(
        "CREATE UNIQUE INDEX active_repo ON jobs(repo) WHERE state IN ('queued','running')"
    )
    op.execute("CREATE INDEX snapshots ON jobs(repo,sha,updated)")
    op.execute(
        "CREATE VIRTUAL TABLE chunks USING fts5(job UNINDEXED,path,first UNINDEXED,last UNINDEXED,body)"
    )
    op.execute("""CREATE TABLE vectors (
        job TEXT REFERENCES jobs(id) ON DELETE CASCADE, chunk INTEGER, model TEXT,
        embedding BLOB NOT NULL, PRIMARY KEY(job,chunk,model))""")
    op.execute("""CREATE TABLE answers (
        job TEXT REFERENCES jobs(id) ON DELETE CASCADE, fingerprint TEXT,
        payload TEXT NOT NULL, PRIMARY KEY(job,fingerprint))""")
    op.execute("""CREATE TABLE usage (
        created REAL, model TEXT, tokens INTEGER, cost REAL)""")


def downgrade():
    for table in ("usage", "answers", "vectors", "chunks", "jobs"):
        op.execute("DROP TABLE " + table)
