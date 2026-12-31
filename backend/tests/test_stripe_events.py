"""Synthetic, already verified webhook snapshots. No Stripe requests or database."""

from decimal import Decimal

import pytest

from app.modules.stripe.events import StripePaymentData, normalize_payment


def _event(event_type, obj):
    return {"id": "evt_test", "type": event_type, "data": {"object": obj}}


def _checkout(**changes):
    return {
        "id": "cs_test_checkout", "mode": "payment", "status": "complete", "payment_status": "paid",
        "amount_total": 1099, "currency": "eur", "payment_intent": "pi_checkout",
        **changes,
    }


def _invoice(**changes):
    return {
        "id": "in_month", "status": "paid", "billing_reason": "subscription_cycle",
        "amount_due": 1200, "amount_paid": 1200, "amount_remaining": 0, "currency": "usd",
        "parent": {
            "type": "subscription_details",
            "subscription_details": {
                "subscription": "sub_shop",
                "metadata": {"cubebooks_project_id": "project", "unrelated": "omit"},
            },
        },
        **changes,
    }


@pytest.mark.parametrize("event_type", [
    "checkout.session.completed", "checkout.session.async_payment_succeeded",
])
@pytest.mark.parametrize("intent", ["pi_checkout", {"id": "pi_checkout"}])
def test_checkout_events_share_a_reference_and_expose_only_allowed_metadata(event_type, intent):
    allowed = {
        "cubebooks_project_id": "project", "cubebooks_contact_id": "contact",
        "cubebooks_tax_id": "tax", "cubebooks_description": "Hosting anual",
    }
    session = _checkout(
        payment_intent=intent,
        metadata={**allowed, "cubebooks_source": "checkout", "customer_email": "private@example.test"},
    )
    expected = StripePaymentData("pi_checkout", Decimal("10.99"), "EUR", allowed, "cs_test_checkout")
    assert normalize_payment(_event(event_type, session)) == expected


@pytest.mark.parametrize("currency", ["eur", "UsD", "gbp", "CHF", "cad", "aud", "mxn"])
def test_checkout_uses_session_id_without_an_intent_and_converts_minor_units_exactly(currency):
    session = _checkout(payment_intent=None, amount_total=1, currency=currency, metadata=None)
    expected = StripePaymentData(
        "cs_test_checkout", Decimal("0.01"), currency.upper(), {}, "cs_test_checkout"
    )
    assert normalize_payment(_event("checkout.session.completed", session)) == expected


@pytest.mark.parametrize("changes", [
    {"mode": "subscription"}, {"mode": "setup"}, {"payment_status": "unpaid"},
    {"payment_status": "no_payment_required"}, {"status": "expired"}, {"payment_intent": {}},
    {"payment_intent": None, "id": None}, {"id": None}, {"id": "cs_example_secret_key"},
    {"payment_link": {}}, {"payment_link": "pi_bad"}, {"amount_total": 0}, {"amount_total": -1},
    {"amount_total": None}, {"amount_total": True}, {"amount_total": "123"}, {"amount_total": 1.25},
    {"currency": None},
])
def test_checkout_ignores_unpaid_non_purchase_and_malformed_sessions(changes):
    assert normalize_payment(_event("checkout.session.completed", _checkout(**changes))) is None


def test_only_independent_payment_intents_explicitly_opt_in_and_use_amount_received():
    intent = {
        "id": "pi_checkout", "status": "succeeded", "currency": "usd",
        "amount": 2000, "amount_received": 1099,
        "metadata": {
            "cubebooks_source": "direct", "cubebooks_contact_id": "contact", "cubebooks_tax_id": 123,
        },
    }
    expected = StripePaymentData("pi_checkout", Decimal("10.99"), "USD", {"cubebooks_contact_id": "contact"})
    assert normalize_payment(_event("payment_intent.succeeded", intent)) == expected
    for changes in (
        {"metadata": {}}, {"metadata": None}, {"metadata": {"cubebooks_source": "checkout"}},
        {"invoice": "in_month"}, {"status": "canceled"}, {"amount_received": None}, {"amount_received": 0},
    ):
        assert normalize_payment(_event("payment_intent.succeeded", {**intent, **changes})) is None


def test_subscription_invoice_prefers_the_invoice_metadata_and_uses_the_invoice_id():
    invoice = _invoice(metadata={"cubebooks_contact_id": "customer", "cubebooks_description": "Renewal"})
    expected = StripePaymentData(
        "in_month", Decimal("12.00"), "USD",
        {
            "cubebooks_project_id": "project", "cubebooks_contact_id": "customer",
            "cubebooks_description": "Renewal",
        },
    )
    assert normalize_payment(_event("invoice.payment_succeeded", invoice)) == expected
    # Modern invoice.paid alone cannot distinguish manual settlement from a Stripe payment.
    assert normalize_payment(_event("invoice.paid", invoice)) is None
    invoice["amount_paid_off_stripe"] = 0
    assert normalize_payment(_event("invoice.paid", invoice)) == expected
    invoice["metadata"]["cubebooks_project_id"] = "override"
    assert normalize_payment(_event("invoice.paid", invoice)).metadata["cubebooks_project_id"] == "override"


def test_pre_basil_subscription_snapshot_and_out_of_band_flag():
    invoice = _invoice(
        parent=None, subscription={"id": "sub_shop"}, paid=True, paid_out_of_band=False,
        subscription_details={"metadata": {"cubebooks_tax_id": "tax"}}, metadata=None,
    )
    expected = StripePaymentData("in_month", Decimal("12.00"), "USD", {"cubebooks_tax_id": "tax"})
    assert normalize_payment(_event("invoice.paid", invoice)) == expected
    invoice["paid_out_of_band"] = True
    assert normalize_payment(_event("invoice.paid", invoice)) is None


def test_expanded_invoice_payments_must_cover_the_full_invoice_on_stripe():
    first = {"status": "paid", "amount_paid": 400, "payment": {"type": "payment_intent"}}
    last = {"status": "paid", "amount_paid": 800, "payment": {"type": "payment_intent"}}
    payments = {"data": [first, last, {"status": "canceled"}], "has_more": False}
    event = _event("invoice.paid", _invoice(payments=payments))
    assert normalize_payment(event).reference == "in_month"
    payments["has_more"] = True
    assert normalize_payment(event) is None
    payments["has_more"] = False
    last["payment"] = {"type": "payment_record"}
    assert normalize_payment(event) is None
    payments["data"] = [first]
    assert normalize_payment(event) is None


@pytest.mark.parametrize("changes", [
    {"parent": None}, {"parent": {"type": "quote_details"}}, {"billing_reason": "manual"},
    {"status": "open"}, {"paid": False}, {"amount_paid": 0, "amount_due": 0}, {"amount_paid": 400},
    {"amount_remaining": 1}, {"amount_overpaid": 1}, {"amount_paid_off_stripe": 10},
    {"paid_out_of_band": True}, {"amount_paid": -100}, {"id": None},
])
def test_subscription_requires_a_fully_paid_positive_invoice(changes):
    assert normalize_payment(_event("invoice.payment_succeeded", _invoice(**changes))) is None


@pytest.mark.parametrize("event_type", [
    "charge.refunded", "refund.created", "payment_intent.payment_failed", "checkout.session.expired",
    "checkout.session.async_payment_failed", "invoice.payment_failed", "customer.subscription.created",
])
def test_other_events_are_ignored_even_for_unsupported_currencies(event_type):
    assert normalize_payment(_event(event_type, _checkout(currency="jpy"))) is None


@pytest.mark.parametrize("event", [None, {}, {"data": None}, _event("invoice.paid", None)])
def test_missing_payloads_are_ignored(event):
    assert normalize_payment(event) is None


@pytest.mark.parametrize("currency", ["jpy", "kwd", "sek"])
def test_unsupported_paid_currency_requires_review(currency):
    with pytest.raises(ValueError, match="Unsupported Stripe currency"):
        normalize_payment(_event("checkout.session.completed", _checkout(currency=currency)))
