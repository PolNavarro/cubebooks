"""Order retries, receipts, totals and project boundaries."""

import uuid

import pytest


@pytest.fixture
def shop(client, admin):
    original = client.get("/api/auth/me").json()["active_organization_id"]
    org = client.post("/api/orgs", json={"name": f"Shop {uuid.uuid4()}"})
    assert org.status_code == 201
    try:
        customer = client.post("/api/contacts", json={"legal_name": "Buyer", "kind": "customer"}).json()
        tax = client.post("/api/catalog/taxes", json={"name": "Test", "kind": "vat", "rate": "10"}).json()
        series = client.post("/api/catalog/series", json={"doc_type": "invoice", "prefix": "SHOP-"}).json()
        project = client.post("/api/projects", json={
            "name": "Shop", "invoice_series_id": series["id"],
        }).json()
        body = {
            "external_id": "store:Order-1", "contact_id": customer["id"],
            "currency": "EUR", "expected_total": "11.00",
            "lines": [{"description": "Web hosting", "qty": "2", "unit_price": "5", "tax_id": tax["id"]}],
        }
        yield project, body
    finally:
        assert client.post(f"/api/orgs/{original}/switch").status_code == 200


def test_order_receipt_is_stable_and_does_not_consume_a_number(client, shop):
    project, order = shop
    url = f"/api/projects/{project['id']}/billing/orders"
    first = client.post(url, json=order)
    assert first.status_code == 200, first.text
    assert first.json()["created"] is True
    invoice_id = first.json()["invoice_id"]
    draft = client.get(f"/api/invoices/{invoice_id}").json()
    assert draft["status"] == "draft" and draft["full_number"] is None
    assert draft["project_id"] == project["id"]
    assert draft["series_id"] == project["invoice_series_id"]
    assert draft["total"] == "11.00" and draft["tags"] == ["order:store:Order-1"]
    retry = client.post(url, json={**order, "expected_total": 11})
    assert retry.json() == {"invoice_id": invoice_id, "created": False}
    assert client.post(url, json={**order, "expected_total": 22}).status_code == 409
    assert client.get("/api/invoices").json()["total"] == 1
    series = client.get("/api/catalog/series").json()
    assert next(row for row in series if row["id"] == draft["series_id"])["next_number"] == 1
    assert client.delete(f"/api/invoices/{invoice_id}").status_code == 204
    assert client.post(url, json=order).status_code == 409
    assert client.get("/api/invoices").json()["total"] == 0


def test_reject_unsafe_orders_without_claiming_the_key(client, shop):
    project, order = shop
    url = f"/api/projects/{project['id']}/billing/orders"
    for fields, code in [
        ({"currency": "USD"}, 422),
        ({"expected_total": "10"}, 422),
        ({"contact_id": str(uuid.uuid4())}, 404),
        ({"lines": [{**order["lines"][0], "tax_id": str(uuid.uuid4())}]}, 404),
        ({"lines": [{**order["lines"][0], "qty": -1}]}, 422),
        ({"series_id": project["invoice_series_id"]}, 422),
        ({"auto_issue": True}, 422),
    ]:
        response = client.post(url, json={**order, **fields})
        assert response.status_code == code, response.text
    assert client.get("/api/invoices").json()["total"] == 0
    assert client.post(url, json=order).json()["created"] is True


def test_import_requires_an_active_project_series_and_keys_are_per_project(client, shop):
    project, order = shop
    create = {"name": "Second shop"}
    other = client.post("/api/projects", json=create).json()
    path = f"/api/projects/{other['id']}"
    url = f"{path}/billing/orders"
    assert client.post(url, json=order).status_code == 422
    create["invoice_series_id"] = project["invoice_series_id"]
    client.put(path, json={**create, "status": "archived"})
    assert client.post(url, json=order).status_code == 422
    client.put(path, json=create)
    assert client.post(url, json=order).json()["created"] is True
    assert client.post(f"/api/projects/{project['id']}/billing/orders", json=order).json()["created"]
    assert client.get("/api/invoices").json()["total"] == 2
