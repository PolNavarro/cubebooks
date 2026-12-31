"""Use separate organizations so changing defaults never renumbers shared tests."""

import uuid

import pytest

CATALOG = "/api/catalog/series"
PRESETS = CATALOG + "/invoice-presets"
PREFIXES = ["IT-", "NWN-", "SMP-", "HST-"]


@pytest.fixture
def customer(client, admin):
    original = client.get("/api/auth/me").json()["active_organization_id"]
    org = client.post("/api/orgs", json={"name": f"Series {uuid.uuid4()}"})
    assert org.status_code == 201
    try:
        contact = client.post("/api/contacts", json={"kind": "customer", "legal_name": "Series example"})
        assert contact.status_code == 201
        yield {
            "contact_id": contact.json()["id"],
            "lines": [{"description": "Development", "qty": "1", "unit_price": "10"}],
        }
    finally:
        assert client.post(f"/api/orgs/{original}/switch").status_code == 200


def _create(client, prefix, **options):
    result = client.post(CATALOG, json={"doc_type": "invoice", "prefix": prefix, **options})
    assert result.status_code == 201, result.text
    return result.json()


def _issue(client, customer, series_id, year):
    draft = client.post("/api/invoices", json={**customer, "series_id": series_id})
    assert draft.status_code == 201, draft.text
    assert draft.json()["full_number"] is None
    result = client.post(
        f"/api/invoices/{draft.json()['id']}/issue", params={"issue_date": f"{year}-03-20"}
    )
    assert result.status_code == 200, result.text
    return result.json()["full_number"]


def test_presets_are_idempotent_and_keep_counters_separate(client, customer):
    before = client.get(CATALOG).json()
    existing = _create(client, "IT-")
    assert _issue(client, customer, existing["id"], 2111) == "IT-2111-0001"
    first = client.post(PRESETS)
    assert first.status_code == 200, first.text
    rows = first.json()
    assert [row["prefix"] for row in rows] == PREFIXES
    assert rows[0]["id"] == existing["id"] and rows[0]["next_number"] == 2
    assert [row["in_use"] for row in rows] == [True, False, False, False]
    assert client.post(PRESETS).json() == rows
    assert len(client.get(CATALOG).json()) == len(before) + 4
    for row in rows[1:]:
        assert _issue(client, customer, row["id"], 2111) == f"{row['prefix']}2111-0001"
    for row in rows:
        for year, number in [(2111, 2), (2112, 1)]:
            assert _issue(client, customer, row["id"], year) == f"{row['prefix']}{year}-{number:04d}"
    after = client.get(CATALOG).json()
    assert all(original in after for original in before)
    assert all(row["in_use"] for row in after if row["prefix"] in PREFIXES)


def test_presets_abort_on_incompatible_existing_prefix(client, customer):
    _create(client, "HST-", format="%YY%-%NN%")
    before = client.get(CATALOG).json()
    assert client.post(PRESETS).status_code == 409
    assert client.get(CATALOG).json() == before


def test_guard_changes_and_switch_defaults(client, customer):
    custom = _create(client, "PRE-")
    path = f"{CATALOG}/{custom['id']}"
    assert client.post(CATALOG, json={"doc_type": "invoice", "prefix": " pre- "}).status_code == 409
    assert client.put(path, json={"doc_type": "quote"}).status_code == 422
    assert client.put(path, json={"doc_type": "invoice", "prefix": "R-"}).status_code == 409
    updated = client.put(path, json={"doc_type": "invoice", "prefix": "SALE-", "is_default": True})
    assert updated.status_code == 200, updated.text
    defaults = [s for s in client.get(CATALOG).json() if s["is_default"] and s["doc_type"] == "invoice"]
    assert [s["id"] for s in defaults] == [custom["id"]]
    assert client.put(path, json={"doc_type": "invoice", "is_default": False}).status_code == 422
    assert _issue(client, customer, None, 2111) == "SALE-2111-0001"
    for change in ({"next_number": 1}, {"prefix": "NEW-"}, {"year_reset": False}):
        assert client.put(path, json={"doc_type": "invoice", **change}).status_code == 409
    assert _issue(client, customer, custom["id"], 2111) == "SALE-2111-0002"


def test_wrong_type_and_unknown_series_are_rejected_on_create_and_edit(client, customer):
    choice = _create(client, "PICK-")
    wrong = next(s for s in client.get(CATALOG).json() if s["doc_type"] == "quote")
    draft = client.post("/api/invoices", json={**customer, "series_id": choice["id"]}).json()
    path = f"/api/invoices/{draft['id']}"
    for series_id, expected in ((wrong["id"], 422), (str(uuid.uuid4()), 404)):
        payload = {**customer, "series_id": series_id}
        assert client.post("/api/invoices", json=payload).status_code == expected
        assert client.put(path, json=payload).status_code == expected
    assert client.put(path, json=customer).json()["series_id"] == choice["id"]
    credit = client.post("/api/invoices", json={**customer, "kind": "credit_note", "series_id": choice["id"]})
    assert credit.status_code == 422
    move = client.put(f"{CATALOG}/{choice['id']}", json={"doc_type": "invoice", "prefix": "MOVED-"})
    assert move.status_code == 409


def test_invalid_number_format_and_counter(client, admin):
    for fields in [
        {"format": "%NNNN%"}, {"format": "%YYYY%-%NN%-%NN%"}, {"format": "%YYYY%-%M%"},
        {"format": "%YYYY%-%GUESS%-%N%"}, {"prefix": "X" * 20, "format": "%YYYY%-%" + "N" * 20 + "%"},
        {"prefix": "bad%prefix"}, {"next_number": 0},
    ]:
        response = client.post(CATALOG, json={"doc_type": "invoice", "prefix": "INVALID-", **fields})
        assert response.status_code == 422, (fields, response.text)
