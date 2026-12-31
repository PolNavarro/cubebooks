"""Minimal receipts for verified Stripe payments. Never persist full webhook payloads."""

import uuid
from decimal import Decimal

from sqlalchemy import Boolean, ForeignKey, Index, Numeric, String, UniqueConstraint
from sqlalchemy.dialects.mysql import VARCHAR
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import GUID, Base, TimestampMixin, UUIDPrimaryKeyMixin
from app.db.tenancy import TenantMixin

STRIPE_ID = String(160).with_variant(VARCHAR(160, charset="ascii", collation="ascii_bin"), "mysql")


class StripePayment(TenantMixin, UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "stripe_payments"
    __table_args__ = (
        UniqueConstraint("organization_id", "live_mode", "reference", name="uq_stripe_reference"),
        Index(
            "uq_stripe_checkout_session", "organization_id", "live_mode", "checkout_session_id", unique=True
        ),
    )

    reference: Mapped[str] = mapped_column(STRIPE_ID)
    checkout_session_id: Mapped[str | None] = mapped_column(STRIPE_ID)
    payment_link_id: Mapped[str | None] = mapped_column(STRIPE_ID)
    # Review suggestions are transient. They must not block removal of a project or tax.
    suggested_project_id: Mapped[uuid.UUID | None] = mapped_column(GUID())
    suggested_tax_id: Mapped[uuid.UUID | None] = mapped_column(GUID())
    suggested_description: Mapped[str | None] = mapped_column(String(500))
    live_mode: Mapped[bool] = mapped_column(Boolean)
    amount: Mapped[Decimal] = mapped_column(Numeric(15, 2))
    currency: Mapped[str] = mapped_column(String(3))
    status: Mapped[str] = mapped_column(String(16), default="pending")
    invoice_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("invoices.id", ondelete="SET NULL")
    )
