"""Tax years 2024/25 to 2027/28.

Two things are being guarded here.

The first is that the reference table is actually read. Until now the per-pay-
period NI thresholds were hard-coded as the 2026/27 figures, so every other
year's threshold columns were decoration: a 2024 pay run took the 2024 rates
and the 2026 thresholds and produced a confident wrong answer. With one year in
the table nothing could detect that. These tests compare against HMRC's own
published monthly and weekly tables, year by year, so the same thing cannot
happen again when 2028 is added.

The second is that a year with no published rates is refused rather than
guessed at. The lookup used to return the first row in the table for any year
at all while stamping the requested year onto the result.
"""
from __future__ import annotations

from decimal import Decimal
from uuid import uuid4

import pytest
from app.core.ni import (
    NI_TAX_YEAR_REFERENCES,
    PROVISIONAL_TAX_YEARS,
    _thresholds,
    default_ni_reference,
    ni_reference_for,
)
from app.core.paye import SUPPORTED_TAX_YEARS, paye_reference_for
from fastapi import HTTPException
from fastapi.testclient import TestClient

# GOV.UK "Rates and thresholds for employers", monthly table, per tax year.
# Transcribed from the published tables, not from this application's output.
HMRC_MONTHLY = {
    2024: {"lower_earnings_limit": 533, "primary_threshold": 1048,
           "secondary_threshold": 758, "upper_earnings_limit": 4189},
    2025: {"lower_earnings_limit": 542, "primary_threshold": 1048,
           "secondary_threshold": 417, "upper_earnings_limit": 4189},
    2026: {"lower_earnings_limit": 559, "primary_threshold": 1048,
           "secondary_threshold": 417, "upper_earnings_limit": 4189},
}

# The same tables, weekly.
HMRC_WEEKLY = {
    2024: {"lower_earnings_limit": 123, "primary_threshold": 242,
           "secondary_threshold": 175, "upper_earnings_limit": 967},
    2025: {"lower_earnings_limit": 125, "primary_threshold": 242,
           "secondary_threshold": 96, "upper_earnings_limit": 967},
    2026: {"lower_earnings_limit": 129, "primary_threshold": 242,
           "secondary_threshold": 96, "upper_earnings_limit": 967},
}


@pytest.mark.parametrize("tax_year", sorted(HMRC_MONTHLY))
def test_monthly_thresholds_match_the_published_table(tax_year: int) -> None:
    thresholds = _thresholds(default_ni_reference(tax_year), "monthly")
    for name, expected in HMRC_MONTHLY[tax_year].items():
        assert thresholds[name] == Decimal(expected), f"{tax_year} {name}"


@pytest.mark.parametrize("tax_year", sorted(HMRC_WEEKLY))
def test_weekly_thresholds_match_the_published_table(tax_year: int) -> None:
    thresholds = _thresholds(default_ni_reference(tax_year), "weekly")
    for name, expected in HMRC_WEEKLY[tax_year].items():
        assert thresholds[name] == Decimal(expected), f"{tax_year} {name}"


def test_fortnightly_is_the_weekly_table_doubled() -> None:
    """HMRC multiplies the weekly figures rather than dividing the annual ones.

    12,570 / 26 is 483.46, which rounds to 483. The weekly threshold doubled is
    484. The second is what HMRC publishes and what an RTI submission is
    reconciled against.
    """
    reference = default_ni_reference(2026)
    weekly = _thresholds(reference, "weekly")
    fortnightly = _thresholds(reference, "fortnightly")
    assert fortnightly["primary_threshold"] == weekly["primary_threshold"] * 2
    assert fortnightly["primary_threshold"] == Decimal("484.00")


def test_2024_and_2026_do_not_share_thresholds() -> None:
    """The regression itself, stated plainly.

    The employer secondary threshold fell from 9,100 to 5,000 and the employer
    rate rose from 13.8% to 15%. Sharing one hard-coded threshold table across
    years overstated 2024 employer NI by about 47 pounds per employee per
    month at this salary.
    """
    monthly_2024 = _thresholds(default_ni_reference(2024), "monthly")
    monthly_2026 = _thresholds(default_ni_reference(2026), "monthly")
    assert monthly_2024["secondary_threshold"] == Decimal("758")
    assert monthly_2026["secondary_threshold"] == Decimal("417")

    gross = Decimal("3000.00")
    er_2024 = (gross - monthly_2024["secondary_threshold"]) * ni_reference_for(2024)[
        "employer_rate"
    ]
    er_2026 = (gross - monthly_2026["secondary_threshold"]) * ni_reference_for(2026)[
        "employer_rate"
    ]
    assert round(er_2024, 2) == Decimal("309.40")
    assert round(er_2026, 2) == Decimal("387.45")


def test_every_supported_year_has_both_paye_and_ni_rates() -> None:
    """A year in one table and missing from the other fails mid-calculation."""
    assert SUPPORTED_TAX_YEARS == [2024, 2025, 2026, 2027]
    assert [item["tax_year"] for item in NI_TAX_YEAR_REFERENCES] == SUPPORTED_TAX_YEARS


@pytest.mark.parametrize("tax_year", [2019, 2023, 2028, 2100])
def test_a_year_without_published_rates_is_refused(tax_year: int) -> None:
    for lookup in (paye_reference_for, ni_reference_for):
        with pytest.raises(HTTPException) as raised:
            lookup(tax_year)
        assert raised.value.status_code == 422
        assert str(tax_year) in raised.value.detail


def test_2027_is_marked_provisional() -> None:
    """It is a carry-forward of 2026, because HMRC has not published 2027/28.

    The marker has to survive into the source string, because that is what the
    payslip and the UI display. A figure calculated on a guess must never look
    like a figure calculated on a published rate.
    """
    assert frozenset({2027}) == PROVISIONAL_TAX_YEARS
    assert ni_reference_for(2027)["source"].startswith("PROVISIONAL:")
    assert paye_reference_for(2027)["source"].startswith("PROVISIONAL:")
    assert not ni_reference_for(2026)["source"].startswith("PROVISIONAL:")


def test_framework_publishes_the_tax_years(
    client: TestClient,
    auth_headers: dict[str, str],
) -> None:
    response = client.get("/api/v1/framework", headers=auth_headers)
    assert response.status_code == 200
    years = response.json()["tax_years"]
    assert [y["tax_year"] for y in years] == [2024, 2025, 2026, 2027]
    assert [y["label"] for y in years] == ["2024/25", "2025/26", "2026/27", "2027/28"]
    assert [y["provisional"] for y in years] == [False, False, False, True]


def test_a_pay_run_for_an_unsupported_year_is_rejected(
    client: TestClient,
    tenant_headers: dict[str, str],
) -> None:
    employee = client.post(
        "/api/v1/employees",
        json={
            "first_name": "Out",
            "last_name": "Ofrange",
            "email": f"out.ofrange.{uuid4().hex[:8]}@example.co.uk",
            "national_insurance_number": "AB123456C",
            # Employed since 2023, so the pay run has somebody to pay and
            # fails on the tax year rather than on an empty employee list.
            "employment_start_date": "2023-04-06",
        },
        headers=tenant_headers,
    )
    assert employee.status_code == 201
    client.post(
        "/api/v1/employment-contracts",
        json={
            "employee_id": employee.json()["id"],
            "pay_frequency": "monthly",
            "annual_salary": "36000.00",
            "effective_from": "2023-04-06",
            "is_primary": True,
        },
        headers=tenant_headers,
    )

    response = client.post(
        "/api/v1/pay-runs",
        json={
            "tax_year": 2023,
            "period_number": 1,
            "pay_frequency": "monthly",
            "period_start": "2023-04-06",
            "period_end": "2023-05-05",
            "payment_date": "2023-04-30",
            "employee_ids": [employee.json()["id"]],
        },
        headers=tenant_headers,
    )
    # Refused, rather than calculated against whatever year happened to be
    # first in the table.
    assert response.status_code == 422
    assert "2023" in response.json()["detail"]


@pytest.mark.parametrize(
    ("tax_year", "expected_employee_ni", "expected_employer_ni"),
    [
        # 36,000 a year, category A, monthly, tax code BR.
        #   2024: ee (3000 - 1048) x 8%    = 156.16
        #         er (3000 -  758) x 13.8% = 309.40
        #   2025: ee (3000 - 1048) x 8%    = 156.16
        #         er (3000 -  417) x 15%   = 387.45
        (2024, Decimal("156.16"), Decimal("309.40")),
        (2025, Decimal("156.16"), Decimal("387.45")),
        (2026, Decimal("156.16"), Decimal("387.45")),
    ],
)
def test_pay_run_uses_the_rates_of_the_year_it_is_run_for(
    client: TestClient,
    tenant_headers: dict[str, str],
    tax_year: int,
    expected_employee_ni: Decimal,
    expected_employer_ni: Decimal,
) -> None:
    employee = client.post(
        "/api/v1/employees",
        json={
            "first_name": "Year",
            "last_name": str(tax_year),
            "email": f"year.{tax_year}.{uuid4().hex[:8]}@example.co.uk",
            "national_insurance_number": "AB123456C",
            "tax_code": "BR",
            "ni_category": "A",
            "employment_start_date": f"{tax_year}-04-06",
        },
        headers=tenant_headers,
    )
    assert employee.status_code == 201, employee.text
    employee_id = employee.json()["id"]

    contract = client.post(
        "/api/v1/employment-contracts",
        json={
            "employee_id": employee_id,
            "pay_frequency": "monthly",
            "annual_salary": "36000.00",
            "effective_from": f"{tax_year}-04-06",
            "is_primary": True,
        },
        headers=tenant_headers,
    )
    assert contract.status_code == 201, contract.text

    run = client.post(
        "/api/v1/pay-runs",
        json={
            "tax_year": tax_year,
            "period_number": 1,
            "pay_frequency": "monthly",
            "period_start": f"{tax_year}-04-06",
            "period_end": f"{tax_year}-05-05",
            "payment_date": f"{tax_year}-04-30",
            "employee_ids": [employee_id],
        },
        headers=tenant_headers,
    )
    assert run.status_code == 201, run.text
    line = run.json()["lines"][0]
    assert Decimal(str(line["gross_pay"])) == Decimal("3000.00")
    assert Decimal(str(line["paye_tax"])) == Decimal("600.00")  # BR, flat 20%
    assert Decimal(str(line["employee_ni"])) == expected_employee_ni
    assert Decimal(str(line["employer_ni"])) == expected_employer_ni
