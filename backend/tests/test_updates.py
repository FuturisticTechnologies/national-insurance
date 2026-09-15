"""Partial updates to employees and contracts.

The interesting behaviour is not that a field changes. It is what a partial
update must not do: blank the fields it was not told about, move a tax code
without leaving an audit trail, or let a director lose their appointment date.
"""
from __future__ import annotations

from decimal import Decimal
from uuid import uuid4

from fastapi.testclient import TestClient


def _employee(client: TestClient, headers: dict[str, str], **overrides: object) -> dict:
    payload = {
        "first_name": "Edit",
        "last_name": "Target",
        "email": f"edit.target.{uuid4().hex[:8]}@example.co.uk",
        "national_insurance_number": "AB123456C",
        "tax_code": "1257L",
        "ni_category": "A",
        "employment_start_date": "2026-04-06",
        "job_title": "Analyst",
    } | overrides
    response = client.post("/api/v1/employees", json=payload, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()


def test_update_changes_only_the_fields_sent(
    client: TestClient,
    tenant_headers: dict[str, str],
) -> None:
    """The reason EmployeeUpdate exists at all.

    Reusing EmployeeCreate would apply its defaults to anything omitted, so
    renaming somebody would quietly reset their tax code to 1257L and their NI
    category to A - a silent payroll change from a form that said "rename".
    """
    employee = _employee(client, tenant_headers, tax_code="BR", ni_category="M")

    response = client.patch(
        f"/api/v1/employees/{employee['id']}",
        json={"job_title": "Senior Analyst"},
        headers=tenant_headers,
    )
    assert response.status_code == 200, response.text
    updated = response.json()
    assert updated["job_title"] == "Senior Analyst"
    assert updated["tax_code"] == "BR"
    assert updated["ni_category"] == "M"
    assert updated["first_name"] == employee["first_name"]
    assert updated["employee_number"] == employee["employee_number"]


def test_an_empty_update_is_accepted_and_changes_nothing(
    client: TestClient,
    tenant_headers: dict[str, str],
) -> None:
    employee = _employee(client, tenant_headers)
    response = client.patch(
        f"/api/v1/employees/{employee['id']}",
        json={},
        headers=tenant_headers,
    )
    assert response.status_code == 200
    assert response.json()["tax_code"] == employee["tax_code"]


def test_changing_the_tax_code_writes_history_and_supersedes_the_old_one(
    client: TestClient,
    tenant_headers: dict[str, str],
) -> None:
    """Editing a tax code must not bypass the audit trail.

    A plain column update would move the code payroll uses while the history
    still claimed the old one was in force - and the history is what HMRC asks
    for when it queries a deduction.
    """
    employee = _employee(client, tenant_headers)

    response = client.patch(
        f"/api/v1/employees/{employee['id']}",
        json={"tax_code": "D0"},
        headers=tenant_headers,
    )
    assert response.status_code == 200
    assert response.json()["tax_code"] == "D0"

    history = client.get(
        f"/api/v1/tax-code-history?employee_id={employee['id']}",
        headers=tenant_headers,
    )
    assert history.status_code == 200
    rows = history.json()
    active = [r for r in rows if r["status"] == "active"]
    superseded = [r for r in rows if r["status"] == "superseded"]
    assert len(active) == 1
    assert active[0]["tax_code"] == "D0"
    assert active[0]["source"] == "manual"
    assert [r["tax_code"] for r in superseded] == ["1257L"]


def test_setting_the_same_tax_code_does_not_add_history(
    client: TestClient,
    tenant_headers: dict[str, str],
) -> None:
    """Saving a form without touching the tax code should not look like a P6."""
    employee = _employee(client, tenant_headers)
    before = client.get(
        f"/api/v1/tax-code-history?employee_id={employee['id']}",
        headers=tenant_headers,
    ).json()

    client.patch(
        f"/api/v1/employees/{employee['id']}",
        json={"tax_code": "1257L", "job_title": "Analyst II"},
        headers=tenant_headers,
    )
    after = client.get(
        f"/api/v1/tax-code-history?employee_id={employee['id']}",
        headers=tenant_headers,
    ).json()
    assert len(after) == len(before)


def test_promoting_to_director_fills_in_the_appointment_date(
    client: TestClient,
    tenant_headers: dict[str, str],
) -> None:
    employee = _employee(client, tenant_headers)
    response = client.patch(
        f"/api/v1/employees/{employee['id']}",
        json={"is_director": True},
        headers=tenant_headers,
    )
    assert response.status_code == 200
    body = response.json()
    assert body["is_director"] is True
    # A director on the annual NI basis needs a date to pro-rata the threshold
    # from. Without one the calculation has no start.
    assert body["director_appointment_date"] == employee["employment_start_date"]


def test_demoting_a_director_clears_the_appointment_date(
    client: TestClient,
    tenant_headers: dict[str, str],
) -> None:
    employee = _employee(
        client,
        tenant_headers,
        is_director=True,
        director_appointment_date="2026-04-06",
    )
    response = client.patch(
        f"/api/v1/employees/{employee['id']}",
        json={"is_director": False},
        headers=tenant_headers,
    )
    assert response.status_code == 200
    assert response.json()["director_appointment_date"] is None


def test_update_rejects_an_unsupported_ni_category(
    client: TestClient,
    tenant_headers: dict[str, str],
) -> None:
    """Not every unused letter is invalid - Z is real (under-21 deferment).

    Q is not an NI category, so it is the one to test with.
    """
    employee = _employee(client, tenant_headers)
    assert (
        client.patch(
            f"/api/v1/employees/{employee['id']}",
            json={"ni_category": "Q"},
            headers=tenant_headers,
        ).status_code
        == 422
    )
    # And the real ones still go through.
    assert (
        client.patch(
            f"/api/v1/employees/{employee['id']}",
            json={"ni_category": "Z"},
            headers=tenant_headers,
        ).status_code
        == 200
    )


def test_employment_status_must_be_one_a_pay_run_understands(
    client: TestClient,
    tenant_headers: dict[str, str],
) -> None:
    """A pay run pays "active" employees and skips the rest.

    So a status it does not know - a typo, or "terminated" for a leaver - does
    not fail loudly anywhere. It quietly drops the person from every run.
    """
    employee = _employee(client, tenant_headers)
    url = f"/api/v1/employees/{employee['id']}"

    for status in ("terminated", "actve", None):
        response = client.patch(
            url, json={"employment_status": status}, headers=tenant_headers
        )
        assert response.status_code == 422, (status, response.text)
    assert client.get(url, headers=tenant_headers).json()["employment_status"] == "active"

    refused = client.post(
        "/api/v1/employees",
        json={
            "first_name": "Status",
            "last_name": "Typo",
            "email": f"status.typo.{uuid4().hex[:8]}@example.co.uk",
            "national_insurance_number": "AB123456C",
            "employment_start_date": "2026-04-06",
            "employment_status": "inactive",
        },
        headers=tenant_headers,
    )
    assert refused.status_code == 422, refused.text

    for status, stored in (("on_leave", "on_leave"), ("Leaver", "leaver"), ("active", "active")):
        response = client.patch(
            url, json={"employment_status": status}, headers=tenant_headers
        )
        assert response.status_code == 200, (status, response.text)
        assert response.json()["employment_status"] == stored


def test_update_of_a_missing_employee_is_404(
    client: TestClient,
    tenant_headers: dict[str, str],
) -> None:
    response = client.patch(
        f"/api/v1/employees/{uuid4()}",
        json={"job_title": "Ghost"},
        headers=tenant_headers,
    )
    assert response.status_code == 404


def test_contract_salary_can_be_changed(
    client: TestClient,
    tenant_headers: dict[str, str],
) -> None:
    employee = _employee(client, tenant_headers)
    contract = client.post(
        "/api/v1/employment-contracts",
        json={
            "employee_id": employee["id"],
            "pay_frequency": "monthly",
            "annual_salary": "36000.00",
            "effective_from": "2026-04-06",
            "is_primary": True,
        },
        headers=tenant_headers,
    )
    assert contract.status_code == 201

    response = client.patch(
        f"/api/v1/employment-contracts/{contract.json()['id']}",
        json={"annual_salary": "41000.00"},
        headers=tenant_headers,
    )
    assert response.status_code == 200
    body = response.json()
    assert Decimal(str(body["annual_salary"])) == Decimal("41000.00")
    # Untouched, not defaulted.
    assert body["pay_frequency"] == "monthly"
    assert body["is_primary"] is True


def test_contract_update_is_validated_like_creation(
    client: TestClient,
    tenant_headers: dict[str, str],
) -> None:
    """A PATCH must not accept what the create endpoint refuses.

    An unknown pay frequency has no periods per tax year, a negative salary is
    not a salary, and a null in a required field is a bad request rather than
    a clash with another contract.
    """
    employee = _employee(client, tenant_headers)
    contract = client.post(
        "/api/v1/employment-contracts",
        json={
            "employee_id": employee["id"],
            "pay_frequency": "monthly",
            "annual_salary": "36000.00",
            "effective_from": "2026-04-06",
            "is_primary": True,
        },
        headers=tenant_headers,
    )
    assert contract.status_code == 201, contract.text
    url = f"/api/v1/employment-contracts/{contract.json()['id']}"

    for change in (
        {"pay_frequency": "hourly"},
        {"contract_type": "zero_hours"},
        {"annual_salary": "-5000.00"},
        {"weekly_hours": "200"},
        {"pay_frequency": None},
        {"effective_from": None},
    ):
        response = client.patch(url, json=change, headers=tenant_headers)
        assert response.status_code == 422, (change, response.text)

    unchanged = client.get(url, headers=tenant_headers).json()
    assert unchanged["pay_frequency"] == "monthly"
    assert Decimal(str(unchanged["annual_salary"])) == Decimal("36000.00")

    # Valid values still go through.
    response = client.patch(
        url,
        json={"pay_frequency": "weekly", "contract_type": "fixed_term", "weekly_hours": "37.5"},
        headers=tenant_headers,
    )
    assert response.status_code == 200, response.text
    assert response.json()["pay_frequency"] == "weekly"


def test_a_contract_cannot_be_made_to_end_before_it_starts(
    client: TestClient,
    tenant_headers: dict[str, str],
) -> None:
    employee = _employee(client, tenant_headers)
    contract = client.post(
        "/api/v1/employment-contracts",
        json={
            "employee_id": employee["id"],
            "pay_frequency": "monthly",
            "annual_salary": "36000.00",
            "effective_from": "2026-04-06",
            "is_primary": True,
        },
        headers=tenant_headers,
    )
    response = client.patch(
        f"/api/v1/employment-contracts/{contract.json()['id']}",
        json={"effective_to": "2025-01-01"},
        headers=tenant_headers,
    )
    assert response.status_code == 422
    assert "before it starts" in response.json()["detail"]
