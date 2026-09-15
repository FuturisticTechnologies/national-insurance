"""scripts/seed_payroll_history.py must be safe to run twice."""
from __future__ import annotations

import importlib.util
from pathlib import Path
from uuid import uuid4

from fastapi.testclient import TestClient

from tests.test_milestone3 import _employee_payload

_SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "seed_payroll_history.py"


def _load_script():  # type: ignore[no-untyped-def]
    spec = importlib.util.spec_from_file_location("seed_payroll_history", _SCRIPT)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_rerun_skips_months_already_run(
    client: TestClient,
    tenant_headers: dict[str, str],
) -> None:
    seed = _load_script()
    employee = client.post(
        "/api/v1/employees",
        json=_employee_payload() | {"employment_start_date": "2026-01-01"},
        headers=tenant_headers,
    )
    assert employee.status_code == 201
    employee_id = employee.json()["id"]
    contract = client.post(
        "/api/v1/employment-contracts",
        json={
            "employee_id": employee_id,
            "pay_frequency": "monthly",
            "contract_type": "permanent",
            "annual_salary": "36000.00",
            "weekly_hours": "37.50",
            "effective_from": "2026-01-01",
        },
        headers=tenant_headers | {"Idempotency-Key": f"seed-contract-{uuid4()}"},
    )
    assert contract.status_code == 201

    # TestClient is an httpx.Client, so an empty base URL talks to the app.
    first = seed.run_payroll(client, "", tenant_headers, [employee_id])
    second = seed.run_payroll(client, "", tenant_headers, [employee_id])

    months = len(seed.TAX_MONTHS)
    assert first == (months, 0)
    assert second == (0, months)
    runs = client.get("/api/v1/pay-runs", headers=tenant_headers)
    assert runs.status_code == 200
    assert len(runs.json()) == months
