"""Bounded local activity metadata and explicit ledger reconciliation."""

from alembic import op

revision = "003"
down_revision = "002"


def upgrade():
    op.execute("ALTER TABLE usage ADD COLUMN accounting TEXT DEFAULT 'legacy'")
    op.execute("""CREATE TABLE activity (
        id TEXT PRIMARY KEY, created REAL NOT NULL, operation TEXT NOT NULL,
        status INTEGER NOT NULL, outcome TEXT NOT NULL, duration REAL NOT NULL,
        lookup REAL NOT NULL, embeddings REAL NOT NULL, chat REAL NOT NULL,
        attempts INTEGER NOT NULL, model_retry INTEGER NOT NULL, lexical INTEGER NOT NULL
    )""")
    op.execute("CREATE INDEX recent_activity ON activity(created)")


def downgrade():
    op.execute("DROP TABLE activity")
    op.execute("ALTER TABLE usage DROP COLUMN accounting")
