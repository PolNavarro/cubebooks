"""Optional invoice series preferences and shop order receipts.

Revision ID: 0011
Revises: 0010
"""

import sqlalchemy as sa

from alembic import op
from app.db.base import GUID

revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None

TABLE = "project_invoice_orders"
INDEX = "ix_project_invoice_orders_organization_id"


def upgrade() -> None:
    # MySQL commits DDL independently. Resume if startup stopped between statements.
    inspector = sa.inspect(op.get_bind())
    for table in ("contacts", "projects"):
        with op.batch_alter_table(table) as batch:
            if not any(c["name"] == "invoice_series_id" for c in inspector.get_columns(table)):
                batch.add_column(sa.Column("invoice_series_id", GUID(), nullable=True))
            if not any(
                fk["constrained_columns"] == ["invoice_series_id"] for fk in inspector.get_foreign_keys(table)
            ):
                batch.create_foreign_key(
                    f"fk_{table}_invoice_series", "number_series", ["invoice_series_id"], ["id"]
                )
    if not inspector.has_table(TABLE):
        op.create_table(
            TABLE,
            sa.Column("id", GUID(), primary_key=True),
            sa.Column("organization_id", GUID(), nullable=False),
            sa.Column("project_id", GUID(), sa.ForeignKey("projects.id", ondelete="CASCADE"), nullable=False),
            sa.Column("order_key", sa.String(64), nullable=False),
            sa.Column("payload_hash", sa.String(64), nullable=False),
            sa.Column("invoice_id", GUID(), sa.ForeignKey("invoices.id", ondelete="SET NULL"), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
            sa.UniqueConstraint(
                "organization_id", "project_id", "order_key", name="uq_project_invoice_order"
            ),
        )
    if not any(index["name"] == INDEX for index in inspector.get_indexes(TABLE)):
        op.create_index(INDEX, TABLE, ["organization_id"])


def downgrade() -> None:
    op.drop_table(TABLE)
    for table in ("projects", "contacts"):
        with op.batch_alter_table(table) as batch:
            batch.drop_constraint(f"fk_{table}_invoice_series", type_="foreignkey")
            batch.drop_column("invoice_series_id")
