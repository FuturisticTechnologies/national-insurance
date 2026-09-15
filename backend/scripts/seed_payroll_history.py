"""Run several months of payroll, and add a few more employers.

Payroll history is worth seeding because almost nothing interesting in this
system shows up in a single period. Cumulative PAYE only differs from
week 1/month 1 once there is a prior period to accumulate from; a director's
annual NI threshold only bites part way through a year; and the reports screen
is a trend that needs more than one point to be a trend.

Tax months, not calendar months. The UK tax year runs 6 April to 5 April, so
month 1 is 6 April to 5 May - not 1 to 30 April. Getting that wrong shifts
every period boundary by five days and puts payments in the wrong tax month on
an RTI submission.

Periods are run in order and one at a time. A cumulative tax code reads the
year-to-date figures from the runs before it, so running month 3 before month 2
would calculate month 3 against an empty history and then never revisit it -
stored pay runs are immutable by design.

Usage:

    python scripts/seed_payroll_history.py --api https://host --employees 57
    python scripts/seed_payroll_history.py --api https://host --employers-only
"""
from __future__ import annotations

import argparse
import sys

import httpx

DEFAULT_API = "http://127.0.0.1:8000"
DEFAULT_EMAIL = "admin@payrollfuturistic.co.uk"
DEFAULT_PASSWORD = "Admin12345!"

TAX_YEAR = 2026

# Month, period start, period end, payment date. The starts and ends are tax
# month boundaries; the payment dates are the last banking-ish day of the
# calendar month, which is how most monthly payrolls actually pay.
TAX_MONTHS = [
    (1, "2026-04-06", "2026-05-05", "2026-04-30"),
    (2, "2026-05-06", "2026-06-05", "2026-05-29"),
    (3, "2026-06-06", "2026-07-05", "2026-06-30"),
    (4, "2026-07-06", "2026-08-05", "2026-07-31"),
]

# More employers, so tenant isolation is visible as something other than a
# single row. The PAYE and Accounts Office references follow HMRC's formats -
# three digits, a slash and an office reference; three digits, P, a checksum
# letter and eight digits - because a malformed one is accepted here and
# rejected weeks later by an RTI submission.
EMPLOYERS = [
    {
        "name": "Northgate Logistics",
        "legal_name": "Northgate Logistics Limited",
        "slug": "northgate-logistics",
        "company_registration_number": "07412885",
        "paye_reference": "120/NG84213",
        "accounts_office_reference": "120PA00084213",
        "default_pay_frequency": "weekly",
    },
    {
        "name": "Bramley Care Group",
        "legal_name": "Bramley Care Group Limited",
        "slug": "bramley-care-group",
        "company_registration_number": "09233671",
        "paye_reference": "475/BC10927",
        "accounts_office_reference": "475PB00010927",
        "default_pay_frequency": "four_weekly",
    },
    {
        "name": "Halden & Pike",
        "legal_name": "Halden and Pike LLP",
        "slug": "halden-and-pike",
        "company_registration_number": "OC418822",
        "paye_reference": "083/HP55140",
        "accounts_office_reference": "083PC00055140",
        "default_pay_frequency": "monthly",
    },
    {
        "name": "Trentside Manufacturing",
        "legal_name": "Trentside Manufacturing Company Limited",
        "slug": "trentside-manufacturing",
        "company_registration_number": "02218740",
        "paye_reference": "961/TM73305",
        "accounts_office_reference": "961PD00073305",
        "default_pay_frequency": "monthly",
    },
]


def login(client: httpx.Client, api: str, email: str, password: str) -> dict[str, str]:
    response = client.post(
        f"{api}/api/v1/auth/login", json={"email": email, "password": password}
    )
    response.raise_for_status()
    body = response.json()
    return {
        "Authorization": f"Bearer {body['access_token']}",
        "X-Tenant-ID": body["tenant_id"],
    }


def add_employers(client: httpx.Client, api: str, headers: dict[str, str]) -> int:
    added = 0
    for employer in EMPLOYERS:
        response = client.post(
            f"{api}/api/v1/tenants",
            json=employer,
            headers={**headers, "Idempotency-Key": f"seed-tenant-{employer['slug']}"},
        )
        if response.status_code == 201:
            print(f"  added   {employer['name']}")
            added += 1
        elif response.status_code == 409:
            print(f"  exists  {employer['name']}")
        else:
            print(f"  FAILED  {employer['name']}: {response.status_code} {response.text[:120]}")
    return added


def eligible_employees(
    client: httpx.Client,
    api: str,
    headers: dict[str, str],
    wanted: int,
    on_date: str,
) -> list[dict]:
    """Active, monthly-paid, and under contract on the first day of the year.

    A pay run silently skips anybody who fails one of those, so selecting them
    here means the run's employee count is the number that was asked for rather
    than whatever survived.
    """
    employees = client.get(f"{api}/api/v1/employees?limit=500", headers=headers).json()
    contracts = client.get(
        f"{api}/api/v1/employment-contracts?limit=500", headers=headers
    ).json()
    by_employee = {c["employee_id"]: c for c in contracts}

    eligible = [
        employee
        for employee in employees
        if employee["employment_status"] == "active"
        and by_employee.get(employee["id"], {}).get("pay_frequency") == "monthly"
        and by_employee[employee["id"]]["effective_from"] <= on_date
    ]
    # Stable order, so re-running picks the same people rather than a new set.
    eligible.sort(key=lambda e: e["employee_number"])
    return eligible[:wanted]


def existing_periods(
    client: httpx.Client,
    api: str,
    headers: dict[str, str],
) -> set[tuple[int, str, int]]:
    """(tax year, pay frequency, period number) of every run the employer has.

    Checked before posting because a repeated POST with the same
    Idempotency-Key replays the stored 201 rather than returning 409, so the
    status code alone cannot tell a new run from one created last time.
    """
    response = client.get(f"{api}/api/v1/pay-runs?limit=500", headers=headers)
    response.raise_for_status()
    periods: set[tuple[int, str, int]] = set()
    for run in response.json():
        detail = client.get(f"{api}/api/v1/pay-runs/{run['id']}", headers=headers)
        detail.raise_for_status()
        period = detail.json()["pay_period"]
        periods.add(
            (period["tax_year"], period["pay_frequency"], period["period_number"])
        )
    return periods


def run_payroll(
    client: httpx.Client,
    api: str,
    headers: dict[str, str],
    employee_ids: list[str],
) -> tuple[int, int]:
    """Run each tax month not yet run; return (created, skipped)."""
    already_run = existing_periods(client, api, headers)
    runs = skipped = 0
    for period, start, end, payment_date in TAX_MONTHS:
        if (TAX_YEAR, "monthly", period) in already_run:
            print(f"  month {period}: already run, skipped")
            skipped += 1
            continue
        response = client.post(
            f"{api}/api/v1/pay-runs",
            json={
                "tax_year": TAX_YEAR,
                "period_number": period,
                "pay_frequency": "monthly",
                "period_start": start,
                "period_end": end,
                "payment_date": payment_date,
                "employee_ids": employee_ids,
            },
            headers={**headers, "Idempotency-Key": f"seed-run-{TAX_YEAR}-{period:02d}"},
        )
        if response.status_code == 409:
            print(f"  month {period}: already run, skipped")
            continue
        if response.status_code != 201:
            print(f"  month {period}: FAILED {response.status_code} {response.text[:200]}")
            continue
        body = response.json()
        print(
            f"  month {period}: {body['employee_count']} payslips, "
            f"gross {body['gross_earnings']}, PAYE {body['total_paye_tax']}, "
            f"ee NI {body['total_employee_ni']}, er NI {body['total_employer_ni']}, "
            f"net {body['net_pay']}"
        )
        runs += 1
    return runs, skipped


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--api", default=DEFAULT_API)
    parser.add_argument("--employees", type=int, default=57)
    parser.add_argument("--email", default=DEFAULT_EMAIL)
    parser.add_argument("--password", default=DEFAULT_PASSWORD)
    parser.add_argument("--employers-only", action="store_true")
    args = parser.parse_args()

    with httpx.Client(timeout=120.0) as client:
        headers = login(client, args.api, args.email, args.password)

        print("Employers")
        add_employers(client, args.api, headers)

        if args.employers_only:
            return 0

        print()
        selected = eligible_employees(
            client, args.api, headers, args.employees, TAX_MONTHS[0][1]
        )
        print(f"Selected {len(selected)} employees for payroll")
        if len(selected) < args.employees:
            print(
                f"  only {len(selected)} were eligible - active, monthly and under "
                f"contract on {TAX_MONTHS[0][1]}"
            )

        print()
        print(f"Payroll {TAX_YEAR}/{str(TAX_YEAR + 1)[-2:]}")
        runs, skipped = run_payroll(
            client, args.api, headers, [e["id"] for e in selected]
        )
        print()
        print(
            f"Done: {runs} pay runs created, {skipped} already existed, "
            f"{runs * len(selected)} payslips."
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())
