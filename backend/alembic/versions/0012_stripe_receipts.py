"""Record signed Stripe deliveries separately from invoice numbering.

Revision ID: 0012
Revises: 0011
"""

import sqlalchemy as sa
from sqlalchemy.dialects.mysql import VARCHAR

from alembic import op
from app.db.base import GUID

revision = "0012"
down_revision = "0011"
branch_labels = None
depends_on = None

TABLE = "stripe_payments"
INDEX = "ix_stripe_payments_organization_id"


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    if not inspector.has_table(TABLE):
        reference = sa.String(160).with_variant(VARCHAR(160, charset="ascii", collation="ascii_bin"), "mysql")
        op.create_table(
            TABLE,
            sa.Column("id", GUID(), primary_key=True),
            sa.Column("organization_id", GUID(), nullable=False),
            sa.Column("reference", reference, nullable=False),
            sa.Column("live_mode", sa.Boolean(), nullable=False),
            sa.Column("amount", sa.Numeric(15, 2), nullable=False),
            sa.Column("currency", sa.String(3), nullable=False),
            sa.Column("status", sa.String(16), nullable=False),
            sa.Column("invoice_id", GUID(), sa.ForeignKey("invoices.id", ondelete="SET NULL"), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
            sa.UniqueConstraint("organization_id", "live_mode", "reference", name="uq_stripe_reference"),
        )
    if not any(index["name"] == INDEX for index in inspector.get_indexes(TABLE)):
        op.create_index(INDEX, TABLE, ["organization_id"])


def downgrade() -> None:
    op.drop_table(TABLE)
