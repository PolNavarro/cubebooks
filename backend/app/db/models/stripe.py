"""Minimal receipts for verified Stripe payments. Never persist full webhook payloads."""

import uuid
from decimal import Decimal

from sqlalchemy import Boolean, ForeignKey, Numeric, String, UniqueConstraint
from sqlalchemy.dialects.mysql import VARCHAR
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import GUID, Base, TimestampMixin, UUIDPrimaryKeyMixin
from app.db.tenancy import TenantMixin


class StripePayment(TenantMixin, UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "stripe_payments"
    __table_args__ = (
        UniqueConstraint("organization_id", "live_mode", "reference", name="uq_stripe_reference"),
    )

    reference: Mapped[str] = mapped_column(
        String(160).with_variant(VARCHAR(160, charset="ascii", collation="ascii_bin"), "mysql")
    )
    live_mode: Mapped[bool] = mapped_column(Boolean)
    amount: Mapped[Decimal] = mapped_column(Numeric(15, 2))
    currency: Mapped[str] = mapped_column(String(3))
    status: Mapped[str] = mapped_column(String(16), default="pending")
    invoice_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("invoices.id", ondelete="SET NULL")
    )
