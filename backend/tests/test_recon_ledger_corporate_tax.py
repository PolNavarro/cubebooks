"""Corporate tax through the ledger-reconciliation rail: the yearly settlement
(47520, needs an accrued balance and the exact amount) and the prepayment
(47300, a receivable the payment itself creates). Isolated fiscal year: 2097."""

import uuid
from datetime import date
from decimal import Decimal

RECON = "/api/recon"
SETTLEMENT = "47520000"
PREPAYMENT = "47300000"


def _account(client, name: str) -> dict:
    resp = client.post("/api/banking/accounts", json={"name": name, "currency": "EUR"})
    assert resp.status_code == 201, resp.text
    return resp.json()


async def _add_tx(account_id: str, amount: str, day: date) -> str:
    from app.db.models.banking import BankTransaction, TxSourceFormat
    from app.db.session import async_session

    async with async_session() as db:
        tx = BankTransaction(
            id=uuid.uuid4(), bank_account_id=uuid.UUID(account_id), booking_date=day,
            amount=Decimal(amount), currency="EUR", counterparty_name="GOVERN ANDORRA",
            description="Recibo domiciliado", dedupe_hash=uuid.uuid4().hex,
            source_format=TxSourceFormat.manual,
        )
        db.add(tx)
        await db.commit()
        return str(tx.id)


def _suggested(client, tx_id: str, account_id: str) -> list[str]:
    client.post(f"{RECON}/run", params={"account_id": account_id})
    items = client.get(
        "/api/banking/transactions", params={"account_id": account_id, "limit": 500}
    ).json()["items"]
    tx = next(t for t in items if t["id"] == tx_id)
    return [s["account_code"] for s in tx["suggestions"] or [] if s["target_type"] == "ledger"]


def _match(client, tx_id: str, code: str, **extra):
    return client.post(f"{RECON}/transactions/{tx_id}/match", json={
        "target_type": "ledger", "account_code": code, **extra,
    })


def _lines(client, account_name: str, code: str) -> dict:
    items = client.get("/api/accounting/journal", params={"q": account_name}).json()["items"]
    entry = next(e for e in items if any(line["account_code"] == code for line in e["lines"]))
    return {line["account_code"]: (line["debit"], line["credit"]) for line in entry["lines"]}


async def test_settlement_needs_the_accrued_tax_and_its_exact_amount(client, admin):
    account = _account(client, "Corporate Tax A")
    paid = await _add_tx(account["id"], "-640.00", date(2097, 8, 11))
    other = await _add_tx(account["id"], "-150.00", date(2097, 8, 7))

    # Nothing accrued: neither proposed nor accepted
    assert SETTLEMENT not in _suggested(client, paid, account["id"])
    assert _match(client, paid, SETTLEMENT).status_code == 422

    accrual = client.post("/api/accounting/journal", json={
        "entry_date": "2097-06-30", "description": "Corporate tax accrual",
        "lines": [
            {"account_code": "63000000", "debit": "640.00", "credit": "0"},
            {"account_code": SETTLEMENT, "debit": "0", "credit": "640.00"},
        ],
    })
    assert accrual.status_code == 201, accrual.text

    assert _suggested(client, paid, account["id"])[0] == SETTLEMENT
    assert SETTLEMENT not in _suggested(client, other, account["id"])   # another tax

    accepted = _match(client, paid, SETTLEMENT)
    assert accepted.status_code == 200, accepted.text
    lines = _lines(client, "Corporate Tax A", SETTLEMENT)
    assert lines == {SETTLEMENT: ("640.00", "0.00"), "57200000": ("0.00", "640.00")}

    # Settled: a second payment has nothing left to clear
    again = await _add_tx(account["id"], "-640.00", date(2097, 8, 12))
    assert _match(client, again, SETTLEMENT).status_code == 422


async def test_prepayment_creates_a_receivable(client, admin):
    account = _account(client, "Corporate Tax B")
    paid = await _add_tx(account["id"], "-720.00", date(2097, 10, 19))
    outside = await _add_tx(account["id"], "-150.00", date(2097, 11, 5))
    refund = await _add_tx(account["id"], "50.00", date(2097, 10, 20))

    assert PREPAYMENT in _suggested(client, paid, account["id"])
    assert PREPAYMENT not in _suggested(client, outside, account["id"])

    assert _match(client, refund, PREPAYMENT).status_code == 422
    assert _match(client, paid, PREPAYMENT, amount_applied="900.00").status_code == 422
    accepted = _match(client, paid, PREPAYMENT)
    assert accepted.status_code == 200, accepted.text
    lines = _lines(client, "Corporate Tax B", PREPAYMENT)
    assert lines == {PREPAYMENT: ("720.00", "0.00"), "57200000": ("0.00", "720.00")}
