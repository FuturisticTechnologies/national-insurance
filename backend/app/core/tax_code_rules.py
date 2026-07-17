"""Tax code *change* rules: annual uplift and change classification.

:mod:`app.core.paye` parses and applies a tax code. It has no opinion about how
one code becomes another, which is a separate problem with its own rules:

* At the start of a tax year HMRC may issue a **general uplift** (P9X) that
  moves every suffix code by a fixed amount without issuing individual notices.
* During the year, individual **coding notices** (P6/P9) replace a code
  outright.
* An employer may apply an **emergency code** when no notice exists.

All three land in ``tax_code_history`` and all three have to be explicable
during an HMRC compliance check, so the classification is derived here rather
than typed in by whoever keyed the change.

Everything is a pure function over strings and Decimals.
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from decimal import Decimal
from typing import Literal

from app.core.paye import (
    TAX_BASIS_CUMULATIVE,
    TAX_BASIS_NON_CUMULATIVE,
    normalize_tax_code,
    parse_tax_code,
)

ChangeCategory = Literal[
    "unchanged",
    "annual_uplift",
    "coding_notice",
    "basis_change",
    "emergency",
]

#: Codes with a numeric allowance and a letter suffix — the only ones a general
#: uplift touches. Flat-rate and no-tax codes carry no allowance to uplift.
_SUFFIX_CODE_RE = re.compile(r"^([0-9]{1,4})([LMNT]?)$")
#: Codes carrying no allowance at all. A general uplift must not touch
#: these — note 0T would otherwise match the suffix pattern as "0" + "T".
NO_ALLOWANCE_CODES = frozenset({"BR", "D0", "D1", "NT", "0T"})
_K_CODE_RE = re.compile(r"^K([0-9]{1,4})$")
_BASIS_SUFFIXES = ("M1", "W1", "X")

#: The standard emergency code for 2026/27, applied on a week 1 / month 1 basis.
EMERGENCY_CODE = "1257L"


def _split_basis_suffix(tax_code: str) -> tuple[str, str]:
    """Return ``(base_code, basis_suffix)`` — the suffix may be empty."""
    code = normalize_tax_code(tax_code)
    for suffix in _BASIS_SUFFIXES:
        if code.endswith(suffix):
            return code.removesuffix(suffix), suffix
    return code, ""


def apply_p9_uplift(tax_code: str, uplift_pounds: int) -> str:
    """Apply a general annual uplift, preserving suffix and basis.

    ``uplift_pounds`` is the change in *annual allowance*, so £500 moves 1257L
    to 1307L. Codes with no allowance — BR, D0, D1, NT, 0T — are returned
    unchanged, which is the P9X instruction, not an omission.

    A K code represents negative allowance, so an increase in allowance makes
    the K number smaller; enough uplift turns it into an ordinary code, and the
    conversion is handled rather than clamped.
    """
    if uplift_pounds % 10:
        raise ValueError("uplift must be a whole multiple of £10")

    base_code, basis_suffix = _split_basis_suffix(tax_code)
    steps = uplift_pounds // 10

    if base_code in NO_ALLOWANCE_CODES:
        return f"{base_code}{basis_suffix}"

    suffix_match = _SUFFIX_CODE_RE.fullmatch(base_code)
    if suffix_match:
        number = int(suffix_match.group(1)) + steps
        if number < 0:
            # Allowance has gone negative: this is now a K code.
            return f"K{abs(number) - 1}{basis_suffix}"
        return f"{number}{suffix_match.group(2)}{basis_suffix}"

    k_match = _K_CODE_RE.fullmatch(base_code)
    if k_match:
        number = -(int(k_match.group(1)) + 1) + steps
        if number < 0:
            return f"K{abs(number) - 1}{basis_suffix}"
        return f"{number}L{basis_suffix}"

    # BR, D0, D1, NT, 0T and anything else with no allowance component.
    return f"{base_code}{basis_suffix}"


@dataclass(frozen=True)
class TaxCodeChange:
    """A classified transition between two tax codes."""

    from_code: str
    to_code: str
    category: ChangeCategory
    allowance_delta: Decimal
    basis_changed: bool
    becomes_k_code: bool

    @property
    def reduces_allowance(self) -> bool:
        return self.allowance_delta < 0

    @property
    def needs_employee_notification(self) -> bool:
        """A reduction in allowance means a bigger deduction — tell them."""
        return self.reduces_allowance or self.basis_changed


def classify_change(
    from_code: str,
    to_code: str,
    *,
    expected_uplift: int | None = None,
) -> TaxCodeChange:
    """Classify a tax code transition for the audit trail.

    ``expected_uplift`` is the P9X figure for the tax year, when one applies.
    Supplying it lets a bulk start-of-year change be recorded as an uplift
    rather than as thousands of individual coding notices.
    """
    from_details = parse_tax_code(from_code)
    to_details = parse_tax_code(to_code)

    from_normal = normalize_tax_code(from_code)
    to_normal = normalize_tax_code(to_code)

    allowance_delta = to_details.annual_allowance - from_details.annual_allowance
    basis_changed = from_details.tax_basis != to_details.tax_basis

    if from_normal == to_normal:
        category: ChangeCategory = "unchanged"
    elif expected_uplift is not None and apply_p9_uplift(from_code, expected_uplift) == to_normal:
        category = "annual_uplift"
    elif (
        to_normal == f"{EMERGENCY_CODE}W1"
        or to_normal == f"{EMERGENCY_CODE}M1"
        or to_normal == f"{EMERGENCY_CODE}X"
    ):
        category = "emergency"
    elif basis_changed and _split_basis_suffix(from_code)[0] == _split_basis_suffix(to_code)[0]:
        category = "basis_change"
    else:
        category = "coding_notice"

    return TaxCodeChange(
        from_code=from_normal,
        to_code=to_normal,
        category=category,
        allowance_delta=allowance_delta,
        basis_changed=basis_changed,
        becomes_k_code=to_details.is_k_code and not from_details.is_k_code,
    )


def is_emergency_code(tax_code: str) -> bool:
    """True when the code is the emergency code on a non-cumulative basis."""
    details = parse_tax_code(tax_code)
    base_code, _ = _split_basis_suffix(tax_code)
    return base_code == EMERGENCY_CODE and details.tax_basis == TAX_BASIS_NON_CUMULATIVE


def is_cumulative(tax_code: str) -> bool:
    return parse_tax_code(tax_code).tax_basis == TAX_BASIS_CUMULATIVE
