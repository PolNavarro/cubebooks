"""Use Stripe's own signer and synthetic snapshots. No Stripe account or network."""

import json
import secrets
import time
import uuid
from urllib.parse import urlsplit

import pytest
import stripe

CONFIG = "/api/stripe"


@pytest.fixture
def store(client, admin):
    original = client.get("/api/auth/me").json()["active_organization_id"]
    org_id = client.post("/api/orgs", json={"name": f"Store {uuid.uuid4()}"}).json()["id"]
    try:
        before = client.get(CONFIG).json()
        assert not before["configured"] and not before["enabled"] and not before["live_mode"]
        assert before["checkout_only"] is True
        url = urlsplit(before["webhook_url"]).path
        assert url == f"/api/stripe/webhook/{org_id}"
        secret = "whsec_" + secrets.token_urlsafe(24)
        config = client.put(CONFIG, json={"enabled": True, "live_mode": False, "signing_secret": secret})
        assert config.status_code == 200 and config.json()["configured"], config.text
        assert config.json()["checkout_only"] is True
        assert secret not in config.text and secret not in client.get(CONFIG).text
        series = client.post("/api/catalog/series", json={"doc_type": "invoice", "prefix": "WEB-"}).json()
        project = client.post("/api/projects", json={
            "name": "Shop", "invoice_series_id": series["id"],
        }).json()
        contact = client.post("/api/contacts", json={"kind": "customer", "legal_name": "Buyer"}).json()
        tax = client.post("/api/catalog/taxes", json={"name": "Sample", "kind": "vat", "rate": 21}).json()
        assignment = {
            "project_id": project["id"], "contact_id": contact["id"],
            "tax_id": tax["id"], "description": "Web hosting",
        }
        yield url, secret, assignment
    finally:
        assert client.post(f"/api/orgs/{original}/switch").status_code == 200
        assert client.delete(f"/api/orgs/{org_id}").status_code == 200


def _event(assignment=None, **changes):
    return {
        "id": "evt_test", "livemode": False, "object": "event", "type": "checkout.session.completed",
        "data": {"object": {
            "id": "cs_example", "payment_intent": "pi_example", "mode": "payment", "payment_status": "paid",
            "currency": "eur", "amount_total": 1210,
            "metadata": {f"cubebooks_{k}": v for k, v in (assignment or {}).items()},
            **changes,
        }},
    }


def _deliver(client, url, secret, event, *, timestamp=None, change_body=False):
    payload = json.dumps(event)
    signature = stripe.WebhookSignature.generate_signature_header(payload, secret, timestamp=timestamp)
    return client.post(
        url, content=payload + (" " if change_body else ""),
        headers={"Stripe-Signature": signature, "Content-Type": "application/json"},
    )


def test_stripe_checkout_is_signed_scoped_and_deduplicated(client, store):
    url, secret, assignment = store
    event = _event(assignment)
    cookies = dict(client.cookies)
    client.cookies.clear()
    try:
        assert client.get(CONFIG).status_code == 401
        assert client.post(url, json=event).status_code == 400
        assert _deliver(client, url, secret, event, change_body=True).status_code == 400
        assert _deliver(client, url, secret, event, timestamp=int(time.time()) - 600).status_code == 400
        assert _deliver(client, url, secret, {**event, "livemode": True}).status_code == 400
        assert _deliver(client, url, secret, _event(payment_status="unpaid")).status_code == 204
        assert _deliver(client, url, secret, _event(currency="xyz")).status_code == 422
        assert _deliver(client, url, secret, event).status_code == 204
        event.update({"id": "evt_another", "type": "checkout.session.async_payment_succeeded"})
        assert _deliver(client, url, secret, event).status_code == 204
        assert _deliver(client, url, secret, _event(amount_total=2000)).status_code == 409
    finally:
        client.cookies.update(cookies)
    result = client.get("/api/invoices").json()
    assert result["total"] == 1
    draft = result["items"][0]
    assert draft["status"] == "draft" and draft["full_number"] is None
    assert draft["subtotal"] == "10.00" and draft["total"] == "12.10"
    assert draft["contact_id"] == assignment["contact_id"] and draft["project_id"] == assignment["project_id"]
    assert draft["tags"] == ["order:stripe:test:pi_example"]
    assert client.get(CONFIG).json()["pending"] == []
    assert client.delete(f"/api/invoices/{draft['id']}").status_code == 204
    assert _deliver(client, url, secret, event).status_code == 204
    assert client.get("/api/invoices").json()["total"] == 0


def test_stripe_review_cannot_create_a_second_draft(client, store):
    url, secret, assignment = store
    assert _deliver(client, url, secret, _event()).status_code == 204
    assert _deliver(client, url, secret, _event()).status_code == 204
    pending, = client.get(CONFIG).json()["pending"]
    assert pending["amount"] == "12.10" and pending["currency"] == "EUR"
    review = f"{CONFIG}/payments/{pending['id']}/draft"
    invalid = {**assignment, "tax_id": str(uuid.uuid4())}
    assert client.post(review, json=invalid).status_code == 422
    assert client.get("/api/invoices").json()["total"] == 0
    assert client.post(review, json=assignment).json()["created"] is True
    assert client.post(review, json=assignment).status_code == 409
    assert client.get(CONFIG).json()["pending"] == []
    assert client.get("/api/invoices").json()["total"] == 1


@pytest.mark.parametrize("first,second", [(None, "pi_example"), ({"id": "pi_example"}, None)])
def test_paid_replays_with_or_without_intent_make_one_checkout_draft(client, store, first, second):
    url, secret, assignment = store
    initial = _event(assignment, payment_intent=first)
    subsequent = _event(assignment, payment_intent=second)
    subsequent.update({"id": "evt_async", "type": "checkout.session.async_payment_succeeded"})
    assert _deliver(client, url, secret, initial).status_code == 204
    assert _deliver(client, url, secret, subsequent).status_code == 204
    assert client.get("/api/invoices").json()["total"] == 1
    subsequent["data"]["object"]["amount_total"] = 2420
    assert _deliver(client, url, secret, subsequent).status_code == 409
    assert client.get(CONFIG).json()["pending"] == []


def test_delayed_checkout_waits_for_a_paid_event(client, store):
    url, secret, assignment = store
    unpaid = _event(assignment, payment_status="unpaid", payment_intent=None)
    assert _deliver(client, url, secret, unpaid).status_code == 204
    assert client.get("/api/invoices").json()["total"] == 0
    assert client.get(CONFIG).json()["pending"] == []
    paid = {**_event(assignment), "type": "checkout.session.async_payment_succeeded"}
    assert _deliver(client, url, secret, paid).status_code == 204
    assert _deliver(client, url, secret, unpaid).status_code == 204
    assert client.get("/api/invoices").json()["total"] == 1


def test_shared_link_preserves_hints_without_assigning_all_buyers_to_one_contact(client, store):
    url, secret, assignment = store
    one = _event(assignment, payment_link={"id": "plink_hosting"})
    two = _event(assignment, id="cs_second", payment_intent="pi_second", payment_link="plink_hosting")
    for event in (one, two, one):
        assert _deliver(client, url, secret, event).status_code == 204
    assert client.get("/api/invoices").json()["total"] == 0
    pending = client.get(CONFIG).json()["pending"]
    assert {p["reference"] for p in pending} == {"pi_example", "pi_second"}
    assert len(pending) == 2
    for p in pending:
        assert p["payment_link_id"] == "plink_hosting"
        assert p["suggested_project_id"] == assignment["project_id"]
        assert p["suggested_tax_id"] == assignment["tax_id"]
        assert p["suggested_description"] == assignment["description"]
        assert assignment["contact_id"] not in json.dumps(p)
    buyer = client.post("/api/contacts", json={"kind": "customer", "legal_name": "Second buyer"}).json()
    review = f"{CONFIG}/payments/{pending[0]['id']}/draft"
    result = client.post(review, json={**assignment, "contact_id": buyer["id"]}).json()
    assert client.get(f"/api/invoices/{result['invoice_id']}").json()["contact_id"] == buyer["id"]
    assert len(client.get(CONFIG).json()["pending"]) == 1


def test_link_for_one_customer_can_explicitly_request_automatic_drafts(client, store):
    url, secret, assignment = store
    event = _event({**assignment, "fixed_customer": "true"}, payment_link="plink_dedicated")
    assert _deliver(client, url, secret, event).status_code == 204
    assert client.get("/api/invoices").json()["items"][0]["contact_id"] == assignment["contact_id"]
    assert client.get(CONFIG).json()["pending"] == []


def test_unrecognized_project_and_tax_are_never_suggested(client, store):
    url, secret, assignment = store
    event = _event({**assignment, "project_id": str(uuid.uuid4()), "tax_id": "invalid"})
    assert _deliver(client, url, secret, event).status_code == 204
    pending, = client.get(CONFIG).json()["pending"]
    assert pending["suggested_project_id"] is None
    assert pending["suggested_tax_id"] is None
    assert pending["suggested_description"] == assignment["description"]


def test_other_stripe_flows_are_opt_in_and_survive_an_older_settings_client(client, store):
    url, secret, assignment = store
    direct = _event({**assignment, "source": "direct"}, id="pi_direct", amount_received=1210)
    direct["type"] = "payment_intent.succeeded"
    subscription = _event(
        assignment, id="in_example", status="paid", amount_due=1210, amount_paid=1210,
        amount_remaining=0, subscription="sub_example",
    )
    subscription["type"] = "invoice.payment_succeeded"
    for event in (direct, subscription):
        assert _deliver(client, url, secret, event).status_code == 204
    assert client.get("/api/invoices").json()["total"] == 0
    assert client.get(CONFIG).json()["pending"] == []
    data = {"enabled": True, "live_mode": False}
    assert client.put(CONFIG, json={**data, "checkout_only": False}).json()["checkout_only"] is False
    assert client.put(CONFIG, json=data).json()["checkout_only"] is False
    for event in (direct, subscription):
        assert _deliver(client, url, secret, event).status_code == 204
    assert client.get("/api/invoices").json()["total"] == 2


def test_checkout_replay_links_a_receipt_that_only_knew_the_intent(client, store):
    url, secret, assignment = store
    data = {"enabled": True, "live_mode": False, "checkout_only": False}
    assert client.put(CONFIG, json=data).status_code == 200
    direct = _event({**assignment, "source": "direct"}, id="pi_example", amount_received=1210)
    direct["type"] = "payment_intent.succeeded"
    assert _deliver(client, url, secret, direct).status_code == 204
    assert _deliver(client, url, secret, _event(assignment)).status_code == 204
    assert _deliver(client, url, secret, _event(assignment, payment_intent=None)).status_code == 204
    assert client.get("/api/invoices").json()["total"] == 1


def test_conflicting_session_or_payment_identity_is_rejected(client, store):
    url, secret, assignment = store
    assert _deliver(client, url, secret, _event(assignment)).status_code == 204
    assert _deliver(client, url, secret, _event(assignment, payment_intent="pi_conflict")).status_code == 409
    assert _deliver(client, url, secret, _event(assignment, id="cs_conflict")).status_code == 409
    assert client.get("/api/invoices").json()["total"] == 1


def test_intent_arriving_late_also_protects_against_separate_intent_delivery(client, store):
    url, secret, assignment = store
    data = {"enabled": True, "live_mode": False, "checkout_only": False}
    assert client.put(CONFIG, json=data).status_code == 200
    assert _deliver(client, url, secret, _event(assignment, payment_intent=None)).status_code == 204
    assert _deliver(client, url, secret, _event(assignment)).status_code == 204
    direct = _event({**assignment, "source": "direct"}, id="pi_example", amount_received=1210)
    direct["type"] = "payment_intent.succeeded"
    assert _deliver(client, url, secret, direct).status_code == 204
    assert client.get("/api/invoices").json()["total"] == 1


def test_stripe_wrong_references_stay_pending_and_dismissal_survives_replay(client, store):
    url, secret, assignment = store
    event = _event({**assignment, "contact_id": str(uuid.uuid4())})
    assert _deliver(client, url, secret, event).status_code == 204
    pending, = client.get(CONFIG).json()["pending"]
    assert client.put(CONFIG, json={"enabled": True, "live_mode": True}).json()["pending"] == []
    dismiss = f"{CONFIG}/payments/{pending['id']}/dismiss"
    assert client.post(dismiss).status_code == 409
    assert client.put(CONFIG, json={"enabled": True, "live_mode": False}).json()["pending"] == [pending]
    assert client.post(dismiss).status_code == 204
    assert _deliver(client, url, secret, event).status_code == 204
    assert client.get(CONFIG).json()["pending"] == []
    assert client.get("/api/invoices").json()["total"] == 0


def test_stripe_rotation_and_disable(client, store):
    url, secret, assignment = store
    data = {"enabled": True, "live_mode": False}
    invalid = client.put(CONFIG, json={**data, "signing_secret": "invalid-credential"})
    assert invalid.status_code == 422 and "invalid-credential" not in invalid.text
    new = "whsec_" + secrets.token_urlsafe(24)
    assert client.put(CONFIG, json={**data, "signing_secret": new}).status_code == 200
    assert _deliver(client, url, secret, _event(assignment)).status_code == 400
    assert _deliver(client, url, new, _event(assignment)).status_code == 204
    assert client.put(CONFIG, json={**data, "enabled": False}).status_code == 200
    assert _deliver(client, url, new, _event()).status_code == 404


def test_stripe_uses_the_signed_endpoint_tenant_independently_of_the_browser(client, store):
    url, secret, assignment = store
    store_org = client.get("/api/auth/me").json()["active_organization_id"]
    second = client.post("/api/orgs", json={"name": "Unrelated shop"}).json()["id"]
    try:
        other = client.put(CONFIG, json={
            "enabled": True, "live_mode": False, "signing_secret": "whsec_" + secrets.token_urlsafe(24),
        }).json()
        other_url = urlsplit(other["webhook_url"]).path
        assert _deliver(client, other_url, secret, _event(assignment)).status_code == 400
        assert _deliver(client, url, secret, _event(assignment)).status_code == 204
        assert client.get("/api/invoices").json()["total"] == 0
        assert client.get(CONFIG).json()["pending"] == []
        assert client.get("/api/auth/me").json()["active_organization_id"] == second
    finally:
        assert client.post(f"/api/orgs/{store_org}/switch").status_code == 200
        assert client.delete(f"/api/orgs/{second}").status_code == 200
    assert client.get("/api/invoices").json()["total"] == 1
