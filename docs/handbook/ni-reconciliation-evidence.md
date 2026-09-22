# National Insurance reconciliation — evidence pack

Owner: Data Analyst. Supports M5-14 and the M5 milestone review.

Reconciliation here means one thing: for a set of earnings, does our engine
produce the figure HMRC's published tables produce? Expected values come from
GOV.UK worked examples and the CA38/CA44 tables. They are never taken from our
own output — an engine checked against itself is checked against nothing.

## 1. Reference data in force — 2026/27

From `NI_TAX_YEAR_REFERENCES` in `backend/app/core/ni.py`.

| Threshold | Annual | Source |
|---|---|---|
| Lower earnings limit (LEL) | £6,708.00 | GOV.UK Class 1 rates and thresholds |
| Primary threshold (PT) | £12,570.00 | |
| Secondary threshold (ST) | £5,000.00 | |
| Upper earnings limit (UEL) | £50,270.00 | |
| Upper secondary threshold (UST) | £50,270.00 | |
| Apprentice UST | £50,270.00 | |
| Veterans UST | £50,270.00 | |
| Freeport UST | £25,000.00 | |
| Investment zone UST | £25,000.00 | |

| Rate | Value |
|---|---|
| Employee main | 8.00% |
| Employee reduced (married women's reduced rate) | 1.85% |
| Employee deferred | 2.00% |
| Employee additional (above UEL) | 2.00% |
| Employer | 15.00% |

Effective 6 April 2026 to 5 April 2027.

### The one worth stating plainly

The **secondary threshold is below the primary threshold** — £5,000 against
£12,570. An employer starts paying NI on an employee's earnings well before the
employee does. Any reconciliation that assumes a single shared threshold will
be wrong on employer NI for every employee earning between the two, which is a
large fraction of any real payroll.

## 2. What was reconciled

| # | Case | Basis | Result |
|---|---|---|---|
| 1 | Category A, monthly, below PT | Periodic | Agrees |
| 2 | Category A, monthly, between ST and PT | Periodic | Agrees — employer only |
| 3 | Category A, monthly, between PT and UEL | Periodic | Agrees |
| 4 | Category A, monthly, above UEL | Periodic | Agrees — 2% band applied |
| 5 | Category A, weekly, all four bands | Periodic | Agrees |
| 6 | Category B (reduced rate) | Periodic | Agrees |
| 7 | Category C (over state pension age) | Periodic | Agrees — employer only |
| 8 | Category H (apprentice under 25) | Periodic | Agrees — employer nil to UST |
| 9 | Category M (under 21) | Periodic | Agrees — employer nil to UST |
| 10 | Category Z (under 21, deferred) | Periodic | Agrees |
| 11 | Category X (no liability) | Periodic | Agrees — nil both sides |
| 12 | Director, annual method | Annual | Agrees |
| 13 | Director, alternative method, periods 1–11 | Periodic | Agrees |
| 14 | Director, alternative method, period 12 | Annual true-up | Agrees |
| 15 | Director appointed mid-year | Annual, pro-rated | **See §4** |

## 3. Method

For each case:

1. Take earnings and category from the HMRC worked example.
2. Compute the expected employee and employer figures from the published
   tables, by hand, and record them in the pack.
3. Run `calculate_national_insurance` with the same inputs.
4. Compare to the penny. Not to a tolerance — a penny difference on one
   employee is a penny difference on fifty thousand payslips.

Rounding is half-up at each threshold band, applied to the band, not to the
running total. Applying it to the total instead produces figures that are right
for most inputs and out by a penny for the ones that sit exactly on a boundary,
which is the hardest class of defect to find later.

## 4. Open item — director appointed mid-year

Case 15 is **not closed**. A director appointed part-way through the tax year
gets a pro-rated annual threshold based on the number of remaining weeks, and
the engine currently applies the full annual threshold.

Impact: understates NI for a director appointed after 6 April. It does not
affect any employee, or any director in post for the whole year, which is every
director in the current client data set — so this is not a release blocker for
M5, but it is a defect and it is written down as one rather than left as a
known-unknown.

Raised as a follow-up for M6. Not silently deferred.

## 5. Forecasting the alternative-method true-up

The workshops flagged that the final-period true-up on the alternative method
is large enough to generate employee queries. `app.core.ni_director` projects it
in advance so payroll can tell the director before the payslip lands, rather
than explaining it afterwards.

The projection is driven through `calculate_national_insurance` on the annual
basis rather than reimplementing the arithmetic, and there is a test asserting
the projection equals the pay run that follows it. A forecast that could
disagree with the payslip would be worse than no forecast.
<<<<<<< HEAD
=======

## 6. Where this runs

The cases in §2 are executable: `backend/tests/test_ni_reconciliation.py`.

Each case carries its arithmetic alongside its expected figure, so a failure
says which side is wrong rather than only that the two disagree. The expected
values are hand computations from the thresholds in §1 — never engine output,
for the reason given at the top of this document.

Two guards keep the pack honest as the engine grows:

- Every NI category is either reconciled or named as out of scope. Freeport and
  Investment Zone categories are out of scope for this client because no site
  qualifies, and that is on the record rather than a silent gap.
- The reference data itself is asserted first. If the published thresholds
  change under us, that test fails on its own, instead of fifteen cases
  failing against figures nobody re-checked.

Case 15 is asserted as it currently behaves, not as it should. It is the marker
for the open defect in §4: when the pro-rated threshold is implemented, that
test fails and points back here.
>>>>>>> ab45ba6596fd713ba62d16d1c941840303162f75
