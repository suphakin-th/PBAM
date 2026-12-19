"""Add progress columns to ocr_jobs

Revision ID: 0011
Revises: 0010
Create Date: 2026-03-27
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0011"
down_revision: Union[str, None] = "0010"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("ocr_jobs", sa.Column("progress_current", sa.Integer(), nullable=False, server_default="0"), schema="document")
    op.add_column("ocr_jobs", sa.Column("progress_total", sa.Integer(), nullable=False, server_default="0"), schema="document")
    op.add_column("ocr_jobs", sa.Column("progress_message", sa.Text(), nullable=False, server_default=""), schema="document")


def downgrade() -> None:
    op.drop_column("ocr_jobs", "progress_message", schema="document")
    op.drop_column("ocr_jobs", "progress_total", schema="document")
    op.drop_column("ocr_jobs", "progress_current", schema="document")
