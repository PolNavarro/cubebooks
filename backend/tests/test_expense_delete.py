"""Deleting a purchase recorded by mistake reverses its entry and is refused once reconciled."""

import asyncio
import uuid
from datetime import date
from decimal import Decimal

from sqlalchemy import delete, func, select

from app.db.models.accounting import JournalEntry, JournalLine
from app.db.models.banking import BankTransaction, TxSourceFormat
from app.db.models.recon import MatchedBy, Reconciliation, ReconTargetType
from app.db.session import async_session


def _expense(client, number):
    # Imported, so it keeps its own number and leaves the PUR series untouched
    contact = client.post("/api/contacts", json={
        "kind": "supplier", "legal_name": f"Proveedor Ajeno {uuid.uuid4().hex[:8]} SL",
    }).json()
    response = client.post("/api/expenses/import", json={
        "internal_number": f"H-{number}", "contact_id": contact["id"],
        "supplier_invoice_number": number, "issue_date": "2026-03-02",
        "subtotal": "200", "total": "200", "status": "pending",
    })
    assert response.status_code == 201, response.text
    return response.json()["id"]


async def _transaction(db, org, account_id):
    tx = BankTransaction(
        organization_id=org, bank_account_id=uuid.UUID(account_id),
        booking_date=date(2026, 3, 5), amount=Decimal("-200"), currency="EUR",
        description="Pago proveedor ajeno", dedupe_hash=uuid.uuid4().hex,
        source_format=TxSourceFormat.manual,
    )
    db.add(tx)
    await db.flush()
    return tx.id


def _balances(expense_id):
    async def run():
        async with async_session() as db:
            rows = await db.execute(
                select(JournalLine.account_code, func.sum(JournalLine.debit - JournalLine.credit),
                       func.count())
                .join(JournalEntry, JournalEntry.id == JournalLine.entry_id)
                .where(JournalEntry.source_id == uuid.UUID(expense_id))
                .group_by(JournalLine.account_code)
            )
            return {code: (Decimal(total), count) for code, total, count in rows}

    return asyncio.run(run())


def test_delete_reverses_the_entry(client, admin):
    expense_id = _expense(client, "AJENA-1")
    assert any(total for total, _ in _balances(expense_id).values())

    assert client.delete(f"/api/expenses/{expense_id}").status_code == 204

    after = _balances(expense_id)
    assert after and all(value == (Decimal("0"), 2) for value in after.values())
    assert client.get(f"/api/expenses/{expense_id}").status_code == 404
    assert client.delete(f"/api/expenses/{expense_id}").status_code == 404
    # The same invoice can be recorded again
    assert client.delete(f"/api/expenses/{_expense(client, 'AJENA-1')}").status_code == 204


def test_reconciled_expense_is_not_deleted(client, admin):
    expense_id = _expense(client, "AJENA-2")
    before = _balances(expense_id)
    account = client.post("/api/banking/accounts", json={
        "name": "Banco borrado", "currency": "EUR",
    }).json()

    async def link(remove=False):
        async with async_session() as db:
            target = Reconciliation.target_id == uuid.UUID(expense_id)
            if remove:
                await db.execute(delete(Reconciliation).where(target))
            else:
                org = (await db.execute(
                    select(JournalEntry.organization_id)
                    .where(JournalEntry.source_id == uuid.UUID(expense_id))
                )).scalars().first()
                db.add(Reconciliation(
                    organization_id=org, bank_transaction_id=await _transaction(db, org, account["id"]),
                    target_type=ReconTargetType.expense, target_id=uuid.UUID(expense_id),
                    amount_applied=Decimal("200"), matched_by=MatchedBy.manual,
                ))
            await db.commit()

    asyncio.run(link())
    response = client.delete(f"/api/expenses/{expense_id}")
    assert response.status_code == 409
    assert "reconciliation" in response.json()["detail"]
    assert _balances(expense_id) == before

    asyncio.run(link(remove=True))
    assert client.delete(f"/api/expenses/{expense_id}").status_code == 204
