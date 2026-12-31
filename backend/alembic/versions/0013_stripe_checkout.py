"""Deduplicate Checkout deliveries and keep hints for manual payment review.

Revision ID: 0013
Revises: 0012
"""

import sqlalchemy as sa
from sqlalchemy.dialects.mysql import VARCHAR

from alembic import op
from app.db.base import GUID

revision = "0013"
down_revision = "0012"
branch_labels = None
depends_on = None

TABLE = "stripe_payments"
INDEX = "uq_stripe_checkout_session"
STRIPE_ID = sa.String(160).with_variant(VARCHAR(160, charset="ascii", collation="ascii_bin"), "mysql")
COLUMNS = {
    "checkout_session_id": STRIPE_ID,
    "payment_link_id": STRIPE_ID,
    "suggested_project_id": GUID(),
    "suggested_tax_id": GUID(),
    "suggested_description": sa.String(500),
}


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    existing = {column["name"] for column in inspector.get_columns(TABLE)}
    for name, kind in COLUMNS.items():
        if name not in existing:
            op.add_column(TABLE, sa.Column(name, kind, nullable=True))

    # Only receipts recorded without a PaymentIntent already have a session ID.
    # Keep every historical reference and invoice link unchanged.
    payments = sa.table(TABLE, sa.column("reference", STRIPE_ID), sa.column("checkout_session_id", STRIPE_ID))
    op.execute(
        payments.update().where(
            payments.c.checkout_session_id.is_(None), sa.func.substr(payments.c.reference, 1, 3) == "cs_",
        ).values(checkout_session_id=payments.c.reference)
    )
    if not any(index["name"] == INDEX for index in inspector.get_indexes(TABLE)):
        op.create_index(INDEX, TABLE, ["organization_id", "live_mode", "checkout_session_id"], unique=True)


def downgrade() -> None:
    op.drop_index(INDEX, table_name=TABLE)
    with op.batch_alter_table(TABLE) as batch:
        for name in reversed(COLUMNS):
            batch.drop_column(name)
