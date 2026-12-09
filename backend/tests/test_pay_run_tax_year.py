"""Regression: a pay run's tax year must agree with its payment date (SNOV-310).

Pay periods are unique per (tenant, tax year, pay frequency, period number), so
before this check the same month could be paid twice by resubmitting it with
only ``tax_year`` changed - the duplicate-period guard never saw a clash.
"""
from __future__ import annotations

from uuid import uuid4

from fastapi.testclient import TestClient

PAY_RUNS = "/api/v1/pay-runs"


def _employee_with_contract(client: TestClient, headers: dict[str, str]) -> str:
    employee = client.post(
        "/api/v1/employees",
        json={
            "first_name": "Tax",
            "last_name": "Year",
            "email": f"snov310-{uuid4().hex[:10]}@example.com",
            "national_insurance_number": f"AB{uuid4().int % 1_000_000:06d}C",
            "tax_code": "1257L",
            "employment_start_date": "2026-01-01",
        },
        headers=headers,
    )
    assert employee.status_code == 201, employee.text
    employee_id = employee.json()["id"]
    contract = client.post(
        "/api/v1/employment-contracts",
        json={
            "employee_id": employee_id,
            "pay_frequency": "monthly",
            "contract_type": "permanent",
            "annual_salary": "30000.00",
            "effective_from": "2026-01-01",
        },
        headers=headers | {"Idempotency-Key": f"snov310-contract-{uuid4()}"},
    )
    assert contract.status_code == 201, contract.text
    return employee_id


def test_same_month_cannot_be_run_again_under_another_tax_year(
    client: TestClient,
    tenant_headers: dict[str, str],
) -> None:
    employee_id = _employee_with_contract(client, tenant_headers)
    june = {
        "period_number": 3,
        "pay_frequency": "monthly",
        "period_start": "2026-06-06",
        "period_end": "2026-07-05",
        "payment_date": "2026-06-30",
        "employee_ids": [employee_id],
    }

    first = client.post(PAY_RUNS, json=june | {"tax_year": 2026}, headers=tenant_headers)
    assert first.status_code == 201, first.text

    # 2027 has published rates, so without the check this was calculated and
    # stored as a second, separate payroll for June 2026.
    again = client.post(PAY_RUNS, json=june | {"tax_year": 2027}, headers=tenant_headers)
    assert again.status_code == 422, again.text
    assert "payment_date must fall within tax year 2027-2028" in again.text

    runs = client.get(PAY_RUNS, headers=tenant_headers)
    assert runs.status_code == 200
    assert [run["id"] for run in runs.json()] == [first.json()["id"]]
