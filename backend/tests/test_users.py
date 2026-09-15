"""Accounts and the role they hold.

Before these endpoints existed the only account was the seeded admin, which is
a superuser - so every session had every permission and role-based access could
not be exercised at all. These tests are mostly about the difference between an
account existing and an account being entitled to anything.
"""
from __future__ import annotations

from uuid import uuid4

from fastapi.testclient import TestClient


def _new_user(client: TestClient, headers: dict[str, str], role: str, **overrides: object) -> dict:
    payload = {
        "email": f"user.{uuid4().hex[:10]}@example.co.uk",
        "full_name": "Test Person",
        "password": "Password123!",
        "role": role,
    } | overrides
    return client.post("/api/v1/users", json=payload, headers=headers).json()


def test_a_created_user_can_sign_in_and_carries_its_role(
    client: TestClient,
    tenant_headers: dict[str, str],
) -> None:
    email = f"payroll.admin.{uuid4().hex[:8]}@example.co.uk"
    created = client.post(
        "/api/v1/users",
        json={
            "email": email,
            "full_name": "Payroll Admin",
            "password": "Password123!",
            "role": "payroll_admin",
        },
        headers=tenant_headers,
    )
    assert created.status_code == 201, created.text
    assert created.json()["role"] == "payroll_admin"
    assert created.json()["is_superuser"] is False

    signed_in = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "Password123!"},
    )
    assert signed_in.status_code == 200, signed_in.text
    body = signed_in.json()
    # The role and its permissions travel in the token, which is what every
    # endpoint reads. An account whose token said nothing would be refused
    # everywhere and look like a broken password.
    assert body["permissions"], "a payroll admin signed in with no permissions"


def test_roles_grant_different_permissions(
    client: TestClient,
    tenant_headers: dict[str, str],
) -> None:
    """The whole point of the role column, stated as an assertion."""
    granted: dict[str, set[str]] = {}
    for role in ("payroll_admin", "payroll_viewer", "employee_self_service"):
        email = f"{role}.{uuid4().hex[:8]}@example.co.uk"
        client.post(
            "/api/v1/users",
            json={
                "email": email,
                "full_name": role,
                "password": "Password123!",
                "role": role,
            },
            headers=tenant_headers,
        )
        body = client.post(
            "/api/v1/auth/login",
            json={"email": email, "password": "Password123!"},
        ).json()
        granted[role] = set(body["permissions"])

    assert "payroll:run" in granted["payroll_admin"]
    assert "payroll:run" not in granted["payroll_viewer"]
    assert granted["employee_self_service"] < granted["payroll_admin"]


def test_a_viewer_cannot_create_an_employee(
    client: TestClient,
    tenant_headers: dict[str, str],
) -> None:
    """Refused by the API, not merely hidden by the interface."""
    email = f"viewer.{uuid4().hex[:8]}@example.co.uk"
    client.post(
        "/api/v1/users",
        json={
            "email": email,
            "full_name": "Read Only",
            "password": "Password123!",
            "role": "payroll_viewer",
        },
        headers=tenant_headers,
    )
    token = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "Password123!"},
    ).json()
    viewer = {
        "Authorization": f"Bearer {token['access_token']}",
        "X-Tenant-ID": token["tenant_id"],
    }

    assert client.get("/api/v1/employees", headers=viewer).status_code == 200
    refused = client.post(
        "/api/v1/employees",
        json={
            "first_name": "Should",
            "last_name": "Fail",
            "email": f"should.fail.{uuid4().hex[:8]}@example.co.uk",
            "national_insurance_number": "AB123456C",
            "employment_start_date": "2026-04-06",
        },
        headers=viewer,
    )
    assert refused.status_code == 403


def test_a_viewer_cannot_create_users(
    client: TestClient,
    tenant_headers: dict[str, str],
) -> None:
    """Otherwise anyone could grant themselves anything."""
    email = f"viewer2.{uuid4().hex[:8]}@example.co.uk"
    client.post(
        "/api/v1/users",
        json={
            "email": email,
            "full_name": "Read Only",
            "password": "Password123!",
            "role": "payroll_viewer",
        },
        headers=tenant_headers,
    )
    token = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "Password123!"},
    ).json()
    viewer = {"Authorization": f"Bearer {token['access_token']}"}

    assert client.get("/api/v1/users", headers=viewer).status_code == 403
    assert (
        client.post(
            "/api/v1/users",
            json={
                "email": f"escalation.{uuid4().hex[:8]}@example.co.uk",
                "full_name": "Escalation",
                "password": "Password123!",
                "role": "tenant_owner",
            },
            headers=viewer,
        ).status_code
        == 403
    )


def test_an_unknown_role_is_refused_by_name(
    client: TestClient,
    tenant_headers: dict[str, str],
) -> None:
    """A typo must not create an account with no permissions and no explanation."""
    response = client.post(
        "/api/v1/users",
        json={
            "email": f"typo.{uuid4().hex[:8]}@example.co.uk",
            "full_name": "Typo",
            "password": "Password123!",
            "role": "payroll_administrator",
        },
        headers=tenant_headers,
    )
    assert response.status_code == 422
    detail = response.json()["detail"]
    assert "payroll_administrator" in detail
    assert "payroll_admin" in detail  # the list of known roles is offered


def test_sign_in_does_not_depend_on_the_case_of_the_email(
    client: TestClient,
    tenant_headers: dict[str, str],
) -> None:
    """An account is stored lower-cased, so sign-in has to compare the same way.

    Otherwise somebody who signs in with the address exactly as it was typed
    when their account was created is told their credentials are wrong.
    """
    email = f"Mixed.Case.{uuid4().hex[:8]}@Example.co.uk"
    created = client.post(
        "/api/v1/users",
        json={
            "email": email,
            "full_name": "Mixed Case",
            "password": "Password123!",
            "role": "payroll_viewer",
        },
        headers=tenant_headers,
    )
    assert created.status_code == 201, created.text

    for typed in (email, email.lower(), email.upper()):
        signed_in = client.post(
            "/api/v1/auth/login",
            json={"email": typed, "password": "Password123!"},
        )
        assert signed_in.status_code == 200, (typed, signed_in.text)

    admin = client.post(
        "/api/v1/auth/login",
        json={"email": "Admin@PayrollFuturistic.co.uk", "password": "Admin12345!"},
    )
    assert admin.status_code == 200, admin.text


def test_duplicate_email_is_a_conflict(
    client: TestClient,
    tenant_headers: dict[str, str],
) -> None:
    email = f"twice.{uuid4().hex[:8]}@example.co.uk"
    payload = {
        "email": email,
        "full_name": "First",
        "password": "Password123!",
        "role": "payroll_viewer",
    }
    assert client.post("/api/v1/users", json=payload, headers=tenant_headers).status_code == 201
    again = client.post("/api/v1/users", json=payload, headers=tenant_headers)
    assert again.status_code == 409


def test_a_short_password_is_refused(
    client: TestClient,
    tenant_headers: dict[str, str],
) -> None:
    """Eight characters, matching the sign-in form - anything less is unusable."""
    response = client.post(
        "/api/v1/users",
        json={
            "email": f"short.{uuid4().hex[:8]}@example.co.uk",
            "full_name": "Short",
            "password": "Pass1!",
            "role": "payroll_viewer",
        },
        headers=tenant_headers,
    )
    assert response.status_code == 422


def test_listing_users_shows_their_assigned_role(
    client: TestClient,
    tenant_headers: dict[str, str],
) -> None:
    created = _new_user(client, tenant_headers, "payroll_admin")
    listed = client.get("/api/v1/users", headers=tenant_headers)
    assert listed.status_code == 200
    match = [u for u in listed.json() if u["id"] == created["id"]]
    assert match and match[0]["role"] == "payroll_admin"
