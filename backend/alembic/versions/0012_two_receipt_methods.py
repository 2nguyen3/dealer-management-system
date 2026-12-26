"""Keep two receipt methods, CASH and ONLINE (VNPAY) (2026-12-26).

Revision ID: 0012
Revises: 0011
"""

from pathlib import Path

from alembic import op

revision = "0012"
down_revision = "0011"
branch_labels = None
depends_on = None


def upgrade() -> None:
    ddl = Path(__file__).parents[1] / "sql" / "0012_two_receipt_methods.sql"
    op.execute(ddl.read_text(encoding="utf-8"))


def downgrade() -> None:
    # Accepts the old value again; converted receipts stay CASH (audit_log has the originals).
    op.execute(
        'ALTER TABLE dms.document DROP CONSTRAINT "document_receiptType_check"; '
        'ALTER TABLE dms.document ADD CONSTRAINT "document_receiptType_check" '
        "CHECK (\"receiptType\" IN ('CASH', 'BANK_TRANSFER', 'ONLINE'))"
    )
