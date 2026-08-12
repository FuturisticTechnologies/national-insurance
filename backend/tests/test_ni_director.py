"""Director NI alternative-method projection.

The property that matters most is the last one in this file: a projection must
equal the pay run that follows it. A forecast that disagrees with the payslip
would be worse than not forecasting at all.
"""
from __future__ import annotations

from decimal import Decimal

import pytest
from app.core.ni import calculate_national_insurance, default_ni_reference
from app.core.ni_director import (
    MATERIAL_TRUE_UP,
    project_alternative_method,
    project_from_run_rate,
)

REFERENCE = default_ni_reference(2026)


def _project(
    *,
    elapsed: int = 11,
    to_date: str = "110000.00",
    employee_paid: str = "5000.00",
    employer_paid: str = "12000.00",
    remaining: str = "10000.00",
    category: str = "A",
    frequency: str = "monthly",
):
    return project_alternative_method(
        ni_category=category,
        pay_frequency=frequency,
        periods_elapsed=elapsed,
        niable_pay_to_date=Decimal(to_date),
        employee_ni_paid_to_date=Decimal(employee_paid),
        employer_ni_paid_to_date=Decimal(employer_paid),
        expected_remaining_niable_pay=Decimal(remaining),
        reference=REFERENCE,
    )


# ------------------------------------------------------------------- structure

def test_projection_reports_the_year_shape() -> None:
    projection = _project()
    assert projection.periods_in_year == 12
    assert projection.periods_elapsed == 11
    assert projection.periods_remaining == 1


def test_annual_niable_pay_is_the_sum_of_to_date_and_remaining() -> None:
    projection = _project(to_date="110000.00", remaining="10000.00")
    assert projection.projected_annual_niable_pay == Decimal("120000.00")


def test_category_is_normalised() -> None:
    assert _project(category="a").ni_category == "A"


@pytest.mark.parametrize(
    ("frequency", "periods"),
    [("monthly", 12), ("weekly", 52), ("fortnightly", 26), ("four_weekly", 13)],
)
def test_every_pay_frequency_is_supported(frequency: str, periods: int) -> None:
    projection = _project(elapsed=1, frequency=frequency)
    assert projection.periods_in_year == periods


def test_periods_elapsed_is_validated() -> None:
    with pytest.raises(ValueError, match="between 0 and 12"):
        _project(elapsed=13)


def test_negative_inputs_are_floored_not_trusted() -> None:
    projection = _project(to_date="-100.00", remaining="-100.00")
    assert projection.niable_pay_to_date == Decimal("0.00")
    assert projection.projected_remaining_niable_pay == Decimal("0.00")


# ---------------------------------------------------------------- the true-up

def test_underpaid_director_has_a_positive_true_up() -> None:
    # Periodic basis on a fluctuating salary under-collects against the annual
    # position, so the final period catches up.
    projection = _project(employee_paid="0.00")
    assert projection.projected_employee_true_up > Decimal("0.00")


def test_true_up_is_never_negative() -> None:
    # A director who has already paid more than the annual position owes
    # nothing further. NI is not refunded through the true-up.
    projection = _project(employee_paid="99999.00", employer_paid="99999.00")
    assert projection.projected_employee_true_up == Decimal("0.00")
    assert projection.projected_employer_true_up == Decimal("0.00")


def test_projected_year_total_is_paid_plus_true_up() -> None:
    projection = _project()
    assert projection.projected_employee_ni_for_year == (
        projection.employee_ni_paid_to_date + projection.projected_employee_true_up
    )


def test_material_flag_tracks_the_threshold() -> None:
    big = _project(employee_paid="0.00")
    assert big.projected_employee_true_up >= MATERIAL_TRUE_UP
    assert big.is_material

    none_owed = _project(employee_paid="99999.00")
    assert not none_owed.is_material


# -------------------------------------------------------------------- run rate

def test_run_rate_extrapolates_the_periods_already_paid() -> None:
    projection = project_from_run_rate(
        ni_category="A",
        pay_frequency="monthly",
        periods_elapsed=6,
        niable_pay_to_date=Decimal("60000.00"),
        employee_ni_paid_to_date=Decimal("2000.00"),
        employer_ni_paid_to_date=Decimal("6000.00"),
        reference=REFERENCE,
    )
    # £10,000/period for 6 elapsed => £60,000 across the 6 remaining.
    assert projection.projected_remaining_niable_pay == Decimal("60000.00")
    assert projection.projected_annual_niable_pay == Decimal("120000.00")


def test_run_rate_with_no_elapsed_periods_projects_nothing() -> None:
    projection = project_from_run_rate(
        ni_category="A",
        pay_frequency="monthly",
        periods_elapsed=0,
        niable_pay_to_date=Decimal("0.00"),
        employee_ni_paid_to_date=Decimal("0.00"),
        employer_ni_paid_to_date=Decimal("0.00"),
        reference=REFERENCE,
    )
    assert projection.projected_remaining_niable_pay == Decimal("0.00")


# ------------------------------------------------------------------ explanation

def test_explanation_mentions_the_amount_when_one_is_due() -> None:
    projection = _project(employee_paid="0.00")
    text = projection.explain()
    assert str(projection.projected_employee_true_up) in text
    assert "alternative method" in text


def test_explanation_says_so_when_nothing_is_due() -> None:
    assert "No National Insurance true-up" in _project(employee_paid="99999.00").explain()


# ------------------------------------------------- the property that matters

def test_projection_equals_the_pay_run_that_follows_it() -> None:
    """A projection must not be able to disagree with the actual final period."""
    to_date = Decimal("110000.00")
    remaining = Decimal("10000.00")
    employee_paid = Decimal("5000.00")
    employer_paid = Decimal("12000.00")

    projection = project_alternative_method(
        ni_category="A",
        pay_frequency="monthly",
        periods_elapsed=11,
        niable_pay_to_date=to_date,
        employee_ni_paid_to_date=employee_paid,
        employer_ni_paid_to_date=employer_paid,
        expected_remaining_niable_pay=remaining,
        reference=REFERENCE,
    )

    actual = calculate_national_insurance(
        niable_pay=remaining,
        ni_category="A",
        pay_frequency="monthly",
        period_number=12,
        previous_niable_pay_ytd=to_date,
        previous_employee_ni_ytd=employee_paid,
        previous_employer_ni_ytd=employer_paid,
        is_director=True,
        director_ni_method="alternative",
        reference=REFERENCE,
    )

    assert projection.projected_employee_true_up == actual.employee_ni
    assert projection.projected_employer_true_up == actual.employer_ni
    assert actual.calculation_basis == "director_alternative_final"
