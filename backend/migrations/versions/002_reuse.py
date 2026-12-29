"""Reuse embeddings across refreshed snapshots without retaining source."""

from alembic import op

revision = "002"
down_revision = "001"


def upgrade():
    op.execute("""CREATE TABLE embedding_cache(
       repo TEXT, model TEXT, digest TEXT, embedding BLOB NOT NULL, touched REAL,
       PRIMARY KEY(repo,model,digest))""")
    op.execute("CREATE INDEX daily_usage ON usage(created)")


def downgrade():
    op.execute("DROP INDEX daily_usage")
    op.execute("DROP TABLE embedding_cache")
