"""Normalize verified Stripe event snapshots without fetching customer or payment data."""

from dataclasses import dataclass
from decimal import Decimal

_CURRENCIES = frozenset({"EUR", "USD", "GBP", "CHF", "CAD", "AUD", "MXN"})
CHECKOUT_EVENTS = ("checkout.session.completed", "checkout.session.async_payment_succeeded")
_METADATA_KEYS = (
    "cubebooks_project_id", "cubebooks_contact_id", "cubebooks_tax_id", "cubebooks_description",
)


@dataclass(frozen=True)
class StripePaymentData:
    """A stable payment reference shared across retries and related event types."""

    reference: str
    amount: Decimal
    currency: str
    metadata: dict[str, str]
    checkout_session_id: str | None = None
    payment_link_id: str | None = None


def _mapping(value: object) -> dict:
    return value if isinstance(value, dict) else {}


def _reference(value: object, prefix: str) -> str | None:
    """Stripe expandable fields can hold an ID or an object containing it."""
    if isinstance(value, dict):
        value = value.get("id")
    if (
        isinstance(value, str) and value.startswith(prefix) and len(prefix) < len(value) <= 160
        and value.isascii() and value.replace("_", "").isalnum() and "_secret_" not in value
    ):
        return value
    return None


def _metadata(*sources: object) -> dict[str, str]:
    result = {}
    for source in sources:
        fields = _mapping(source)
        for key in _METADATA_KEYS:
            value = fields.get(key)
            if isinstance(value, str) and value.strip():
                result[key] = value
    return result


def _fully_paid_on_stripe(invoice: dict, event_type: str, amount: int) -> bool:
    """Reject partial, overpaid and external settlements, including mixed payments."""
    if (
        invoice.get("status") != "paid"
        or invoice.get("paid") is False
        or invoice.get("amount_due") != amount
        or invoice.get("amount_remaining") != 0
        or invoice.get("amount_overpaid", 0) != 0
        or invoice.get("paid_out_of_band") is True
    ):
        return False
    # Basil removed paid_out_of_band. Later versions can expand a direct
    # off-Stripe total, or expose the individual payments applied to an invoice.
    external = invoice.get("amount_paid_off_stripe")
    if external is not None:
        return type(external) is int and external == 0
    payments = _mapping(invoice.get("payments"))
    if isinstance(payments.get("data"), list) and not payments.get("has_more"):
        received = 0
        for item in payments["data"]:
            row = _mapping(item)
            if row.get("status") != "paid":
                continue
            if _mapping(row.get("payment")).get("type") != "payment_intent":
                return False
            cents = row.get("amount_paid")
            if type(cents) is not int or cents <= 0:
                return False
            received += cents
        return received == amount
    # invoice.paid also fires for invoices marked paid by hand. Without
    # evidence of the funding source, rely only on the separate success event.
    return event_type == "invoice.payment_succeeded" or invoice.get("paid_out_of_band") is False


def _subscription_metadata(invoice: dict) -> dict[str, str] | None:
    """Use the subscription snapshot at invoicing time, with per-invoice overrides."""
    parent = _mapping(invoice.get("parent"))
    if parent.get("type", "subscription_details") != "subscription_details":
        return None
    details = _mapping(parent.get("subscription_details"))
    subscription = details.get("subscription", invoice.get("subscription"))
    if not _reference(subscription, "sub_") or invoice.get("billing_reason") == "manual":
        return None
    legacy = _mapping(invoice.get("subscription_details"))
    return _metadata(legacy.get("metadata"), details.get("metadata"), invoice.get("metadata"))


def normalize_payment(event: dict) -> StripePaymentData | None:
    """Map a verified snapshot to a payment or ignore an unrelated or incomplete event.

    Only explicitly supported two-decimal currencies can be converted. Raise for
    other paid currencies so the caller can flag them for review.
    """
    if not isinstance(event, dict):
        return None
    event_type = event.get("type")
    data = _mapping(event.get("data"))
    obj = _mapping(data.get("object"))
    session_id = link_id = None
    if event_type in CHECKOUT_EVENTS:
        if (
            obj.get("mode") != "payment" or obj.get("payment_status") != "paid"
            or obj.get("status", "complete") != "complete"
        ):
            return None
        session_id = _reference(obj, "cs_")
        if not session_id:
            return None
        if obj.get("payment_link") is not None:
            link_id = _reference(obj["payment_link"], "plink_")
            if not link_id:
                return None
        intent = obj.get("payment_intent")
        reference = _reference(intent, "pi_") if intent is not None else session_id
        amount = obj.get("amount_total")
        fields = _mapping(obj.get("metadata"))
        metadata = _metadata(fields)
        # A reusable link copies the same metadata into every buyer's session.
        # Only a link deliberately dedicated to one customer can supply a fixed buyer.
        if link_id and fields.get("cubebooks_fixed_customer") != "true":
            metadata.pop("cubebooks_contact_id", None)
    elif event_type in ("invoice.payment_succeeded", "invoice.paid"):
        amount = obj.get("amount_paid")
        if type(amount) is not int or amount <= 0 or not _fully_paid_on_stripe(obj, event_type, amount):
            return None
        metadata = _subscription_metadata(obj)
        if metadata is None:
            return None
        reference = _reference(obj, "in_")
    elif event_type == "payment_intent.succeeded":
        fields = _mapping(obj.get("metadata"))
        if (
            fields.get("cubebooks_source") != "direct" or obj.get("invoice")
            or obj.get("status", "succeeded") != "succeeded"
        ):
            return None
        reference = _reference(obj, "pi_")
        amount = obj.get("amount_received")
        metadata = _metadata(fields)
    else:
        return None

    currency = obj.get("currency")
    if not reference or type(amount) is not int or amount <= 0:
        return None
    if not isinstance(currency, str) or not currency:
        return None
    currency = currency.upper()
    if currency not in _CURRENCIES:
        raise ValueError("Unsupported Stripe currency")
    return StripePaymentData(reference, Decimal(amount).scaleb(-2), currency, metadata, session_id, link_id)
