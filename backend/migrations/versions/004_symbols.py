"""Job-scoped source declarations point to exact snapshot excerpts."""

from alembic import op

revision = "004"
down_revision = "003"


def upgrade():
    op.execute("""CREATE TABLE symbols(
        job TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
        identifier TEXT NOT NULL, kind TEXT NOT NULL, line INTEGER NOT NULL,
        chunk INTEGER NOT NULL, PRIMARY KEY(job,identifier,chunk,line)
    ) WITHOUT ROWID""")


def downgrade():
    op.execute("DROP TABLE symbols")
