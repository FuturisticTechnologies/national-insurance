"""Widen payroll_line_items.item_type for employer contribution rows.

The Milestone 5 employer National Insurance line item writes the item type
``employer_contribution`` (21 characters), which overflows the original
``String(20)`` column and fails on PostgreSQL with
``StringDataRightTruncationError``. SQLite ignores declared VARCHAR lengths,
so the defect only surfaces against a real database.

Revision ID: 20260814_0006
Revises: 20260801_0005
Create Date: 2026-08-14
"""
from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20260814_0006"
down_revision: str | None = "20260801_0005"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.alter_column(
        "payroll_line_items",
        "item_type",
        existing_type=sa.String(length=20),
        type_=sa.String(length=32),
        existing_nullable=False,
    )


def downgrade() -> None:
    op.alter_column(
        "payroll_line_items",
        "item_type",
        existing_type=sa.String(length=32),
        type_=sa.String(length=20),
        existing_nullable=False,
    )
