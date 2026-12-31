"""Verify invoice routing via the public API, away from the shared counters."""

import uuid

import pytest

CONTACT = {"kind": "customer", "legal_name": "Routing customer"}
PROJECT = {"name": "Support"}
LINES = [{"description": "Maintenance", "qty": "1", "unit_price": "100"}]
CATALOG = "/api/catalog/series"


def _create(client, path, body):
    response = client.post(path, json=body)
    assert response.status_code == 201, response.text
    return response.json()


@pytest.fixture
def series(client, admin):
    original = client.get("/api/auth/me").json()["active_organization_id"]
    foreign = next(s["id"] for s in client.get(CATALOG).json() if s["doc_type"] == "invoice")
    _create(client, "/api/orgs", {"name": f"Routing {uuid.uuid4()}"})
    try:
        rows = client.get(CATALOG).json()
        ids = {s["doc_type"]: s["id"] for s in rows if s["is_default"]}
        ids["foreign"] = foreign
        for key in ("customer", "project", "manual"):
            ids[key] = _create(client, CATALOG, {"doc_type": "invoice", "prefix": f"{key}-"})["id"]
        yield ids
    finally:
        assert client.post(f"/api/orgs/{original}/switch").status_code == 200


@pytest.fixture
def customer(client, series):
    return _create(client, "/api/contacts", {**CONTACT, "invoice_series_id": series["customer"]})


def test_invoice_priority_and_manual_choice_survive_draft_edits(client, series, customer):
    plain = _create(client, "/api/contacts", {**CONTACT, "legal_name": "No preference"})
    body = {"contact_id": plain["id"], "lines": LINES}
    assert _create(client, "/api/invoices", body)["series_id"] == series["invoice"]
    body["contact_id"] = customer["id"]
    assert _create(client, "/api/invoices", body)["series_id"] == series["customer"]

    project = {**PROJECT, "contact_id": customer["id"], "invoice_series_id": series["project"]}
    body["project_id"] = _create(client, "/api/projects", project)["id"]
    assert _create(client, "/api/invoices", body)["series_id"] == series["project"]
    draft = _create(client, "/api/invoices", {**body, "series_id": series["manual"]})
    assert draft["series_id"] == series["manual"]
    edited = client.put(f"/api/invoices/{draft['id']}", json={**body, "notes": "Updated"})
    assert edited.status_code == 200, edited.text
    assert edited.json()["series_id"] == series["manual"]
    assert edited.json()["project_id"] == body["project_id"]


@pytest.mark.parametrize(("path", "body"), [("/api/contacts", CONTACT), ("/api/projects", PROJECT)])
def test_preference_validation_omission_and_clear(client, series, path, body):
    item = _create(client, path, {**body, "invoice_series_id": series["customer"]})
    assert item["invoice_series_id"] == series["customer"]
    target = f"{path}/{item['id']}"
    for key, status in (("foreign", 404), ("quote", 422)):
        invalid = {**body, "invoice_series_id": series[key]}
        assert client.post(path, json=invalid).status_code == status
        assert client.put(target, json=invalid).status_code == status

    edited = client.put(target, json={**body, "notes": "Older client omits the preference"})
    assert edited.status_code == 200, edited.text
    assert edited.json()["invoice_series_id"] == series["customer"]
    cleared = client.put(target, json={**body, "invoice_series_id": None})
    assert cleared.status_code == 200, cleared.text
    assert cleared.json()["invoice_series_id"] is None


def test_milestone_billing_uses_project_or_explicit_series(client, series, customer):
    project = _create(client, "/api/projects", {
        **PROJECT, "contact_id": customer["id"], "billing_mode": "fixed_price",
        "invoice_series_id": series["project"],
    })
    path = f"/api/projects/{project['id']}"
    for key in ("project", "manual"):
        milestone = _create(client, f"{path}/milestones", {"name": key, "amount": "500"})
        selection = {"milestone_ids": [milestone["id"]]}
        if key == "manual":
            selection["series_id"] = series["manual"]
        invoice = _create(client, f"{path}/billing/milestone-invoice", selection)
        assert invoice["series_id"] == series[key]
        assert invoice["project_id"] == project["id"]
        assert invoice["full_number"] is None


def test_hourly_billing_uses_project_series(client, series, customer):
    project = _create(client, "/api/projects", {
        **PROJECT, "contact_id": customer["id"], "hourly_rate": "100",
        "invoice_series_id": series["project"],
    })
    employee = _create(client, "/api/payroll/employees", {"name": "Engineer", "gross_monthly": "3000"})
    entry = _create(client, "/api/projects/time/entries", {
        "project_id": project["id"], "employee_id": employee["id"], "entry_date": "2072-01-05", "hours": "2",
    })
    approved = client.post("/api/projects/time/entries/approve", json={"entry_ids": [entry["id"]]})
    assert approved.status_code == 200, approved.text
    invoice = _create(client, f"/api/projects/{project['id']}/billing/invoice", {})
    assert invoice["series_id"] == series["project"]
    assert invoice["project_id"] == project["id"]


def test_recurring_template_keeps_its_choice_when_customer_changes_preference(client, series, customer):
    body = {
        "name": "Hosting", "contact_id": customer["id"], "frequency": "monthly",
        "next_run_date": "2073-02-01", "template_lines": LINES,
    }
    template = _create(client, "/api/recurring-invoices", body)
    assert template["series_id"] == series["customer"]
    changed = client.put(f"/api/contacts/{customer['id']}", json={
        **CONTACT, "invoice_series_id": series["manual"],
    })
    assert changed.status_code == 200, changed.text
    path = f"/api/recurring-invoices/{template['id']}"
    edited = client.put(path, json={**body, "name": "Managed hosting"})
    assert edited.status_code == 200, edited.text
    assert edited.json()["series_id"] == series["customer"]
    run = client.post(f"{path}/run-now")
    assert run.status_code == 200, run.text
    assert run.json()["status"] == "issued"
    assert run.json()["invoice_full_number"] == "customer-2073-0001"
    invoice = client.get(f"/api/invoices/{run.json()['invoice_id']}").json()
    assert invoice["series_id"] == series["customer"]


def test_quote_conversion_switches_to_customer_invoice_series(client, series, customer):
    quote = _create(client, "/api/quotes", {"contact_id": customer["id"], "lines": LINES})
    assert quote["series_id"] == series["quote"]
    path = f"/api/quotes/{quote['id']}"
    assert client.post(f"{path}/issue", params={"issue_date": "2073-05-01"}).status_code == 200
    assert client.post(f"{path}/accept").status_code == 200
    converted = client.post(f"{path}/convert")
    assert converted.status_code == 200, converted.text
    assert converted.json()["series_id"] == series["customer"]
    assert converted.json()["full_number"] is None
