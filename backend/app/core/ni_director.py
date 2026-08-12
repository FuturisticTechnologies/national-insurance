"""Forecast the final-period true-up for a director on the alternative method.

Background, from the M0 client workshops. A director using the **alternative
method** pays NI on the ordinary periodic basis for most of the year, and the
final period trues up to the annual position. That true-up can be a single
large deduction — which is precisely the thing that generates an employee query
on the day the payslip lands, when it is too late to explain it.

This module answers "what is that true-up going to be?" *before* the final
period is run, so payroll can tell the director in advance.

It deliberately does not reimplement any NI arithmetic. It drives
:func:`app.core.ni.calculate_national_insurance` on the annual basis and reads
the answer, so a projection can never disagree with the pay run that follows
it. Anything else would be a second implementation of NI, and a forecast that
contradicts the payslip is worse than no forecast.
"""
from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal

from app.core.ni import (
    NationalInsuranceReference,
    calculate_national_insurance,
    normalize_ni_category,
    periods_per_year,
)
from app.core.paye import money

#: A true-up at or above this is worth warning the director about ahead of time.
MATERIAL_TRUE_UP = Decimal("500.00")


@dataclass(frozen=True)
class DirectorNiProjection:
    """Projected year-end position for one director."""

    ni_category: str
    pay_frequency: str
    periods_in_year: int
    periods_elapsed: int
    niable_pay_to_date: Decimal
    projected_remaining_niable_pay: Decimal
    projected_annual_niable_pay: Decimal
    employee_ni_paid_to_date: Decimal
    employer_ni_paid_to_date: Decimal
    projected_employee_true_up: Decimal
    projected_employer_true_up: Decimal

    @property
    def periods_remaining(self) -> int:
        return self.periods_in_year - self.periods_elapsed

    @property
    def is_material(self) -> bool:
        """Whether the director should be told before the final payslip."""
        return self.projected_employee_true_up >= MATERIAL_TRUE_UP

    @property
    def projected_employee_ni_for_year(self) -> Decimal:
        return money(self.employee_ni_paid_to_date + self.projected_employee_true_up)

    @property
    def projected_employer_ni_for_year(self) -> Decimal:
        return money(self.employer_ni_paid_to_date + self.projected_employer_true_up)

    def explain(self) -> str:
        """One-paragraph plain-English summary, for the payroll team to send on."""
        if self.projected_employee_true_up <= Decimal("0.00"):
            return (
                "No National Insurance true-up is expected in the final period. "
                "Contributions paid on the periodic basis already meet the annual "
                "position."
            )
        return (
            f"A National Insurance true-up of £{self.projected_employee_true_up} is "
            f"expected in period {self.periods_in_year}. Directors on the "
            f"alternative method pay on the ordinary periodic basis through the "
            f"year, and the final period adjusts to the annual position. "
            f"Projected National Insurance for the year is "
            f"£{self.projected_employee_ni_for_year}."
        )


def project_alternative_method(
    *,
    ni_category: str,
    pay_frequency: str,
    periods_elapsed: int,
    niable_pay_to_date: Decimal,
    employee_ni_paid_to_date: Decimal,
    employer_ni_paid_to_date: Decimal,
    expected_remaining_niable_pay: Decimal,
    reference: NationalInsuranceReference,
) -> DirectorNiProjection:
    """Project the final-period true-up for a director on the alternative method.

    ``expected_remaining_niable_pay`` is the total expected across every
    remaining period, not a per-period figure — the annual basis only cares
    about the year total, so asking for it that way avoids implying a precision
    the method does not have.
    """
    category = normalize_ni_category(ni_category)
    periods = int(periods_per_year(pay_frequency))

    if periods_elapsed < 0 or periods_elapsed > periods:
        raise ValueError(f"periods_elapsed must be between 0 and {periods}")

    remaining = money(max(Decimal("0.00"), expected_remaining_niable_pay))
    to_date = money(max(Decimal("0.00"), niable_pay_to_date))

    # Drive the real engine on the annual basis. The figure it returns for the
    # final period *is* the true-up, by construction.
    final = calculate_national_insurance(
        niable_pay=remaining,
        ni_category=category,
        pay_frequency=pay_frequency,
        period_number=periods,
        previous_niable_pay_ytd=to_date,
        previous_employee_ni_ytd=money(employee_ni_paid_to_date),
        previous_employer_ni_ytd=money(employer_ni_paid_to_date),
        is_director=True,
        director_ni_method="alternative",
        reference=reference,
    )

    return DirectorNiProjection(
        ni_category=category,
        pay_frequency=pay_frequency,
        periods_in_year=periods,
        periods_elapsed=periods_elapsed,
        niable_pay_to_date=to_date,
        projected_remaining_niable_pay=remaining,
        projected_annual_niable_pay=money(to_date + remaining),
        employee_ni_paid_to_date=money(employee_ni_paid_to_date),
        employer_ni_paid_to_date=money(employer_ni_paid_to_date),
        projected_employee_true_up=final.employee_ni,
        projected_employer_true_up=final.employer_ni,
    )


def project_from_run_rate(
    *,
    ni_category: str,
    pay_frequency: str,
    periods_elapsed: int,
    niable_pay_to_date: Decimal,
    employee_ni_paid_to_date: Decimal,
    employer_ni_paid_to_date: Decimal,
    reference: NationalInsuranceReference,
) -> DirectorNiProjection:
    """Project using the average earnings so far as the forward run rate.

    The common case: nobody knows what the remaining periods will pay, so
    assume they look like the ones already run. With no periods elapsed there
    is no run rate to extrapolate, and the projection is zero rather than a
    guess.
    """
    periods = int(periods_per_year(pay_frequency))
    if periods_elapsed <= 0:
        remaining = Decimal("0.00")
    else:
        per_period = money(niable_pay_to_date / Decimal(periods_elapsed))
        remaining = money(per_period * Decimal(periods - periods_elapsed))

    return project_alternative_method(
        ni_category=ni_category,
        pay_frequency=pay_frequency,
        periods_elapsed=periods_elapsed,
        niable_pay_to_date=niable_pay_to_date,
        employee_ni_paid_to_date=employee_ni_paid_to_date,
        employer_ni_paid_to_date=employer_ni_paid_to_date,
        expected_remaining_niable_pay=remaining,
        reference=reference,
    )
