"""Contract tests for the pay-run request.

:class:`PayRunCreate` rejects date and selection combinations that cannot be
meant, in particular a payment date that precedes the period it pays for. Each
one caught here is a run that would otherwise have been calculated against the
wrong inputs rather than refused.

The pay-frequency catalog is guarded separately in test_pay_frequency_catalog.py.

Pure schema checks - no database, no HTTP client.
"""
from __future__ import annotations

from datetime import date
from uuid import uuid4

import pytest
from app.schemas.payroll import PayRunCreate, uk_tax_year_bounds
from pydantic import ValidationError


def payload(**overrides):
    """A valid monthly pay run, with individual fields overridden per test."""
    base = {
        "tax_year": 2026,
        "period_number": 5,
        "pay_frequency": "monthly",
        "period_start": "2026-08-06",
        "period_end": "2026-09-05",
        "payment_date": "2026-08-31",
        "adjustments": [],
    }
    base.update(overrides)
    return base


# --------------------------------------------------------------- payment date
def test_payment_date_inside_the_period_is_accepted():
    run = PayRunCreate(**payload())
    assert run.payment_date.isoformat() == "2026-08-31"


def test_payment_date_equal_to_period_start_is_accepted():
    """Paying on the first day of the period is unusual but legitimate."""
    run = PayRunCreate(**payload(payment_date="2026-08-06"))
    assert run.payment_date == run.period_start


def test_payment_date_after_period_end_is_accepted():
    """Paying in arrears is normal; the deadline runs from the payment date."""
    run = PayRunCreate(**payload(payment_date="2026-09-12"))
    assert run.payment_date > run.period_end


def test_payment_date_before_period_start_is_rejected():
    with pytest.raises(ValidationError) as excinfo:
        PayRunCreate(**payload(payment_date="2026-07-31"))
    assert "payment_date cannot be before period_start" in str(excinfo.value)


def test_period_end_before_period_start_is_still_rejected():
    with pytest.raises(ValidationError) as excinfo:
        PayRunCreate(**payload(period_start="2026-09-05", period_end="2026-08-06"))
    assert "period_end cannot be before period_start" in str(excinfo.value)


# ------------------------------------------------------------------ tax year
def test_uk_tax_year_runs_from_6_april_to_5_april():
    assert uk_tax_year_bounds(2026) == (date(2026, 4, 6), date(2027, 4, 5))


@pytest.mark.parametrize(
    "payment_date", ["2026-04-06", "2027-04-05"], ids=["first-day", "last-day"]
)
def test_payment_date_on_either_edge_of_the_tax_year_is_accepted(payment_date):
    run = PayRunCreate(
        **payload(period_start="2026-04-01", period_end="2026-04-01", payment_date=payment_date)
    )
    assert run.payment_date.isoformat() == payment_date


@pytest.mark.parametrize(
    "payment_date",
    ["2026-04-05", "2027-04-06", "2031-06-30"],
    ids=["day-before", "day-after", "years-later"],
)
def test_payment_date_outside_the_tax_year_is_rejected(payment_date):
    """The pay period is keyed on tax_year, so a mismatch is a second run of the same month."""
    with pytest.raises(ValidationError) as excinfo:
        PayRunCreate(
            **payload(period_start="2026-04-01", period_end="2026-04-01", payment_date=payment_date)
        )
    assert "payment_date must fall within tax year 2026-2027" in str(excinfo.value)


# ------------------------------------------------------------ employee scope
def test_employee_ids_may_be_omitted_for_the_whole_workforce():
    assert PayRunCreate(**payload()).employee_ids is None


def test_distinct_employee_ids_are_accepted():
    ids = [uuid4(), uuid4(), uuid4()]
    run = PayRunCreate(**payload(employee_ids=[str(i) for i in ids]))
    assert run.employee_ids == ids


def test_repeated_employee_id_is_rejected():
    """A repeat would be absorbed by the eligibility query and silently ignored."""
    duplicated = str(uuid4())
    with pytest.raises(ValidationError) as excinfo:
        PayRunCreate(**payload(employee_ids=[duplicated, str(uuid4()), duplicated]))
    assert "cannot contain the same employee twice" in str(excinfo.value)


def test_empty_employee_ids_is_rejected():
    with pytest.raises(ValidationError) as excinfo:
        PayRunCreate(**payload(employee_ids=[]))
    assert "at least one employee" in str(excinfo.value)


# ------------------------------------------------------- period number bounds
@pytest.mark.parametrize(
    "frequency,period_number",
    [("weekly", 52), ("fortnightly", 26), ("four_weekly", 13), ("monthly", 12)],
)
def test_final_period_of_each_frequency_is_accepted(frequency, period_number):
    run = PayRunCreate(**payload(pay_frequency=frequency, period_number=period_number))
    assert run.period_number == period_number


@pytest.mark.parametrize(
    "frequency,period_number",
    [("weekly", 53), ("fortnightly", 27), ("four_weekly", 14), ("monthly", 13)],
)
def test_period_number_beyond_the_frequency_is_rejected(frequency, period_number):
    with pytest.raises(ValidationError) as excinfo:
        PayRunCreate(**payload(pay_frequency=frequency, period_number=period_number))
    assert "period_number cannot exceed" in str(excinfo.value)


def test_unsupported_pay_frequency_is_rejected():
    with pytest.raises(ValidationError):
        PayRunCreate(**payload(pay_frequency="quarterly"))
