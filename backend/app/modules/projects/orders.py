"""Import one external order into a project as an unnumbered invoice draft."""

import hashlib
import json
import uuid
from decimal import Decimal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import audit
from app.core.deps import require_business_org, require_role
from app.core.errors import ConflictError, InvalidStateError, NotFoundError
from app.db.models.contacts import Contact, ContactKind
from app.db.models.invoicing import Invoice, InvoiceKind
from app.db.models.projects import Project, ProjectBillingMode, ProjectInvoiceOrder, ProjectStatus
from app.db.models.users import User, UserRole
from app.db.session import get_db
from app.modules.invoicing.router import LineIn, _apply_lines
from app.modules.invoicing.routing import invoice_series_for

router = APIRouter(prefix="/projects", tags=["projects"], dependencies=[Depends(require_business_org)])


class OrderLine(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    description: str = Field(min_length=1, max_length=1000)
    qty: Decimal = Field(gt=0, max_digits=15, decimal_places=4)
    unit_price: Decimal = Field(ge=0, max_digits=15, decimal_places=4)
    tax_id: uuid.UUID


class OrderIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    external_id: str = Field(pattern=r"^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,159}$")
    contact_id: uuid.UUID
    currency: str = Field(pattern=r"^[A-Z]{3}$")
    expected_total: Decimal = Field(gt=0, max_digits=15, decimal_places=2)
    lines: list[OrderLine] = Field(min_length=1, max_length=100)

    def fingerprint(self) -> str:
        # Normalize decimal scale so 10, "10.0" and "10.00" are the same delivery.
        data = self.model_dump()
        data["expected_total"] = f"{self.expected_total:.2f}"
        for line in data["lines"]:
            for field in ("qty", "unit_price"):
                line[field] = f"{line[field]:.4f}"
        return hashlib.sha256(json.dumps(data, sort_keys=True, default=str).encode()).hexdigest()


class OrderOut(BaseModel):
    invoice_id: uuid.UUID
    created: bool


async def _replay(db: AsyncSession, receipt: ProjectInvoiceOrder, fingerprint: str) -> OrderOut:
    if receipt.payload_hash != fingerprint:
        raise ConflictError("This order was already imported with different details")
    # A previous SELECT may predate a concurrent import under MySQL REPEATABLE READ.
    invoice = select(Invoice.id).where(Invoice.id == receipt.invoice_id).with_for_update(read=True)
    if receipt.invoice_id is None or await db.scalar(invoice) is None:
        raise ConflictError("The original order draft was deleted")
    return OrderOut(invoice_id=receipt.invoice_id, created=False)


@router.post("/{project_id}/billing/orders", response_model=OrderOut)
async def import_order(
    project_id: uuid.UUID,
    body: OrderIn,
    user: User = Depends(require_role(UserRole.accountant)),
    db: AsyncSession = Depends(get_db),
) -> OrderOut:
    result = await order_draft(db, project_id, body, actor_id=user.id)
    await db.commit()
    return result


async def order_draft(
    db: AsyncSession, project_id: uuid.UUID, body: OrderIn, *, actor_id: uuid.UUID | None
) -> OrderOut:
    """Keep the caller's payment receipt and the draft in the same transaction."""
    # Lock the project before checking receipts. Use a digest for case-sensitive
    # identifiers even on databases with a case-insensitive text collation.
    project = await db.scalar(select(Project).where(Project.id == project_id).with_for_update())
    if project is None:
        raise NotFoundError("Project not found")
    key = hashlib.sha256(body.external_id.encode()).hexdigest()
    fingerprint = body.fingerprint()
    lookup = select(ProjectInvoiceOrder).where(
        ProjectInvoiceOrder.project_id == project_id, ProjectInvoiceOrder.order_key == key,
    ).with_for_update()
    receipt = await db.scalar(lookup)
    if receipt is not None:
        return await _replay(db, receipt, fingerprint)

    if (
        project.status != ProjectStatus.active or project.billing_mode == ProjectBillingMode.non_billable
        or project.invoice_series_id is None
    ):
        raise InvalidStateError("Orders need an active billable project with its own invoice series")
    if project.currency != body.currency:
        raise InvalidStateError("The order currency does not match the project")
    customer = await db.get(Contact, body.contact_id)
    if customer is None or customer.archived_at is not None or customer.kind == ContactKind.supplier:
        raise NotFoundError("Contact not found")
    invoice = Invoice(
        kind=InvoiceKind.invoice, contact_id=customer.id, currency=project.currency,
        series_id=await invoice_series_for(db, project_id=project_id, contact_id=customer.id),
        project_id=project_id, tags=[f"order:{body.external_id}"], created_by=actor_id, lines=[],
    )
    await _apply_lines(db, invoice, [LineIn(**line.model_dump()) for line in body.lines])
    if invoice.total != body.expected_total:
        raise InvalidStateError("The order total does not match the calculated total")
    try:
        async with db.begin_nested():
            db.add(invoice)
            await db.flush()
            db.add(ProjectInvoiceOrder(
                project_id=project_id, order_key=key, payload_hash=fingerprint, invoice_id=invoice.id,
            ))
            await db.flush()
    except IntegrityError:
        # SQLite ignores FOR UPDATE. Roll back the losing draft too.
        receipt = await db.scalar(lookup)
        if receipt is None:
            raise
        return await _replay(db, receipt, fingerprint)
    result = OrderOut(invoice_id=invoice.id, created=True)
    await audit(
        db, user_id=actor_id, entity="invoice", entity_id=invoice.id, action="create",
        after={"project_id": str(project_id), "external_id": body.external_id,
               "series_id": str(invoice.series_id), "total": str(invoice.total)},
    )
    return result
