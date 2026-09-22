"""National Insurance reconciliation against HMRC published tables (M5-14).

Companion to ``docs/handbook/ni-reconciliation-evidence.md``, which records the
method and the open items. This is the executable half.

Every expected figure below is computed from the published 2026/27 thresholds
and rates, written out as arithmetic, and compared to the penny. None of them
came from running the engine. An engine checked against itself is checked
against nothing, so the working is in the file rather than the numbers alone -
if the engine changes and a case fails, the arithmetic here says which side is
wrong.

Comparison is exact, never to a tolerance. A penny on one employee is a penny
on fifty thousand payslips.

Periodic thresholds are HMRC's published table values (CA38), not the annual
figure divided by the period count. Monthly PT is £1,048, not £1,047.50.

2026/27, from ``NI_TAX_YEAR_REFERENCES``:

    LEL £6,708   PT £12,570   ST £5,000   UEL £50,270   UST £50,270
    Freeport/IZ UST £25,000
    employee main 8%   reduced 1.85%   deferred 2%   above UEL 2%
    employer 15%

    monthly       LEL 559   PT 1048   ST 417   UEL/UST 4189   FP/IZ 2083
    weekly        LEL 129   PT  242   ST  96   UEL/UST  967   FP/IZ  481
    fortnightly   LEL 258   PT  484   ST 192   UEL/UST 1934   FP/IZ  962
    four-weekly   LEL 516   PT  968   ST 384   UEL/UST 3868   FP/IZ 1924
"""
from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal

import pytest
from app.core.ni import (
    NI_CATEGORY_RULES,
    calculate_national_insurance,
    default_ni_reference,
)

TAX_YEAR = 2026


def gbp(value: str) -> Decimal:
    return Decimal(value)


@dataclass(frozen=True)
class Case:
    """One reconciled case. ``working`` is the hand computation, not a label."""

    ref: str
    category: str
    frequency: str
    pay: Decimal
    expected_employee: Decimal
    expected_employer: Decimal
    working: str
    period_number: int = 1
    previous_niable_ytd: Decimal = Decimal("0.00")
    previous_employee_ytd: Decimal = Decimal("0.00")
    previous_employer_ytd: Decimal = Decimal("0.00")
    is_director: bool = False
    director_method: str | None = None


# --------------------------------------------------------------------------
# Cases 1-11: the categories, on the periodic basis.
# --------------------------------------------------------------------------

PERIODIC_CASES: tuple[Case, ...] = (
    Case(
        ref="1",
        category="A",
        frequency="monthly",
        pay=gbp("400.00"),
        expected_employee=gbp("0.00"),
        expected_employer=gbp("0.00"),
        working="below ST 417 and PT 1048, so nil both sides",
    ),
    Case(
        ref="2",
        category="A",
        frequency="monthly",
        pay=gbp("900.00"),
        expected_employee=gbp("0.00"),
        expected_employer=gbp("72.45"),
        working="ee: below PT 1048 -> nil. er: (900 - 417) x 15% = 483 x 0.15",
    ),
    Case(
        ref="3",
        category="A",
        frequency="monthly",
        pay=gbp("3000.00"),
        expected_employee=gbp("156.16"),
        expected_employer=gbp("387.45"),
        working="ee: (3000 - 1048) x 8% = 1952 x 0.08. er: 2583 x 0.15",
    ),
    Case(
        ref="4",
        category="A",
        frequency="monthly",
        pay=gbp("5000.00"),
        expected_employee=gbp("267.50"),
        expected_employer=gbp("687.45"),
        working=(
            "ee: main (4189 - 1048) = 3141 x 8% = 251.28, "
            "plus (5000 - 4189) = 811 x 2% = 16.22. er: 4583 x 0.15"
        ),
    ),
    Case(
        ref="5",
        category="A",
        frequency="weekly",
        pay=gbp("1200.00"),
        expected_employee=gbp("62.66"),
        expected_employer=gbp("165.60"),
        working=(
            "ee: main (967 - 242) = 725 x 8% = 58.00, "
            "plus (1200 - 967) = 233 x 2% = 4.66. er: 1104 x 0.15"
        ),
    ),
    Case(
        ref="5a",
        category="A",
        frequency="fortnightly",
        pay=gbp("2000.00"),
        expected_employee=gbp("117.32"),
        expected_employer=gbp("271.20"),
        working=(
            "ee: main (1934 - 484) = 1450 x 8% = 116.00, "
            "plus 66 x 2% = 1.32. er: (2000 - 192) = 1808 x 0.15"
        ),
    ),
    Case(
        ref="5b",
        category="A",
        frequency="four_weekly",
        pay=gbp("4000.00"),
        expected_employee=gbp("234.64"),
        expected_employer=gbp("542.40"),
        working=(
            "ee: main (3868 - 968) = 2900 x 8% = 232.00, "
            "plus 132 x 2% = 2.64. er: (4000 - 384) = 3616 x 0.15"
        ),
    ),
    Case(
        ref="6",
        category="B",
        frequency="monthly",
        pay=gbp("3000.00"),
        expected_employee=gbp("36.11"),
        expected_employer=gbp("387.45"),
        working="ee: 1952 x 1.85% = 36.112 -> 36.11 half-up. er: unchanged by category",
    ),
    Case(
        ref="7",
        category="C",
        frequency="monthly",
        pay=gbp("3000.00"),
        expected_employee=gbp("0.00"),
        expected_employer=gbp("387.45"),
        working="over State Pension age: employee exempt, employer still liable",
    ),
    Case(
        ref="8",
        category="H",
        frequency="monthly",
        pay=gbp("3000.00"),
        expected_employee=gbp("156.16"),
        expected_employer=gbp("0.00"),
        working="apprentice: employer nil to UST 4189, and 3000 is below it",
    ),
    Case(
        ref="9",
        category="M",
        frequency="monthly",
        pay=gbp("3000.00"),
        expected_employee=gbp("156.16"),
        expected_employer=gbp("0.00"),
        working="under 21: employer nil to UST 4189",
    ),
    Case(
        ref="9a",
        category="M",
        frequency="monthly",
        pay=gbp("5000.00"),
        expected_employee=gbp("267.50"),
        expected_employer=gbp("121.65"),
        working=(
            "under 21 above UST: er (5000 - 4189) = 811 x 15% = 121.65. "
            "The zero-rating stops at UST, it is not unlimited"
        ),
    ),
    Case(
        ref="10",
        category="Z",
        frequency="monthly",
        pay=gbp("3000.00"),
        expected_employee=gbp("39.04"),
        expected_employer=gbp("0.00"),
        working="under 21 deferred: ee 1952 x 2% = 39.04. er nil to UST",
    ),
    Case(
        ref="11",
        category="X",
        frequency="monthly",
        pay=gbp("3000.00"),
        expected_employee=gbp("0.00"),
        expected_employer=gbp("0.00"),
        working="no liability: nil both sides",
    ),
)


# --------------------------------------------------------------------------
# Cases 12-14: directors.
# --------------------------------------------------------------------------

DIRECTOR_CASES: tuple[Case, ...] = (
    Case(
        ref="12",
        category="A",
        frequency="monthly",
        pay=gbp("4000.00"),
        period_number=6,
        previous_niable_ytd=gbp("20000.00"),
        is_director=True,
        director_method="annual",
        expected_employee=gbp("914.40"),
        expected_employer=gbp("2850.00"),
        working=(
            "annual basis on 24000 cumulative. "
            "ee: (24000 - 12570) = 11430 x 8% = 914.40, below annual UEL. "
            "er: (24000 - 5000) = 19000 x 15% = 2850.00"
        ),
    ),
    Case(
        ref="13",
        category="A",
        frequency="monthly",
        pay=gbp("4000.00"),
        period_number=3,
        previous_niable_ytd=gbp("8000.00"),
        is_director=True,
        director_method="alternative",
        expected_employee=gbp("236.16"),
        expected_employer=gbp("537.45"),
        working=(
            "alternative method before the final period is the periodic basis. "
            "ee: (4000 - 1048) = 2952 x 8% = 236.16. er: 3583 x 15% = 537.45"
        ),
    ),
    Case(
        ref="14",
        category="A",
        frequency="monthly",
        pay=gbp("4000.00"),
        period_number=12,
        previous_niable_ytd=gbp("44000.00"),
        previous_employee_ytd=gbp("2597.76"),
        previous_employer_ytd=gbp("5911.95"),
        is_director=True,
        director_method="alternative",
        expected_employee=gbp("236.64"),
        expected_employer=gbp("538.05"),
        working=(
            "final period true-up on 48000 annual. "
            "ee due 35430 x 8% = 2834.40, less 2597.76 paid = 236.64. "
            "er due 43000 x 15% = 6450.00, less 5911.95 paid = 538.05"
        ),
    ),
)

ALL_CASES = PERIODIC_CASES + DIRECTOR_CASES


def run(case: Case):  # type: ignore[no-untyped-def]
    return calculate_national_insurance(
        niable_pay=case.pay,
        ni_category=case.category,
        pay_frequency=case.frequency,
        period_number=case.period_number,
        previous_niable_pay_ytd=case.previous_niable_ytd,
        previous_employee_ni_ytd=case.previous_employee_ytd,
        previous_employer_ni_ytd=case.previous_employer_ytd,
        is_director=case.is_director,
        director_ni_method=case.director_method,
        reference=default_ni_reference(TAX_YEAR),
    )


# ------------------------------------------------------------ reference data


def test_the_reference_data_is_the_published_2026_27_set() -> None:
    # If this fails, every expected figure below is being compared against
    # different thresholds and the reconciliation means nothing.
    reference = default_ni_reference(TAX_YEAR)
    assert reference.lower_earnings_limit == gbp("6708.00")
    assert reference.primary_threshold == gbp("12570.00")
    assert reference.secondary_threshold == gbp("5000.00")
    assert reference.upper_earnings_limit == gbp("50270.00")
    assert reference.upper_secondary_threshold == gbp("50270.00")
    assert reference.employee_main_rate == Decimal("0.08")
    assert reference.employee_reduced_rate == Decimal("0.0185")
    assert reference.employee_deferred_rate == Decimal("0.02")
    assert reference.employee_additional_rate == Decimal("0.02")
    assert reference.employer_rate == Decimal("0.15")


def test_the_secondary_threshold_sits_below_the_primary() -> None:
    # The single most common reconciliation error: assuming one shared
    # threshold. An employer pays from £5,000 while the employee pays from
    # £12,570, which is most of a real payroll.
    reference = default_ni_reference(TAX_YEAR)
    assert reference.secondary_threshold < reference.primary_threshold


# --------------------------------------------------------------- the cases


@pytest.mark.parametrize("case", ALL_CASES, ids=lambda c: f"case-{c.ref}-cat-{c.category}")
def test_case_reconciles_to_the_penny(case: Case) -> None:
    result = run(case)

    assert result.employee_ni == case.expected_employee, (
        f"case {case.ref} employee NI: expected {case.expected_employee}, "
        f"got {result.employee_ni} — {case.working}"
    )
    assert result.employer_ni == case.expected_employer, (
        f"case {case.ref} employer NI: expected {case.expected_employer}, "
        f"got {result.employer_ni} — {case.working}"
    )


def test_every_category_is_reconciled_or_deliberately_out_of_scope() -> None:
    """The pack must not quietly stop covering a category somebody adds.

    Freeport and Investment Zone categories are out of scope for this client -
    no site qualifies - and are named here so the omission is a decision on
    the record rather than a gap.
    """
    out_of_scope = {"D", "E", "F", "I", "K", "L", "N", "S", "V", "J"}
    covered = {case.category for case in ALL_CASES}
    assert covered | out_of_scope == set(NI_CATEGORY_RULES)


def test_all_four_frequencies_are_covered() -> None:
    assert {case.frequency for case in PERIODIC_CASES} == {
        "weekly",
        "fortnightly",
        "four_weekly",
        "monthly",
    }


def test_both_director_methods_are_covered() -> None:
    methods = {(case.director_method, case.period_number) for case in DIRECTOR_CASES}
    assert ("annual", 6) in methods
    assert ("alternative", 3) in methods  # before the true-up
    assert ("alternative", 12) in methods  # the true-up itself


def test_the_alternative_method_true_up_lands_in_the_final_period() -> None:
    # Periods 1-11 are periodic, period 12 recomputes on the annual basis.
    before = run(next(c for c in DIRECTOR_CASES if c.ref == "13"))
    final = run(next(c for c in DIRECTOR_CASES if c.ref == "14"))

    assert before.calculation_basis == "director_alternative_period"
    assert final.calculation_basis == "director_alternative_final"


def test_the_annual_method_uses_the_annual_thresholds_from_period_one() -> None:
    annual = run(next(c for c in DIRECTOR_CASES if c.ref == "12"))
    assert annual.calculation_basis == "director_annual"
    assert annual.primary_threshold == gbp("12570.00")
    assert annual.secondary_threshold == gbp("5000.00")


# ------------------------------------------------------------- open item §4


def test_a_director_appointed_mid_year_still_gets_the_full_annual_threshold() -> None:
    """Case 15 is an open defect, recorded rather than left as a known-unknown.

    A director appointed part-way through the year is entitled to a threshold
    pro-rated over the remaining weeks. The engine applies the full annual
    figure, which understates their NI.

    This asserts the *current* behaviour on purpose. It is the marker that the
    defect is still open: when it is fixed, this test fails and points at
    §4 of the evidence pack. It affects no employee and no director in post
    for the whole year, which is every director in the client data set - so it
    is a defect, not an M5 release blocker.
    """
    appointed_in_month_7 = run(
        Case(
            ref="15",
            category="A",
            frequency="monthly",
            pay=gbp("24000.00"),
            period_number=12,
            is_director=True,
            director_method="annual",
            expected_employee=gbp("0.00"),  # unused: asserted below
            expected_employer=gbp("0.00"),
            working="see docstring",
        )
    )

    # Full annual PT, not the pro-rated figure a half-year appointment earns.
    assert appointed_in_month_7.primary_threshold == gbp("12570.00")
    assert appointed_in_month_7.employee_ni == gbp("914.40")  # (24000-12570) x 8%
