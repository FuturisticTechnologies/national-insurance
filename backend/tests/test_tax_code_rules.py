"""Tax code uplift and change-classification rules."""
from __future__ import annotations

from decimal import Decimal

import pytest
from app.core.tax_code_rules import (
    EMERGENCY_CODE,
    apply_p9_uplift,
    classify_change,
    is_cumulative,
    is_emergency_code,
)

# ------------------------------------------------------------------ P9 uplift

def test_suffix_code_uplifts_by_the_allowance_change() -> None:
    assert apply_p9_uplift("1257L", 500) == "1307L"


def test_uplift_preserves_the_letter_suffix() -> None:
    assert apply_p9_uplift("1257M", 500) == "1307M"
    assert apply_p9_uplift("1257N", 500) == "1307N"


def test_uplift_preserves_a_week1_month1_marker() -> None:
    assert apply_p9_uplift("1257LW1", 500) == "1307LW1"
    assert apply_p9_uplift("1257LM1", 500) == "1307LM1"


def test_uplift_is_case_insensitive() -> None:
    assert apply_p9_uplift("1257l", 500) == "1307L"


@pytest.mark.parametrize("code", ["BR", "D0", "D1", "NT", "0T"])
def test_no_allowance_codes_are_never_uplifted(code: str) -> None:
    assert apply_p9_uplift(code, 500) == code


def test_zero_t_is_not_treated_as_a_suffix_code() -> None:
    # "0T" would match a naive ([0-9]+)([LMNT]) pattern and become "50T".
    assert apply_p9_uplift("0T", 500) == "0T"


def test_k_code_moves_toward_zero_as_allowance_rises() -> None:
    # K100 is -£1010 of allowance. +£500 leaves -£510, which is K50.
    assert apply_p9_uplift("K100", 500) == "K50"


def test_k_code_becomes_an_ordinary_code_when_uplift_exceeds_it() -> None:
    # K100 is -£1010. +£1020 leaves +£10, which is 1L.
    assert apply_p9_uplift("K100", 1020) == "1L"


def test_suffix_code_becomes_a_k_code_when_allowance_goes_negative() -> None:
    # 10L is £100. -£500 leaves -£400, which is K39.
    assert apply_p9_uplift("10L", -500) == "K39"


def test_uplift_must_be_a_whole_ten_pounds() -> None:
    with pytest.raises(ValueError, match="multiple"):
        apply_p9_uplift("1257L", 505)


def test_uplift_round_trips_through_the_allowance() -> None:
    from app.core.paye import parse_tax_code

    before = parse_tax_code("1257L").annual_allowance
    after = parse_tax_code(apply_p9_uplift("1257L", 500)).annual_allowance
    assert after - before == Decimal("500")


# -------------------------------------------------------------- classification

def test_identical_codes_are_unchanged() -> None:
    change = classify_change("1257L", "1257L")
    assert change.category == "unchanged"
    assert change.allowance_delta == Decimal("0")


def test_general_uplift_is_recognised_when_the_figure_is_supplied() -> None:
    change = classify_change("1257L", "1307L", expected_uplift=500)
    assert change.category == "annual_uplift"
    assert change.allowance_delta == Decimal("500")


def test_the_same_change_without_the_uplift_figure_is_a_coding_notice() -> None:
    assert classify_change("1257L", "1307L").category == "coding_notice"


def test_a_different_change_is_not_absorbed_into_the_uplift() -> None:
    change = classify_change("1257L", "1000L", expected_uplift=500)
    assert change.category == "coding_notice"


def test_basis_only_change_is_classified_as_such() -> None:
    change = classify_change("1000L", "1000LW1")
    assert change.category == "basis_change"
    assert change.basis_changed


def test_emergency_code_is_recognised() -> None:
    assert classify_change("1000L", f"{EMERGENCY_CODE}W1").category == "emergency"


def test_allowance_reduction_requires_notifying_the_employee() -> None:
    change = classify_change("1257L", "1000L")
    assert change.reduces_allowance
    assert change.needs_employee_notification


def test_allowance_increase_alone_does_not_require_notification() -> None:
    change = classify_change("1000L", "1257L")
    assert not change.reduces_allowance
    assert not change.needs_employee_notification


def test_move_to_a_k_code_is_flagged() -> None:
    change = classify_change("1257L", "K100")
    assert change.becomes_k_code
    assert change.reduces_allowance


def test_k_to_k_is_not_reflagged_as_becoming_a_k_code() -> None:
    assert not classify_change("K100", "K50").becomes_k_code


# ------------------------------------------------------------------- predicates

def test_emergency_predicate_requires_the_non_cumulative_basis() -> None:
    assert is_emergency_code(f"{EMERGENCY_CODE}W1")
    assert not is_emergency_code(EMERGENCY_CODE)


def test_cumulative_predicate() -> None:
    assert is_cumulative("1257L")
    assert not is_cumulative("1257LM1")
