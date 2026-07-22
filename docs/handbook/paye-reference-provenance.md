# PAYE reference data — provenance

Owner: Data Analyst. Companion to `docs/05-hmrc-compliance.md`.

Every statutory figure the engine uses has to be traceable to a published HMRC
source. Not because it is good practice, but because when a figure is
challenged — by the client, by an employee, or during a compliance check — the
answer has to be "here is where it came from and when we took it", not "it is
in the code".

## 1. What is held, and where

`PAYE_TAX_YEAR_REFERENCES` in `backend/app/core/paye.py`. One record per tax
year, effective-dated. The engine never hard-codes a rate at a call site; it
resolves a reference for the tax year and reads from that.

## 2. 2026/27 — the record in force

| Field | Value | Source |
|---|---|---|
| `tax_year` | 2026 | Tax year beginning 6 April 2026 |
| `region` | `uk` | rUK. Scotland and Wales are out of scope until M8 |
| `personal_allowance` | £12,570.00 | GOV.UK Income Tax rates and Personal Allowances |
| `basic_rate_limit` | £37,700.00 | Band width **above** the allowance, not a total |
| `higher_rate_limit` | £125,140.00 | Additional-rate threshold |
| `basic_rate` | 20.00% | |
| `higher_rate` | 40.00% | |
| `additional_rate` | 45.00% | |
| `emergency_tax_code` | `1257L` | P9X |
| `effective_from` | 2026-04-06 | |
| `effective_to` | 2027-04-05 | |
| `source` | GOV.UK 2026 to 2027 Income Tax and PAYE tax-code guidance | |

### The one that gets misread

`basic_rate_limit` is £37,700 — the **width of the basic-rate band**, measured
from the end of the personal allowance. It is not the income at which higher
rate starts. That figure is £12,570 + £37,700 = £50,270, and it appears nowhere
in the reference data because deriving it is the engine's job.

Storing the derived figure instead is the classic way these tables go wrong:
the moment the allowance changes and the band width does not, the two values
disagree and nothing detects it.

`higher_rate_limit` is genuinely a threshold on total income, not a width. The
asymmetry is HMRC's, not ours.

## 3. Tax code treatments

`TAX_CODE_TREATMENTS` documents the behaviour of each code shape and is served
through the framework endpoint, so the UI and any integrator read the same
list the engine implements.

| Code | Treatment |
|---|---|
| `####L`, `M`, `N`, `T` | Numeric allowance; cumulative unless suffixed |
| `BR` | All taxable pay at 20% |
| `D0` | All taxable pay at 40% |
| `D1` | All taxable pay at 45% |
| `NT` | No PAYE deducted |
| `0T` | No allowance; banded from the first pound |
| `K####` | Negative allowance; 50% regulatory cap applies |
| `M1` / `W1` / `X` | Non-cumulative — current period only |

Allowance for a numeric code is `number × 10`. For a K code it is
`−(number + 1) × 10`. The off-by-one on K codes is HMRC's definition and is the
single most common transcription error when these tables are keyed by hand.

## 4. Update procedure

Statutory figures change at least annually, usually announced at the Budget and
confirmed in P9X in February or March.

1. Take the figures from GOV.UK only. Not from a payroll bureau summary, not
   from a competitor's documentation, and not from last year's record edited.
2. Add a **new record** to `PAYE_TAX_YEAR_REFERENCES`. Never edit the record
   for a year that has been run — a historic pay run must still recalculate to
   the figure that was filed.
3. Record the retrieval date and the exact page title in `source`.
4. Add the year's worked examples to the regression pack. Expected values come
   from HMRC's published examples, never from our own engine's output — an
   engine checked against itself is checked against nothing.
5. Apply the P9X general uplift with `app.core.tax_code_rules.apply_p9_uplift`
   rather than by hand, and record each change through `classify_change` so the
   audit trail distinguishes a bulk uplift from an individual coding notice.

## 5. Reconciliation status

| Check | Status |
|---|---|
| Rates and thresholds against GOV.UK | Verified at M4 |
| Worked examples, cumulative basis | Verified, all 12 monthly periods |
| Worked examples, non-cumulative | Verified, all periods — see M4-12 |
| K-code 50% cap | Verified |
| Scottish and Welsh rates | **Not in scope until M8** |

The non-cumulative row is called out deliberately. It read "verified" at the
end of M4 when only period 1 had been exercised, which is how M4-12 reached a
release. The regression pack now sweeps every period of every frequency.
