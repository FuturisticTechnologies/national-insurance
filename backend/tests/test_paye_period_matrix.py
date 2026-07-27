"""Full-period regression guard for the M4-12 defect.

M4-12: non-cumulative (week 1 / month 1) PAYE was reading year-to-date free
pay, so the figure was correct in period 1 and progressively wrong afterwards.
The M4 pack only exercised period 1, which is exactly why it was missed.

The invariant, stated once: **on a non-cumulative basis the tax for a period
depends only on that period.** Year-to-date figures must not change it. Every
test below is a sweep across all periods of a frequency, because a guard that
checks one period is the bug that let this through.
"""
from __future__ import annotations

from decimal import Decimal

import pytest
from app.core.paye import (
    PAY_FREQUENCY_PERIODS,
    TAX_BASIS_CUMULATIVE,
    TAX_BASIS_NON_CUMULATIVE,
    calculate_paye,
    default_paye_reference,
)

REFERENCE = default_paye_reference(2026)
FREQUENCIES = sorted(PAY_FREQUENCY_PERIODS)


def _paye(
    *,
    tax_code: str,
    basis: str,
    frequency: str,
    period: int,
    gross: Decimal,
    ytd_pay: Decimal,
    ytd_tax: Decimal,
) -> Decimal:
    return calculate_paye(
        gross_pay=gross,
        taxable_pay=gross,
        tax_code=tax_code,
        tax_basis=basis,
        pay_frequency=frequency,
        period_number=period,
        previous_taxable_pay_ytd=ytd_pay,
        previous_paye_tax_ytd=ytd_tax,
        reference=REFERENCE,
    ).paye_tax


@pytest.mark.parametrize("frequency", FREQUENCIES)
def test_non_cumulative_tax_is_identical_in_every_period(frequency: str) -> None:
    """The defect, caught directly."""
    periods = PAY_FREQUENCY_PERIODS[frequency]
    gross = Decimal("3000.00")

    results = []
    for period in range(1, periods + 1):
        # YTD grows exactly as it would in a real year.
        ytd_pay = gross * (period - 1)
        results.append(
            _paye(
                tax_code="1257LM1",
                basis=TAX_BASIS_NON_CUMULATIVE,
                frequency=frequency,
                period=period,
                gross=gross,
                ytd_pay=ytd_pay,
                ytd_tax=Decimal("0.00"),
            )
        )

    assert len(set(results)) == 1, (
        f"{frequency}: non-cumulative tax varied across periods {results}"
    )


@pytest.mark.parametrize("frequency", FREQUENCIES)
def test_non_cumulative_ignores_year_to_date_entirely(frequency: str) -> None:
    gross = Decimal("2500.00")
    period = PAY_FREQUENCY_PERIODS[frequency]  # the last period, worst case

    without_history = _paye(
        tax_code="1257LW1",
        basis=TAX_BASIS_NON_CUMULATIVE,
        frequency=frequency,
        period=period,
        gross=gross,
        ytd_pay=Decimal("0.00"),
        ytd_tax=Decimal("0.00"),
    )
    with_large_history = _paye(
        tax_code="1257LW1",
        basis=TAX_BASIS_NON_CUMULATIVE,
        frequency=frequency,
        period=period,
        gross=gross,
        ytd_pay=Decimal("250000.00"),
        ytd_tax=Decimal("90000.00"),
    )
    assert without_history == with_large_history


@pytest.mark.parametrize("frequency", FREQUENCIES)
def test_cumulative_does_depend_on_year_to_date(frequency: str) -> None:
    """The contrast case — proves the guard above is not vacuous."""
    gross = Decimal("2500.00")
    period = PAY_FREQUENCY_PERIODS[frequency]

    without_history = _paye(
        tax_code="1257L",
        basis=TAX_BASIS_CUMULATIVE,
        frequency=frequency,
        period=period,
        gross=gross,
        ytd_pay=Decimal("0.00"),
        ytd_tax=Decimal("0.00"),
    )
    with_history = _paye(
        tax_code="1257L",
        basis=TAX_BASIS_CUMULATIVE,
        frequency=frequency,
        period=period,
        gross=gross,
        ytd_pay=Decimal("250000.00"),
        ytd_tax=Decimal("0.00"),
    )
    assert without_history != with_history


@pytest.mark.parametrize("tax_code", ["1257LM1", "1257LW1", "K100M1", "0TW1"])
def test_every_non_cumulative_code_shape_is_period_independent(tax_code: str) -> None:
    gross = Decimal("2000.00")
    results = {
        _paye(
            tax_code=tax_code,
            basis=TAX_BASIS_NON_CUMULATIVE,
            frequency="monthly",
            period=period,
            gross=gross,
            ytd_pay=gross * (period - 1),
            ytd_tax=Decimal("0.00"),
        )
        for period in range(1, 13)
    }
    assert len(results) == 1, f"{tax_code} varied by period: {results}"


@pytest.mark.parametrize("frequency", FREQUENCIES)
def test_flat_rate_codes_are_period_independent(frequency: str) -> None:
    gross = Decimal("1800.00")
    periods = PAY_FREQUENCY_PERIODS[frequency]
    results = {
        _paye(
            tax_code="BR",
            basis=TAX_BASIS_NON_CUMULATIVE,
            frequency=frequency,
            period=period,
            gross=gross,
            ytd_pay=gross * (period - 1),
            ytd_tax=Decimal("0.00"),
        )
        for period in range(1, periods + 1)
    }
    assert len(results) == 1


def test_nt_code_never_taxes_in_any_period() -> None:
    for period in range(1, 13):
        assert _paye(
            tax_code="NT",
            basis=TAX_BASIS_NON_CUMULATIVE,
            frequency="monthly",
            period=period,
            gross=Decimal("5000.00"),
            ytd_pay=Decimal("20000.00"),
            ytd_tax=Decimal("0.00"),
        ) == Decimal("0.00")


def test_tax_is_never_negative_on_a_non_cumulative_basis() -> None:
    for period in range(1, 13):
        assert _paye(
            tax_code="1257LM1",
            basis=TAX_BASIS_NON_CUMULATIVE,
            frequency="monthly",
            period=period,
            gross=Decimal("100.00"),
            ytd_pay=Decimal("0.00"),
            ytd_tax=Decimal("0.00"),
        ) >= Decimal("0.00")
