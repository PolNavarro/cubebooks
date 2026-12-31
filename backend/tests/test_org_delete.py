"""Organization deletion: full purge + guards."""


def test_delete_org_purges_everything(client, admin):
    created = client.post("/api/orgs", json={"name": "Borrable SL"}).json()
    org_id = created["id"]
    # Some data inside the doomed org (it is now active after creation)
    created_contact = client.post("/api/contacts", json={
        "kind": "customer", "legal_name": "Cliente Efimero", "payment_terms_days": 30,
    })
    assert created_contact.status_code == 201, created_contact.text
    assert client.get("/api/contacts").json()

    response = client.delete(f"/api/orgs/{org_id}")
    assert response.status_code == 200, response.text
    assert response.json()["deleted"] == "Borrable SL"

    # The org is gone from listings; switching back is forbidden; the session
    # heals onto the remaining bootstrap org.
    orgs = client.get("/api/orgs").json()
    assert all(o["id"] != org_id for o in orgs)
    assert client.post(f"/api/orgs/{org_id}/switch").status_code == 403
    me = client.get("/api/auth/me").json()
    assert me["active_organization_id"] != org_id
    # And the ephemeral contact did not leak into the surviving org
    names = [c["legal_name"] for c in client.get("/api/contacts").json()]
    assert "Cliente Efimero" not in names


def test_cannot_delete_only_org(client, admin):
    # Give the invited admin exactly one membership, without ever adding an
    # extra admin to the shared organization used by the last-admin tests.
    original = client.get("/api/auth/me").json()["active_organization_id"]
    created = client.post("/api/orgs", json={"name": "Single membership"})
    assert created.status_code == 201, created.text
    org_id = created.json()["id"]
    try:
        invite = client.post("/api/orgs/current/invitations", json={
            "email": "solo-org@example.com", "role": "admin",
        })
        assert invite.status_code == 201, invite.text
        accepted = client.post(f"/api/orgs/invitations/{invite.json()['token']}/accept", json={
            "name": "Solo Org", "password": "password-123456",
        })
        assert accepted.status_code == 200, accepted.text
        solo = client.post("/api/auth/login", json={
            "email": "solo-org@example.com", "password": "password-123456",
        })
        assert solo.status_code == 200, solo.text
        memberships = client.get("/api/orgs").json()
        assert [(o["id"], o["role"]) for o in memberships] == [(org_id, "admin")]
        response = client.delete(f"/api/orgs/{org_id}")
        assert response.status_code == 422, response.text
    finally:
        restored = client.post("/api/auth/login", json={
            "email": "admin@example.com", "password": "test-password-123",
        })
        assert restored.status_code == 200, restored.text
        assert client.post(f"/api/orgs/{original}/switch").status_code == 200
        assert client.delete(f"/api/orgs/{org_id}").status_code == 200
