"""Verify Stripe events and route settled payments into the project draft pipeline."""

import json
import uuid
from datetime import datetime
from decimal import ROUND_HALF_UP, Decimal

import stripe
from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel, ConfigDict, Field, SecretStr, ValidationError
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import audit
from app.core.config import get_infra
from app.core.crypto import decrypt_secret, encrypt_secret
from app.core.deps import require_business_org, require_role
from app.core.errors import ConflictError, DomainError, InvalidStateError, NotFoundError
from app.core.i18n import tr
from app.db.models.catalog import Tax, TaxKind
from app.db.models.orgs import Organization, OrganizationKind
from app.db.models.projects import Project, ProjectBillingMode, ProjectStatus
from app.db.models.settings import Setting
from app.db.models.stripe import StripePayment
from app.db.models.users import User, UserRole
from app.db.session import get_db
from app.db.tenancy import require_current_org, tenant_context
from app.modules.projects.orders import OrderIn, OrderLine, OrderOut, order_draft
from app.modules.stripe.events import CHECKOUT_EVENTS, StripePaymentData, normalize_payment

router = APIRouter(tags=["stripe"])
panel = APIRouter(dependencies=[Depends(require_business_org)])
admin = require_role(UserRole.admin)
SETTING = "stripe.webhook"
MAX_PAYLOAD = 1_048_576


class StripeSettingsIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    enabled: bool
    live_mode: bool
    checkout_only: bool | None = None
    signing_secret: SecretStr | None = None


class PendingPayment(BaseModel):
    id: uuid.UUID
    reference: str
    currency: str
    amount: Decimal
    created_at: datetime
    live_mode: bool
    reason: str
    payment_link_id: str | None
    suggested_project_id: uuid.UUID | None
    suggested_tax_id: uuid.UUID | None
    suggested_description: str | None


class StripeSettingsOut(BaseModel):
    webhook_url: str
    configured: bool
    enabled: bool
    live_mode: bool
    checkout_only: bool
    pending: list[PendingPayment]


class Assignment(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    project_id: uuid.UUID
    contact_id: uuid.UUID
    tax_id: uuid.UUID
    description: str = Field(min_length=1, max_length=500)


def _checkout_only(config: dict) -> bool:
    # Existing configured destinations may already handle subscriptions or
    # direct payments. Only new installations start with the narrower scope.
    return config.get("checkout_only", not config.get("secret_encrypted"))


@panel.get("", response_model=StripeSettingsOut)
async def settings(_: User = Depends(admin), db: AsyncSession = Depends(get_db)):
    org = require_current_org()
    row = await db.get(Setting, (org, SETTING))
    config = row.value if row else {}
    live = config.get("live_mode", False)
    payments = await db.scalars(
        select(StripePayment).where(
            StripePayment.live_mode == live, StripePayment.status == "pending",
        ).order_by(StripePayment.created_at).limit(100)
    )
    return StripeSettingsOut(
        webhook_url=f"{get_infra().public_url.rstrip('/')}/api/stripe/webhook/{org}",
        configured=bool(config.get("secret_encrypted")), enabled=config.get("enabled", False),
        live_mode=live, checkout_only=_checkout_only(config),
        pending=[
            PendingPayment(
                id=p.id, reference=p.reference, currency=p.currency, amount=p.amount,
                created_at=p.created_at, live_mode=p.live_mode,
                reason=tr("Check the project, customer, tax and description"),
                payment_link_id=p.payment_link_id, suggested_project_id=p.suggested_project_id,
                suggested_tax_id=p.suggested_tax_id, suggested_description=p.suggested_description,
            )
            for p in payments
        ],
    )


@panel.put("", response_model=StripeSettingsOut)
async def configure(body: StripeSettingsIn, user: User = Depends(admin), db: AsyncSession = Depends(get_db)):
    org = require_current_org()
    row = await db.get(Setting, (org, SETTING), with_for_update=True)
    config = row.value.copy() if row else {}
    checkout_only = body.checkout_only if body.checkout_only is not None else _checkout_only(config)
    if body.signing_secret:
        secret = body.signing_secret.get_secret_value().strip()
        if not secret.startswith("whsec_") or not 16 <= len(secret) <= 512 or len(secret.split()) != 1:
            raise InvalidStateError("Use the endpoint signing secret starting with whsec_")
        config["secret_encrypted"] = encrypt_secret(secret)
    if body.enabled and not config.get("secret_encrypted"):
        raise InvalidStateError("Use the endpoint signing secret starting with whsec_")
    if row is None:
        row = Setting(key=SETTING, is_secret=True)
        db.add(row)
    flags = {"enabled": body.enabled, "live_mode": body.live_mode, "checkout_only": checkout_only}
    row.value = {**config, **flags}
    row.updated_by = str(user.id)
    await audit(
        db, user_id=user.id, entity="setting", entity_id=SETTING, action="update",
        after={**flags, "secret_changed": bool(body.signing_secret)},
    )
    await db.commit()
    return await settings(user, db)


async def _draft(
    db: AsyncSession, payment: StripePayment, assignment: Assignment, actor: uuid.UUID | None
) -> OrderOut:
    tax = await db.get(Tax, assignment.tax_id)
    if tax is None or tax.kind == TaxKind.withholding or tax.rate < 0:
        raise InvalidStateError("Choose a non-negative sales tax")
    # One gross payment becomes one line. The order service verifies the
    # rounded line plus its taxes against the exact amount received.
    net = (payment.amount * 100 / (100 + tax.rate)).quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP)
    mode = "live" if payment.live_mode else "test"
    order = OrderIn(
        external_id=f"stripe:{mode}:{payment.reference}", contact_id=assignment.contact_id,
        currency=payment.currency, expected_total=payment.amount,
        lines=[OrderLine(description=assignment.description, qty=Decimal(1),
                         unit_price=net, tax_id=assignment.tax_id)],
    )
    result = await order_draft(db, assignment.project_id, order, actor_id=actor)
    payment.invoice_id = result.invoice_id
    payment.status = "draft"
    await audit(
        db, user_id=actor, entity="stripe_payment", entity_id=payment.id, action="draft",
        after={"invoice_id": str(result.invoice_id), "live_mode": payment.live_mode},
    )
    return result


async def _claim(db: AsyncSession, payment_id: uuid.UUID) -> StripePayment:
    # Guard the transition even on SQLite, where FOR UPDATE is ignored.
    org = require_current_org()
    config = await db.get(Setting, (org, SETTING))
    if config is None:
        raise NotFoundError("Stripe payment not found")
    claimed = await db.execute(
        update(StripePayment).where(
            StripePayment.organization_id == org, StripePayment.id == payment_id,
            StripePayment.status == "pending", StripePayment.live_mode == config.value["live_mode"],
        ).values(
            status="reviewing", suggested_project_id=None, suggested_tax_id=None, suggested_description=None,
        )
    )
    if not claimed.rowcount:
        raise ConflictError("This payment is no longer pending in the selected mode")
    return await db.get(StripePayment, payment_id)


@panel.post("/payments/{payment_id}/draft", response_model=OrderOut)
async def review(
    payment_id: uuid.UUID, body: Assignment, user: User = Depends(admin), db: AsyncSession = Depends(get_db)
):
    payment = await _claim(db, payment_id)
    result = await _draft(db, payment, body, user.id)
    await db.commit()
    return result


@panel.post("/payments/{payment_id}/dismiss", status_code=204)
async def dismiss(payment_id: uuid.UUID, user: User = Depends(admin), db: AsyncSession = Depends(get_db)):
    payment = await _claim(db, payment_id)
    payment.status = "dismissed"
    await audit(db, user_id=user.id, entity="stripe_payment", entity_id=payment.id, action="dismiss")
    await db.commit()
    return Response(status_code=204)


router.include_router(panel, prefix="/stripe")


def _optional_uuid(value: str | None) -> uuid.UUID | None:
    try:
        return uuid.UUID(value) if value else None
    except ValueError:
        return None


async def _suggest_for_review(db: AsyncSession, payment: StripePayment, metadata: dict[str, str]) -> None:
    """Keep useful session hints without retaining customer details or arbitrary metadata."""
    project_id = _optional_uuid(metadata.get("cubebooks_project_id"))
    if project_id:
        payment.suggested_project_id = await db.scalar(select(Project.id).where(
            Project.id == project_id, Project.status == ProjectStatus.active,
            Project.billing_mode != ProjectBillingMode.non_billable, Project.invoice_series_id.is_not(None),
            Project.currency == payment.currency,
        ))
    tax_id = _optional_uuid(metadata.get("cubebooks_tax_id"))
    if tax_id:
        payment.suggested_tax_id = await db.scalar(select(Tax.id).where(
            Tax.id == tax_id, Tax.kind != TaxKind.withholding, Tax.rate >= 0,
        ))
    description = metadata.get("cubebooks_description", "").strip()
    if 0 < len(description) <= 500:
        payment.suggested_description = description


async def _replay(db: AsyncSession, data: StripePaymentData, live_mode: bool) -> Response | None:
    """Match either identifier, even if only one snapshot included the PaymentIntent."""
    matches = StripePayment.reference == data.reference
    if data.checkout_session_id:
        matches |= StripePayment.checkout_session_id == data.checkout_session_id
    rows = (await db.scalars(select(StripePayment).where(
        StripePayment.live_mode == live_mode, matches,
    ))).all()
    if not rows:
        return None
    if len(rows) != 1:
        return Response(status_code=409)
    existing = rows[0]
    if existing.amount != data.amount or existing.currency != data.currency:
        return Response(status_code=409)
    if data.checkout_session_id:
        if existing.checkout_session_id and existing.checkout_session_id != data.checkout_session_id:
            return Response(status_code=409)
        if data.reference.startswith("pi_") and existing.reference not in (
            data.reference, data.checkout_session_id,
        ):
            return Response(status_code=409)
        # A previous delivery may only have identified the session or the intent.
        # Retain both unique keys as soon as they are available. Leave the draft alone.
        existing.checkout_session_id = data.checkout_session_id
        if data.reference.startswith("pi_"):
            existing.reference = data.reference
        if db.is_modified(existing):
            await db.commit()
    return Response(status_code=204)


@router.post("/stripe/webhook/{org_id}", status_code=204)
async def webhook(org_id: uuid.UUID, request: Request, db: AsyncSession = Depends(get_db)):
    signature = request.headers.get("stripe-signature")
    if not signature:
        return Response(status_code=400)
    raw = bytearray()
    async for chunk in request.stream():
        if len(raw) + len(chunk) > MAX_PAYLOAD:
            return Response(status_code=413)
        raw.extend(chunk)
    with tenant_context(org_id):
        config = await db.get(Setting, (org_id, SETTING))
        if config is None or not config.value.get("enabled"):
            return Response(status_code=404)
        try:
            stripe.WebhookSignature.verify_header(
                bytes(raw), signature, decrypt_secret(config.value["secret_encrypted"]), tolerance=300,
            )
            event = json.loads(raw)
        except (ValueError, stripe.SignatureVerificationError):
            return Response(status_code=400)
        if not isinstance(event, dict) or event.get("livemode") is not config.value["live_mode"]:
            return Response(status_code=400)
        request.state.org_id = org_id
        if _checkout_only(config.value) and event.get("type") not in CHECKOUT_EVENTS:
            return Response(status_code=204)
        try:
            data = normalize_payment(event)
        except ValueError:
            return Response(status_code=422)
        if data is None:
            return Response(status_code=204)
        # Two simultaneous deliveries can conflict on different unique indexes.
        # Only verified payments take this organization's webhook lock. Start a
        # fresh transaction so MySQL's first consistent read sees the last commit
        # after waiting, even under REPEATABLE READ.
        verified_config = config.value
        await db.rollback()
        locked = await db.get(Setting, (org_id, SETTING), with_for_update=True, populate_existing=True)
        if locked is None or locked.value != verified_config:
            return Response(status_code=409)
        org = await db.get(Organization, org_id)
        if org is None or org.kind != OrganizationKind.business:
            return Response(status_code=404)
        replay = await _replay(db, data, event["livemode"])
        if replay is not None:
            return replay
        payment = StripePayment(
            reference=data.reference, amount=data.amount, currency=data.currency,
            live_mode=event["livemode"], checkout_session_id=data.checkout_session_id,
            payment_link_id=data.payment_link_id,
        )
        db.add(payment)
        try:
            await db.flush()
        except IntegrityError:
            # SQLite ignores the row lock. Both unique indexes still protect retries.
            await db.rollback()
            response = await _replay(db, data, event["livemode"])
            if response is None:
                raise
            return response
        try:
            assignment = Assignment(
                project_id=data.metadata.get("cubebooks_project_id"),
                contact_id=data.metadata.get("cubebooks_contact_id"),
                tax_id=data.metadata.get("cubebooks_tax_id"),
                description=data.metadata.get("cubebooks_description") or f"Stripe {data.reference}",
            )
            await _draft(db, payment, assignment, None)
        except (DomainError, ValidationError):
            if data.checkout_session_id:
                await _suggest_for_review(db, payment, data.metadata)
            await audit(db, user_id=None, entity="stripe_payment", entity_id=payment.id, action="pending")
        await db.commit()
    return Response(status_code=204)
