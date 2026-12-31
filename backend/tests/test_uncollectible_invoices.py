"""An uncollectible invoice stays a sale but is no longer owed."""

import asyncio
import uuid
from decimal import Decimal

from sqlalchemy import update

from app.db.models.invoicing import Invoice, InvoiceStatus
from app.db.models.recon import ReconTargetType
from app.db.session import async_session
from app.modules.recon import engine


def _import_invoice(client, number, contact_id, paid="0"):
    response = client.post("/api/invoices/import", json={
        "full_number": number, "contact_id": contact_id,
        "issue_date": "2021-03-10", "due_date": "2021-04-10",
        "subtotal": "400", "total": "400", "paid_amount": paid,
    })
    assert response.status_code == 201, response.text
    return response.json()["id"]


def _set_uncollectible(invoice_id):
    async def run():
        async with async_session() as db:
            await db.execute(
                update(Invoice).where(Invoice.id == uuid.UUID(invoice_id))
                .values(status=InvoiceStatus.uncollectible)
            )
            await db.commit()

    asyncio.run(run())


def _receivable(client):
    return Decimal(client.get("/api/reports/dashboard").json()["receivable_total"])


def test_uncollectible_invoice_is_a_sale_but_not_receivable(client, admin):
    contact = client.post("/api/contacts", json={
        "kind": "customer", "legal_name": "Cliente Incobrable SL", "payment_terms_days": 30,
    }).json()
    before = _receivable(client)
    invoice_id = _import_invoice(client, "INV/2021/00001", contact["id"])
    assert _receivable(client) == before + 400

    _set_uncollectible(invoice_id)

    assert _receivable(client) == before
    listed = client.get("/api/invoices", params={"status": "uncollectible"}).json()
    assert [row["id"] for row in listed["items"]] == [invoice_id]
    # Long past its due date, yet not reported as overdue
    assert listed["items"][0]["effective_status"] == "uncollectible"


def test_refreshing_payments_keeps_a_part_paid_invoice_uncollectible(client, admin, monkeypatch):
    contact = client.post("/api/contacts", json={
        "kind": "customer", "legal_name": "Cliente Parcial Perdido SL", "payment_terms_days": 30,
    }).json()
    invoice_id = _import_invoice(client, "INV/2021/00002", contact["id"], paid="100")
    _set_uncollectible(invoice_id)

    async def refresh(paid):
        async def paid_amount(*_):
            return Decimal(paid)

        monkeypatch.setattr(engine, "paid_amount", paid_amount)
        async with async_session() as db:
            await engine._refresh_target_status(
                db, ReconTargetType.invoice, uuid.UUID(invoice_id)
            )
            await db.commit()

    asyncio.run(refresh("100"))
    assert client.get(f"/api/invoices/{invoice_id}").json()["status"] == "uncollectible"
    # Paid in full after all: it is simply paid
    asyncio.run(refresh("400"))
    assert client.get(f"/api/invoices/{invoice_id}").json()["status"] == "paid"
