"""Drift guard for the pay-frequency reference data.

Periods-per-tax-year is declared in three independent places:

* ``app.core.payroll_framework.PAY_FREQUENCIES`` - the catalog served to clients
* ``app.core.paye.PAY_FREQUENCY_PERIODS``        - used to period-slice PAYE
* ``app.core.ni.PAY_FREQUENCY_PERIODS``          - used to period-slice NI

Nothing in the application forces them to agree. A frequency added to the
catalog but missed in an engine would divide annual salary by the wrong number,
which produces a wrong payslip rather than an error anybody sees.

Same approach ``test_rbac_matrix.py`` already takes for the role and permission
catalog: derive the invariant, assert it, and let a mismatch fail the build.
"""
from __future__ import annotations

import pytest
from app.core.ni import PAY_FREQUENCY_PERIODS as NI_PERIODS
from app.core.paye import PAY_FREQUENCY_PERIODS as PAYE_PERIODS
from app.core.payroll_framework import PAY_FREQUENCIES

CATALOG_PERIODS = {
    item["code"]: item["periods_per_tax_year"] for item in PAY_FREQUENCIES
}


def test_paye_and_catalog_declare_the_same_frequencies():
    assert set(PAYE_PERIODS) == set(CATALOG_PERIODS)


def test_ni_and_catalog_declare_the_same_frequencies():
    assert set(NI_PERIODS) == set(CATALOG_PERIODS)


@pytest.mark.parametrize("code", sorted(CATALOG_PERIODS))
def test_all_three_sources_agree_on_periods_per_tax_year(code):
    assert PAYE_PERIODS[code] == CATALOG_PERIODS[code]
    assert NI_PERIODS[code] == CATALOG_PERIODS[code]


def test_period_counts_are_plausible_for_a_tax_year():
    """A tax year is 52 weeks, so no frequency may claim more periods than that."""
    for code, periods in CATALOG_PERIODS.items():
        assert 1 <= periods <= 52, f"{code} declares {periods} periods per tax year"


def test_every_catalog_frequency_is_usable_by_both_engines():
    """The catalog is the contract clients read; both engines must honour all of it."""
    for code in CATALOG_PERIODS:
        assert code in PAYE_PERIODS, f"PAYE cannot period-slice {code}"
        assert code in NI_PERIODS, f"NI cannot period-slice {code}"
